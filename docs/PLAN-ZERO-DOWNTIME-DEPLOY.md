# Plan: Zero-Downtime Deployment for BNI TLR Tracker

> Status: **PLANNED — GAP ANALYSIS COMPLETE** (not yet implemented)
> Created: 2026-04-15
> Gap analysis: `docs/GAP-ANALYSIS-FINAL.md`
> Depends on: GitLab CE VM setup (see `docs/PLAN-GITLAB-CE-SETUP.md`)

> **⚠ CRITICAL ISSUES TO RESOLVE BEFORE IMPLEMENTATION:**
> 1. Deploy directory is `/home/bni/bni-tlr` NOT `/opt/bni-tlr` throughout (C5)
> 2. Worker shutdown handler must be fixed to wait for in-flight jobs — see C7
> 3. Move `prisma` to `dependencies` in `package.json` — see C1
> 4. Create Prisma migration baseline on prod DB before first deploy — see C8
> 5. `docker compose up` is stop-start not rolling — use Traefik retry middleware — see C2
> 6. Cloudflared is a systemd service on the VM — must be migrated to Docker — see C4
> 7. Prod containers on wrong network — one-time planned downtime window needed — see C6

---

## Context

The BNI TLR Tracker currently has **full downtime during every deploy** because `deploy.yml` runs `docker compose down` then `docker compose up -d --build`. Builds happen on the production VM (slow, CPU-intensive), and there is no reverse proxy to buffer traffic during container swaps.

The goal is to achieve **true zero-second downtime** for all deploys, while also preparing the pipeline for the upcoming migration from GitHub to local GitLab CE.

**Current path:** Local dev -> GitHub -> self-hosted runner on VM -> `docker compose down` + `up --build` (10-60s downtime)
**Target path:** Local dev -> GitLab CE -> GitLab runner builds images -> pushes to GitLab container registry -> SSH to app VM -> pull + rolling update via Traefik (0s downtime)

**Production verified facts (SSH to `192.168.2.25`):**
- Active deploy directory: `/home/bni/bni-tlr` (not `/opt/bni-tlr`)
- Only `docker-compose.yml` active in CI (prod overlay NOT applied)
- Containers on `bni-tlr_default` network (not `bni-network`)
- cloudflared running as systemd service (token in ExecStart, no config file)
- GitHub Actions runner running as systemd service

---

## Architecture

```
Internet -> Cloudflare (DNS/SSL)
              |
       Cloudflare Tunnel (existing, retarget to Traefik port 80)
              |
       Traefik (new container, always running, never restarted during deploys)
              |
    +---------+---------+
    |                   |
  app:3000         ppt-service:5051  (external routing via Traefik labels)
    |
  bni-worker (internal only, polls DB)
    |
  db:5432 (never touched during deploy)
```

### Key Decisions

1. **Traefik** added as a reverse proxy. It watches the Docker socket, detects new containers, health-checks them, and only routes traffic once healthy. This is what gives true 0s downtime.
2. **Cloudflare Tunnel** retargeted from `http://localhost:3000` to `http://traefik:80` (cloudflared runs as a container in the same Docker network).
3. **GitLab runner** lives on the GitLab CE VM (not the app VM), so builds don't compete with production for CPU/RAM.
4. **Images** are pre-built and pushed to the GitLab container registry. The app VM only pulls and restarts -- no more building on prod.

### Why Traefik (Not Nginx, Caddy, etc.)

- Native Docker integration -- watches the Docker socket, auto-discovers containers via labels
- No config file reloads needed -- labels on containers define routing
- Built-in health checking before routing traffic to new containers
- Used in the reference doc (`docs/ZERO-DOWNTIME-DEPLOYS.md`) and well-documented for this exact use case
- Single binary, low resource usage, set-and-forget

---

## Implementation Steps

### Step 0 (NEW — Pre-requisite): Fix worker shutdown handler

**File:** `worker/src/index.ts`  
**Gap:** C7 — Without this fix, every deploy corrupts in-flight BNI report downloads.

Current `shutdown()` calls `browserManager.cleanup()` immediately, killing the Playwright browser mid-download. The `isShuttingDown` flag only stops the *next* loop iteration — it does not protect a currently-running `processJob()` call (which downloads all 5 reports in one session).

**Required change:** Track `currentJobPromise` and `await` it before cleanup:
```typescript
let currentJobPromise: Promise<void> | null = null;

async function shutdown(): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logger.info('Shutdown — waiting for current job to finish...');
  if (currentJobPromise) await currentJobPromise;
  await browserManager.cleanup();
  await prisma.$disconnect();
  process.exit(0);
}
// In main loop: assign currentJobPromise before processJob, null it after
```

The `stop_grace_period: 1800s` remains correct — it gives Docker time to wait.

---

### Step 0b (NEW — Pre-requisite): Move `prisma` to `dependencies`

**File:** `package.json`  
**Gap:** C1 — Prisma CLI absent from production image.

Move `prisma` from `devDependencies` to `dependencies`. Without this, `docker compose run --rm --no-deps app npx prisma migrate deploy` fails with `command not found`.

---

### Step 0c (NEW — Pre-requisite): Create Prisma migration baseline on prod DB

**Gap:** C8 — No Prisma migration history on production database.

Production schema was built via raw SQL DDL in the GitHub Actions workflow — no `prisma migrate` history exists. Before the first GitLab deploy:
```bash
# Run once against production DB
npx prisma migrate resolve --applied "0001_initial"
```
This marks the current schema as the baseline so future `prisma migrate deploy` only applies new migrations.

---

### Step 1: Optimize the health endpoint

**File:** `src/app/api/health/route.ts`

**Problem:** The current endpoint queries `information_schema.columns` on every call (listing all Member table columns). Traefik will probe this every 5 seconds -- that's ~17,000 unnecessary schema queries per day.

**Change:** Replace the heavy query with `SELECT 1` for the standard health check. Keep the detailed schema info behind a query param (`?detail=true`) for debugging.

```typescript
// Before (current -- heavy)
const cols = await prisma.$queryRaw`
  SELECT column_name FROM information_schema.columns
  WHERE table_name = 'Member' ORDER BY ordinal_position
`

// After (lightweight for probes)
export async function GET(request: Request) {
  const url = new URL(request.url)
  const detail = url.searchParams.get('detail') === 'true'

  try {
    await prisma.$queryRaw`SELECT 1`

    if (detail) {
      // ... existing heavy queries for debugging
    }

    return NextResponse.json({
      status: 'ok',
      db: 'connected',
      timestamp: new Date().toISOString(),
    })
  } catch (err) {
    return NextResponse.json(
      { status: 'unhealthy', error: String(err) },
      { status: 503 }
    )
  }
}
```

---

### Step 2: Create `docker-compose.traefik.yml` (new file)

A Compose overlay that adds Traefik and cloudflared as infrastructure services.

**Pre-condition (Gap C4 + M9):** cloudflared is currently running as a systemd service on the app VM. Before this step:
1. Extract the tunnel token from `/etc/systemd/system/cloudflared.service` ExecStart line
2. Save it to `/home/bni/bni-tlr/.env.production` as `TUNNEL_TOKEN=<value>`
3. Stop and disable the systemd service: `sudo systemctl stop cloudflared && sudo systemctl disable cloudflared`
4. The tunnel **retarget** (from `localhost:3000` to `localhost:80`) is done in the **Cloudflare Zero Trust dashboard** (Networks → Tunnels → Public Hostname) — it is NOT a config file change

**Services added:**

- **traefik**: Traefik v3 container
  - Watches Docker socket (`/var/run/docker.sock:ro`)
  - `--providers.docker=true`, `--providers.docker.exposedByDefault=false`
  - `--providers.docker.network=bni-network`
  - `--ping=true` (health check endpoint)
  - Entrypoint on port 80 only (no HTTPS -- Cloudflare handles SSL termination)
  - Health check via `traefik healthcheck --ping`
  - Restart: always
  - Never restarted during deploys
  - Retry middleware on app router: 4 attempts, 500ms interval (Gap C2 — prevents 502 during container swap)

- **cloudflared**: `cloudflare/cloudflared:latest`
  - Runs in same `bni-network`
  - `command: tunnel run`
  - `TUNNEL_TOKEN` from env (extracted in pre-condition above)
  - Depends on traefik being healthy
  - Note: after this container starts, update Cloudflare dashboard to point to `http://localhost:80`

**Labels added to app service:**
```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.app.rule=Host(`kronos.letsdoitsmartly.com`)"
  - "traefik.http.routers.app.entrypoints=web"
  - "traefik.http.services.app.loadbalancer.server.port=3000"
  - "traefik.http.services.app.loadbalancer.healthcheck.path=/api/health"
  - "traefik.http.services.app.loadbalancer.healthcheck.interval=5s"
  - "traefik.http.services.app.loadbalancer.healthcheck.timeout=3s"
```

**ppt-service:** No Traefik labels needed since it's only called internally by the app container via `PPT_SERVICE_URL=http://ppt-service:5051`. Docker Compose DNS handles service discovery.

---

### Step 3: Modify `docker-compose.yml`

**File:** `docker-compose.yml`

Changes:
- **Remove `ports: "3000:3000"`** from app service (Traefik handles external routing)
- **Remove `ports: "5051:5051"`** from ppt-service (internal only)
- Keep `ports: "5433:5432"` on db for direct admin access
- **Add `stop_grace_period: 1800s`** to bni-worker (30 min -- a single job fetches up to 5 reports sequentially in one login session at ~5 min each, worst case ~25 min)

**Why 1800s for worker:** The worker processes all report types (SPONSOR, SLIPS_AUDIT, PALMS, CHAPTER_ROSTER, MEMBER_TRAINING) in a single Playwright browser session. It logs in once and downloads all reports sequentially. When SIGTERM is received, the `isShuttingDown` flag causes the polling loop to exit after the current `processJob()` call completes -- which means ALL remaining reports in the current job finish before shutdown.

---

### Step 4: Modify `docker-compose.prod.yml`

**File:** `docker-compose.prod.yml`

Changes:

1. **Remove ALL `container_name:` directives** -- this is critical! Fixed container names prevent Docker from running old + new containers simultaneously during rolling updates. Docker Compose will auto-name them with project prefix + service name + index.

2. **Change `image:` references** to use GitLab container registry with variable tag:
   ```yaml
   app:
     image: ${CI_REGISTRY_IMAGE:-bni-tlr}/app:${IMAGE_TAG:-latest}
   ppt-service:
     image: ${CI_REGISTRY_IMAGE:-bni-tlr}/ppt-service:${IMAGE_TAG:-latest}
   bni-worker:
     image: ${CI_REGISTRY_IMAGE:-bni-tlr}/worker:${IMAGE_TAG:-latest}
   ```
   When `CI_REGISTRY_IMAGE` is unset (local dev), it falls back to `bni-tlr/app:latest` etc. When set by GitLab CI, it uses the full registry path like `gitlab.local:5050/bni/kronos/app:abc1234`.

3. **Add `member_photos` volume to ppt-service** -- currently in base compose but missing from prod overlay. Without this, ppt-service in prod can't access member photos for PPT generation.

4. **Fix app health check override** (Gap M2) -- prod overlay currently overrides the app health check to probe `/api/auth/session`. Change it to `/api/health` to align with Traefik.

5. **Remove `version: "3.8"`** (Gap M8) -- deprecated in Compose v2, generates warnings.

6. **Remove `build:` directives** (Gap D4) -- once GitLab CI is confirmed working, remove local build fallback to prevent accidental local builds.

7. Keep `db` unchanged.

---

### Step 5: Create `scripts/deploy-zero-downtime.sh` (new file)

The deploy script that runs on the app VM (called by GitLab CI via SSH or manually). Accepts `IMAGE_TAG` as argument.

**Flow:**

```
1.  Validate IMAGE_TAG argument
2.  Set COMPOSE_FILES="-f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml"
3.  Source .env.production (secrets never in CI — Gap D2)
4.  Save current IMAGE_TAG to ~/bni-tlr/.last-deploy-tag for rollback reference
5.  Create DB backup: docker compose exec -T db pg_dump → ~/bni-tlr/backups/
6.  docker login to GitLab registry (Gap M5 — auth before pull)
7.  Pull new images: docker compose pull app ppt-service bni-worker
8.  Run Prisma migrations via temp container:
      docker compose run --rm --no-deps app npx prisma migrate deploy
    (--no-deps = don't restart running app, temp container connects directly to DB)
9.  Rolling update app:
      docker compose up -d --no-deps --wait app
    (Traefik retry middleware handles 502s during startup — Gap C2)
10. Rolling update ppt-service:
      docker compose up -d --no-deps --wait ppt-service
11. Graceful restart worker:
      docker compose up -d --no-deps bni-worker
    (SIGTERM -> fixed shutdown handler waits for job -> shuts down -> new starts)
12. Smoke test:
      curl -sf https://kronos.letsdoitsmartly.com/api/health
13. If smoke test fails: call rollback.sh with previous image tag
14. Clean up old images: docker image prune -f
15. Keep last 10 backups
```

**Features:**
- All paths use `/home/bni/bni-tlr` (NOT `/opt/bni-tlr`) — Gap C5
- Color-coded output with timestamps
- Automatic rollback on smoke test failure
- Exit codes: 0 = success, 1 = failed + rolled back, 2 = rollback also failed

---

### Step 6: Create `scripts/rollback.sh` (new file)

Standalone rollback script. Takes a previous image tag as argument.

**Flow:**
```
1. Read previous tag from argument or ~/bni-tlr/.last-deploy-tag
2. Set IMAGE_TAG to previous value
3. Pull previous images (already in registry, fast)
4. Rolling restart app, ppt-service, worker (same pattern as deploy)
5. Smoke test
6. Report success/failure
```

**Usage:**
```bash
# Rollback to specific commit
./scripts/rollback.sh abc1234

# Rollback to whatever was running before the last deploy
./scripts/rollback.sh
```

---

### Step 7 (NEW — one-time): First-time Traefik cutover

**Gap C6 + O1:** Production containers are on `bni-tlr_default` network. Moving to `bni-network` requires a one-time planned downtime (~3–5 min). All subsequent deploys are zero-downtime after this.

**Sequence (do at low-traffic time, e.g., 11 PM IST):**
```bash
cd ~/bni-tlr

# 1. Stop GitHub runner (prevents race with old CI)
sudo systemctl stop actions.runner.*.service
sudo systemctl disable actions.runner.*.service

# 2. cloudflared systemd service already stopped in Step 2 pre-condition

# 3. Bring everything down
docker compose -f docker-compose.yml -f docker-compose.prod.yml down

# 4. Bring up with new overlay (all containers now on bni-network)
docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml up -d

# 5. Verify Traefik routes to app
curl http://localhost/api/health  # must return {"status":"ok"}

# 6. Retarget tunnel in Cloudflare Zero Trust dashboard:
#    Networks → Tunnels → <tunnel> → Public Hostname
#    Change service from http://localhost:3000 to http://localhost:80

# 7. Verify external access
curl https://kronos.letsdoitsmartly.com/api/health  # must return {"status":"ok"}
```

After this step, all subsequent deploys use `deploy-zero-downtime.sh`.

---

### Step 8: Create `.gitlab-ci.yml` (new file)

Two-stage pipeline:

```yaml
stages:
  - build
  - deploy

variables:
  CI_REGISTRY_IMAGE: $CI_REGISTRY/$CI_PROJECT_PATH

# Build all 3 service images and push to GitLab container registry
build:
  stage: build
  tags:
    - docker  # Runs on GitLab VM runner with Docker executor
  rules:
    - if: $CI_COMMIT_BRANCH == "main"
  script:
    - docker login -u $CI_REGISTRY_USER -p $CI_REGISTRY_PASSWORD $CI_REGISTRY
    - docker build -t $CI_REGISTRY_IMAGE/app:$CI_COMMIT_SHORT_SHA -t $CI_REGISTRY_IMAGE/app:latest .
    - docker push $CI_REGISTRY_IMAGE/app:$CI_COMMIT_SHORT_SHA
    - docker push $CI_REGISTRY_IMAGE/app:latest
    - docker build -t $CI_REGISTRY_IMAGE/ppt-service:$CI_COMMIT_SHORT_SHA -t $CI_REGISTRY_IMAGE/ppt-service:latest ./ppt-service
    - docker push $CI_REGISTRY_IMAGE/ppt-service:$CI_COMMIT_SHORT_SHA
    - docker push $CI_REGISTRY_IMAGE/ppt-service:latest
    - docker build -t $CI_REGISTRY_IMAGE/worker:$CI_COMMIT_SHORT_SHA -t $CI_REGISTRY_IMAGE/worker:latest -f worker/Dockerfile .
    - docker push $CI_REGISTRY_IMAGE/worker:$CI_COMMIT_SHORT_SHA
    - docker push $CI_REGISTRY_IMAGE/worker:latest

# Deploy to production via SSH
deploy:
  stage: deploy
  tags:
    - docker
  rules:
    - if: $CI_COMMIT_BRANCH == "main"
      when: manual
  environment:
    name: production
    url: https://kronos.letsdoitsmartly.com
  before_script:  # Gap C3 — load SSH key
    - eval $(ssh-agent -s)
    - echo "$DEPLOY_SSH_KEY" | tr -d '\r' | ssh-add -
    - mkdir -p ~/.ssh && chmod 700 ~/.ssh
  script:
    - ssh -o StrictHostKeyChecking=no $DEPLOY_USER@$DEPLOY_HOST
        "cd ~/bni-tlr && git pull origin main && CI_REGISTRY_IMAGE=$CI_REGISTRY_IMAGE ./scripts/deploy-zero-downtime.sh $CI_COMMIT_SHORT_SHA"

# Manual rollback job
rollback:
  stage: deploy
  tags:
    - docker
  rules:
    - if: $CI_COMMIT_BRANCH == "main"
      when: manual
  before_script:  # Gap C3 — load SSH key
    - eval $(ssh-agent -s)
    - echo "$DEPLOY_SSH_KEY" | tr -d '\r' | ssh-add -
    - mkdir -p ~/.ssh && chmod 700 ~/.ssh
  script:
    - ssh -o StrictHostKeyChecking=no $DEPLOY_USER@$DEPLOY_HOST
        "cd ~/bni-tlr && CI_REGISTRY_IMAGE=$CI_REGISTRY_IMAGE ./scripts/rollback.sh ${ROLLBACK_TAG:-}"
```

**Required CI/CD Variables (set in GitLab project settings):**
- `DEPLOY_SSH_KEY` -- SSH private key for app VM access (generate on GitLab VM, see PLAN-GITLAB-CE-SETUP Phase 8.4)
- `DEPLOY_HOST` -- App VM Tailscale IP (e.g., `100.x.y.z`)
- `DEPLOY_USER` -- SSH user on app VM (`bni`)
- `CI_REGISTRY`, `CI_REGISTRY_USER`, `CI_REGISTRY_PASSWORD` -- auto-provided by GitLab when container registry is enabled

**Note on repo files (Gap H1):** The SSH command includes `git pull origin main` so compose files, scripts, and non-image files are always up to date on the app VM. The app VM keeps a git clone of the repo for this purpose.

---

### Step 8: Create `docs/ZERO-DOWNTIME-DEPLOY-RUNBOOK.md` (new file)

Project-specific operational runbook covering:

1. **How to deploy** -- push to main -> pipeline builds images -> click "deploy" in GitLab UI
2. **How to rollback** -- click "rollback" in GitLab UI, or SSH + `./scripts/rollback.sh <tag>`
3. **How to write safe Prisma migrations** -- expand-contract pattern with examples
4. **First-time Traefik setup** -- one-time instructions for adding Traefik to the app VM
5. **Cloudflare Tunnel retargeting** -- one-time change from `localhost:3000` to `traefik:80`
6. **Monitoring during deploys** -- what to watch, how to verify
7. **Troubleshooting** -- common issues and fixes
8. **Adding/removing services** -- how to extend the setup

---

### Step 9: Update `.github/workflows/deploy.yml` (deprecate)

Add a deprecation comment at the top pointing to `.gitlab-ci.yml`. Keep functional until GitLab CE migration is verified working.

---

### Step 10: GitLab VM Setup (separate plan)

See `docs/PLAN-GITLAB-CE-SETUP.md` for the GitLab CE VM setup plan. This covers:
- VM creation in Hyper-V
- GitLab CE installation
- Container registry setup
- Runner installation + registration
- Tailscale networking between VMs
- SSH key setup for deploy access

**What this plan covers (GitLab-related):** `.gitlab-ci.yml` pipeline, CI/CD variable requirements, deploy scripts that the pipeline calls via SSH.

**What the other plan covers:** VM creation, GitLab CE installation, container registry setup, runner installation, Tailscale config, SSH key setup between GitLab VM and app VM.

---

## Per-Service Zero-Downtime Strategy

| Service | Strategy | Downtime | How |
|---------|----------|----------|-----|
| **app** | Traefik rolling update | 0 seconds | Traefik health-checks `/api/health`, routes only to healthy containers. New container starts alongside old one. |
| **ppt-service** | Docker DNS swap | <1 second | Internal service. `docker compose up -d --no-deps --wait` replaces container. Brief DNS resolution gap -- acceptable for PPT generation. |
| **bni-worker** | Graceful shutdown | 0 seconds (no user impact) | `stop_grace_period: 1800s` lets current job finish all reports. Worker handles SIGTERM at `worker/src/index.ts:99`. |
| **db** | Never touched | 0 seconds | `--no-deps` flag on all update commands. Backup before every migration. |
| **traefik** | Never restarted | 0 seconds | Set-and-forget. Only restarted for Traefik version upgrades. |
| **cloudflared** | Never restarted | 0 seconds | Tunnel stays connected. Only restarted if tunnel config changes. |

---

## Database Migration Safety

All migrations must follow the **expand-contract pattern** (detailed in `docs/ZERO-DOWNTIME-DEPLOYS.md`):

1. **Expand** (Deploy 1): Add new columns/tables. Old code ignores them. New code writes to both old and new.
2. **Contract** (Deploy 2+): Remove old columns/tables. All code uses new schema only.

### Critical Rules

- **Never rename a column in one deploy.** Add new column -> backfill -> deploy code using new -> drop old column in next deploy.
- **Never add NOT NULL without a default.** Add as nullable -> backfill -> add constraint.
- **Never drop a column that running code reads.** Remove code reference first -> deploy -> drop column next deploy.
- **Always backup before migrating.** `pg_dump` runs before every `prisma migrate deploy`.
- **Run migrations BEFORE swapping containers.** Temp container runs `prisma migrate deploy` against live DB while old app serves traffic.
- **Stop using inline SQL in deploy scripts.** The current `deploy.yml` has ~60 lines of raw DDL. These should be proper Prisma migrations.

### Why This Matters

During a rolling update, both old and new app containers may be running simultaneously for ~30-40 seconds. Both containers hit the same database. If a migration removes a column that the old container still reads -- the old container crashes, breaking zero-downtime.

---

## Rollback Strategy

### App/Service Rollback (instant, <30s)

```bash
# On the app VM:
export IMAGE_TAG=<previous-commit-sha>
docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml pull
docker compose up -d --no-deps --wait app ppt-service
docker compose up -d --no-deps bni-worker
```

No rebuild needed -- the previous image is already in the GitLab container registry.

### Database Rollback (if migration broke things)

```bash
docker compose exec -T db psql -U bni_user bni_tlr < /backups/pre-migrate-TIMESTAMP.sql
```

Then roll back the app images as above.

### GitLab CI Rollback

Click the "rollback" manual job in the GitLab pipeline UI. Optionally set `ROLLBACK_TAG` variable to a specific commit SHA.

---

## GitLab CI/CD Runner Recommendation

**Install the runner on the GitLab CE VM**, not the app VM.

| Factor | Runner on GitLab VM | Runner on App VM |
|--------|--------------------|--------------------|
| Build CPU impact on prod | None | High (npm ci + build competes with app) |
| Image push speed | Instant (localhost registry) | Must push over network |
| Image pull speed | Must pull over LAN | Already local |
| Multi-project support | Shared runner, no prod impact | Each project's build affects prod |
| Isolation | Full | None |

**Verdict:** GitLab VM runner is strongly recommended. The only trade-off is image pull time on the app VM, which is fast over Hyper-V's internal network.

---

## Files Summary

| File | Action | Purpose |
|------|--------|---------|
| `src/app/api/health/route.ts` | Modify | Lightweight health check for Traefik probes (5s interval) |
| `docker-compose.traefik.yml` | Create | Traefik + cloudflared overlay |
| `docker-compose.yml` | Modify | Remove ports, add stop_grace_period to worker |
| `docker-compose.prod.yml` | Modify | Remove container_name, use registry images with variable tag |
| `scripts/deploy-zero-downtime.sh` | Create | Zero-downtime deploy script with backup + rollback |
| `scripts/rollback.sh` | Create | Standalone rollback script |
| `.gitlab-ci.yml` | Create | GitLab CI/CD pipeline (build, deploy, rollback) |
| `docs/ZERO-DOWNTIME-DEPLOY-RUNBOOK.md` | Create | Project-specific operational runbook |
| `.github/workflows/deploy.yml` | Modify | Mark deprecated, keep functional |

---

## Verification Checklist

- [ ] Traefik routes to app at `http://localhost/api/health` (returns 200)
- [ ] Rolling update: `docker compose up -d --no-deps --wait app` produces zero 5xx responses
- [ ] Worker graceful shutdown: start a job, restart worker, verify job completes before old container stops
- [ ] Rollback: deploy bad image, verify smoke test catches it, verify rollback restores service
- [ ] GitLab pipeline: push to main -> build stage succeeds -> deploy stage deploys to app VM
- [ ] Cloudflare Tunnel: retarget to Traefik, verify `https://kronos.letsdoitsmartly.com` still works
- [ ] Member photos: accessible through both app and ppt-service after deploy
- [ ] Profile page: `https://kronos.letsdoitsmartly.com/profile/<token>` works during deploy

---

## Open Questions (to verify during implementation)

1. **Cloudflare Tunnel config:** Is the tunnel managed via Cloudflare dashboard (token-based) or via a local config file? This determines how to retarget it.
2. **App VM SSH access:** What user/IP to use for SSH from GitLab VM? Does Tailscale need to be set up first?
3. **DB container name in backups:** Current deploy.yml references `bni-tlr-db-1` by name. After removing `container_name`, the backup commands need updating to use `docker compose exec db` instead.
4. **Existing cloudflared process:** Is cloudflared running as a system service on the VM, or as a Docker container? This determines whether we add it to compose or leave it as-is.
