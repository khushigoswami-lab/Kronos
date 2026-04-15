# Gap Analysis: Infrastructure Plans (Final / Merged)

> **Source documents merged:** `GAP-ANALYSIS-INFRA-PLANS.md` + `GAP-ANALYSIS-INFRASTRUCTURE-PLANS.md`  
> **Production state verified via SSH to:** `192.168.2.25` (bni@app-vm)  
> **Finalized:** 2026-04-15

---

## How to read this document

| Severity | Meaning |
|----------|---------|
| **CRITICAL** | Will fail during implementation or break production |
| **HIGH** | Will cause problems requiring significant rework |
| **MEDIUM** | May cause confusion, errors, or drift |
| **ORDERING** | Steps depend on each other but are sequenced wrong |
| **DETAIL** | Too vague to implement without guessing |

---

## Production State (SSH-Verified)

| Item | Current State |
|------|--------------|
| Active deploy directory | `/home/bni/bni-tlr` (NOT `/opt/bni-tlr` — that path is stale from January) |
| Running containers | `bni-tlr-app-1`, `bni-tlr-ppt-service-1`, `bni-tlr-bni-worker-1`, `bni-tlr-db-1` |
| Compose overlay applied in CI | Only `docker-compose.yml` — prod overlay **NOT** applied |
| Container network | `bni-tlr_default` (NOT `bni-network`) |
| Docker Compose version | v5.0.1 (v2 plugin — `docker compose` and `docker-compose` both work) |
| Cloudflared | systemd service, **active** since Apr 8, token in ExecStart line, no config file |
| Tunnel config | Token-based, managed via Cloudflare Zero Trust dashboard |
| GitHub Actions runner | systemd service, **active** since Apr 8 |
| `member_photos` volume | `bni-tlr_member_photos`, has live data, mounted at `/app/public/uploads/members` |
| `uploads_data` volume | `bni-tlr_uploads_data`, has live data (profile uploads), mounted at `/app/uploads` |
| ppt-service `/health` | Returns `{"status":"ok"}` ✓ |
| Production prod overlay on server | **Outdated** vs dev repo — missing ppt-service, bni-worker, uploads_data definitions |
| Docker `daemon.json` | Does not exist — no insecure-registries configured |

---

## CRITICAL GAPS

### C1 — Prisma CLI is not in the production Docker image

**Affects:** PLAN-ZERO-DOWNTIME-DEPLOY Step 5, `scripts/deploy-zero-downtime.sh`

The migration command `docker compose run --rm --no-deps app npx prisma migrate deploy` will fail with `command not found`. The `Dockerfile` runner stage only copies `node_modules/.prisma` (the generated client), **not** the Prisma CLI. `prisma` is a `devDependency` and is absent from the production image.

**Why it works today:** GitHub Actions runs migrations on the runner host machine (which has `node_modules/` from `git pull`). The GitLab runner on the GitLab VM cannot do this.

**Fix (choose one):**
1. **Simplest:** Move `prisma` from `devDependencies` to `dependencies` in `package.json`. Adds ~20 MB to image.
2. **Cleanest:** Add a separate `migrate` service to `docker-compose.prod.yml` using a minimal Node image with only Prisma installed.

---

### C2 — `docker compose up` is stop-start, not a rolling update

**Affects:** PLAN-ZERO-DOWNTIME-DEPLOY Step 6, `scripts/deploy-zero-downtime.sh`

`docker compose up -d --no-deps --wait app` does **not** give zero downtime. It stops the old container, then starts the new one. During Next.js startup (~15–30 s), Traefik has no healthy backend and returns **502 Bad Gateway**.

**Options:**

**Option A — `--scale app=2` (true zero-downtime):**
```bash
docker compose up -d --no-deps --scale app=2 --no-recreate
sleep 35   # wait for new container to be healthy
OLD=$(docker compose ps -q app | head -1)
docker stop "$OLD" && docker rm "$OLD"
```

**Option B — Traefik retry middleware (near-zero, simpler):**
```yaml
# Add to app service labels in docker-compose.traefik.yml
- "traefik.http.middlewares.app-retry.retry.attempts=4"
- "traefik.http.middlewares.app-retry.retry.initialInterval=500ms"
- "traefik.http.routers.app.middlewares=app-retry"
```
Users experience at most a ~500 ms delay on one request. **Recommended for initial implementation.**

---

### C3 — SSH private key is never loaded in `.gitlab-ci.yml`

**Affects:** PLAN-ZERO-DOWNTIME-DEPLOY Step 7, `.gitlab-ci.yml`

`DEPLOY_SSH_KEY` is defined as a CI variable but never loaded into an SSH agent. The `ssh` command will fail with `Permission denied (publickey)`.

**Required `before_script` in both `deploy` and `rollback` jobs:**
```yaml
before_script:
  - eval $(ssh-agent -s)
  - echo "$DEPLOY_SSH_KEY" | tr -d '\r' | ssh-add -
  - mkdir -p ~/.ssh && chmod 700 ~/.ssh
```

---

### C4 — Cloudflared is a live systemd service — duplicate tunnel risk

**Affects:** PLAN-ZERO-DOWNTIME-DEPLOY Step 2

**Verified:** `systemctl status cloudflared` is active since Apr 8. Token is hardcoded in the ExecStart line:
```
ExecStart=/usr/bin/cloudflared --no-autoupdate tunnel run --token eyJh...
```
No config file exists at `/etc/cloudflared/`.

Adding a cloudflared Docker container with the same token creates two simultaneous connectors. The systemd service will restart on VM reboot and silently run alongside the Docker container.

**Required before any Traefik work:**
1. Extract token from the systemd ExecStart line → save to `/home/bni/bni-tlr/.env.production` as `TUNNEL_TOKEN=...`
2. Stop and disable the system service: `sudo systemctl stop cloudflared && sudo systemctl disable cloudflared`
3. Add cloudflared to `docker-compose.traefik.yml` using `TUNNEL_TOKEN` env var
4. Retargeting is done in the **Cloudflare Zero Trust dashboard** (Networks → Tunnels → Public Hostname), not in a config file

---

### C5 — Wrong deploy directory throughout both plans

**Affects:** All scripts, `.gitlab-ci.yml`, both plan docs

Both plans use `/opt/bni-tlr`. **Actual active directory: `/home/bni/bni-tlr`.**

The `/opt/bni-tlr` path exists but is stale (from January). All script paths, `cd` commands, and `.last-deploy-tag` file location must use `~/bni-tlr` or `/home/bni/bni-tlr`.

---

### C6 — Production is on the default Docker network, not `bni-network`

**Affects:** PLAN-ZERO-DOWNTIME-DEPLOY, first-time Traefik setup

Containers are on `bni-tlr_default`. Traefik requires all routed containers to share `bni-network`. Moving to `bni-network` requires recreating all containers — a one-time downtime window (~3–5 min). This must be planned explicitly.

**Also:** `ppt-service` port 5051 and `db` port 5433 are currently exposed to `0.0.0.0` (all interfaces). After migration to `bni-network` with Traefik, these should no longer be exposed.

---

### C7 — Worker graceful shutdown kills in-flight jobs immediately

**Affects:** PLAN-ZERO-DOWNTIME-DEPLOY Step 3, `docker-compose.yml` `stop_grace_period`

The plan sets `stop_grace_period: 1800s` and claims this lets the current job finish. **This is wrong.**

`worker/src/index.ts:80-96`: `shutdown()` immediately calls `browserManager.cleanup()` (which kills the Playwright browser), then `prisma.$disconnect()`, then `process.exit(0)`. The `isShuttingDown` flag only prevents the **next** loop iteration from starting — it does not protect a job that is mid-download.

Every deploy will kill any in-flight BNI report download, corrupting that job.

**Fix required in `worker/src/index.ts`:**
```typescript
// Current (broken for graceful deploy):
async function shutdown(): Promise<void> {
  isShuttingDown = true;
  await browserManager.cleanup();   // kills browser immediately
  await prisma.$disconnect();
  process.exit(0);
}

// Fixed (waits for current job to complete):
let currentJobPromise: Promise<void> | null = null;

async function shutdown(): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logger.info('Shutdown signal received, waiting for current job to finish...');
  if (currentJobPromise) {
    await currentJobPromise;  // wait for processJob() to complete
  }
  await browserManager.cleanup();
  await prisma.$disconnect();
  logger.info('Worker shutdown complete');
  process.exit(0);
}

// In main loop, wrap processJob:
currentJobPromise = processJob(job, browserManager).then(...);
await currentJobPromise;
currentJobPromise = null;
```

The 1800s `stop_grace_period` is still correct — it gives Docker time to wait — but the worker code must actually use it.

---

### C8 — No Prisma migration baseline on production DB

**Affects:** PLAN-ZERO-DOWNTIME-DEPLOY Step 5

Production schema was built by ~60 lines of raw SQL DDL in `.github/workflows/deploy.yml`. There is **no Prisma migration history** on the production database. Running `prisma migrate deploy` for the first time will either try to recreate existing objects (fails) or mark migrations as applied without verifying the schema matches.

**Fix: Create a baseline migration before the first GitLab deploy:**
```bash
# On dev machine, against production DB (or a copy)
npx prisma migrate resolve --applied "0001_initial"
# or
npx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script > prisma/migrations/0001_baseline/migration.sql
npx prisma migrate resolve --applied "0001_baseline"
```
This marks the current schema as the migration baseline so future `prisma migrate deploy` calls only apply new migrations.

---

## HIGH GAPS

### H1 — How compose files and scripts reach the prod VM after GitLab migration

**Affects:** PLAN-ZERO-DOWNTIME-DEPLOY Step 7 (`.gitlab-ci.yml`)

Today `git pull` on the prod VM updates compose files and scripts. After the GitLab migration, the deploy script SSHes to the VM and runs `./scripts/deploy-zero-downtime.sh` — but never explains how that script arrived there. Images come from the registry; repo files need a separate mechanism.

**Fix options:**
1. **Keep `git pull` in the deploy script** (recommended for simplicity): `ssh app-vm "cd ~/bni-tlr && git pull origin main && ./scripts/deploy-zero-downtime.sh $IMAGE_TAG"`
2. **SCP scripts before running:** Less clean, but avoids git on the server
3. **Mount the scripts via CI artifact:** Overcomplicated

**Also:** `.env.production` on the app VM is the source of truth for all secrets. It is NOT managed by CI and must be kept up to date manually. The plan must state this explicitly.

---

### H2 — `bni-network` not declared in `docker-compose.traefik.yml`

**Affects:** PLAN-ZERO-DOWNTIME-DEPLOY Step 2

`bni-network` is defined in `docker-compose.prod.yml`. If someone runs only `docker-compose.yml` + `docker-compose.traefik.yml`, Docker Compose errors on an undefined network.

**Fix:** Declare network as external (or ensure all scripts always include all three `-f` flags):
```yaml
# docker-compose.traefik.yml
networks:
  bni-network:
    # requires docker-compose.prod.yml to be included — network defined there
```
And state the full `COMPOSE_FILES` in every script:
```bash
COMPOSE_FILES="-f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml"
```

---

### H3 — Production prod overlay on server is outdated vs dev repo

**Verified:** Production `/opt/bni-tlr/docker-compose.prod.yml` is from Jan 7 — missing ppt-service, bni-worker, uploads_data

Before implementing any plan steps, the production server's compose files must be synced to the current dev repo state. The first sync will change the running configuration (adding services to `bni-network`, applying resource limits) and may restart some services.

---

### H4 — GitLab Runner registration changed in GitLab 16+

**Affects:** PLAN-GITLAB-CE-SETUP Phase 6

GitLab 17.x (current release) removed registration tokens. The current runner registration flow uses **authentication tokens** (starts with `glrt-`):

```bash
# Correct for GitLab 16+:
sudo gitlab-runner register \
  --url http://<gitlab-url> \
  --token glrt-<authentication-token> \
  --executor docker \
  --docker-image docker:latest \
  --non-interactive
```
Get the token from: Admin Area → CI/CD → Runners → "New instance runner".

---

### H5 — Volume mapping on ppt-service missing from prod overlay

**Affects:** PLAN-ZERO-DOWNTIME-DEPLOY Step 4

The prod overlay does not mount `member_photos` on ppt-service. Without it, PPT generation fails to find member photos in production. The plan notes this but it must be in the fix.

**Also:** `uploads_data` (profile uploads at `/app/uploads`) and `member_photos` (member photos at `/app/public/uploads/members`) serve different purposes and both have live production data. Both must be explicitly verified before any migration.

---

### H6 — GitHub Actions runner is a live systemd service — race condition risk

**Verified:** `actions.runner.developer02-byte-Kronos-BNI-TLR.bni-server.service` is active since Apr 8

Simply commenting out `.github/workflows/deploy.yml` is insufficient. The runner is a running system service. During the GitLab migration window, someone could manually trigger the old GitHub workflow and overwrite the new setup.

**Required actions before GitLab cutover:**
1. Remove runner in GitHub UI: Settings → Actions → Runners → Remove runner
2. Stop and disable the system service on app VM:
   ```bash
   sudo systemctl stop actions.runner.developer02-byte-Kronos-BNI-TLR.bni-server.service
   sudo systemctl disable actions.runner.developer02-byte-Kronos-BNI-TLR.bni-server.service
   ```

---

### H7 — Tailscale setup must come before GitLab runner deploys

**Affects:** PLAN-GITLAB-CE-SETUP Phase 6 vs Phase 7

The deploy pipeline SSHes to the app VM via Tailscale IP. But Tailscale is Phase 7, after the runner (Phase 6). The runner's deploy job cannot be tested until Tailscale is active on both VMs.

**Fix:** Swap Phase 6 and Phase 7 in the plan — install Tailscale before testing the runner.

---

## MEDIUM GAPS

### M1 — `COMPOSE_FILES` variable never defined in scripts

`-f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml` must be stated explicitly at the top of `deploy-zero-downtime.sh`, `rollback.sh`, and in the `.gitlab-ci.yml` SSH commands.

---

### M2 — Prod overlay health check overrides to wrong endpoint

**Affects:** `docker-compose.prod.yml:43`

The prod overlay overrides the app health check to probe `/api/auth/session`, while the plan optimizes `/api/health`. Traefik (probing `/api/health`) and Docker's own health check (probing `/api/auth/session`) will disagree on container readiness. Both must be aligned to `/api/health`.

---

### M3 — Prisma migration transactions and CREATE INDEX CONCURRENTLY

Prisma `migrate deploy` wraps migrations in a transaction. `CREATE INDEX CONCURRENTLY` cannot run inside a transaction and will error. If a future migration needs a concurrent index (e.g., for a large table with zero locking), it requires a raw SQL migration with `-- @migration.sql` and explicit `COMMIT; CREATE INDEX CONCURRENTLY ...; BEGIN;` workarounds, or a separate manual step. The plan should document this limitation.

---

### M4 — Hyper-V switch type: External vs Internal

**Affects:** PLAN-GITLAB-CE-SETUP Phase 1

The plan says "External switch (same as app VM)" but also refers to "Hyper-V internal network for fast image pulls." These are different switch types:
- **External switch** — routes through the physical NIC; VMs get IPs from your physical network router
- **Internal switch** — host-only; VMs get IPs only visible to the host machine and other VMs; faster, no external router needed

For inter-VM communication (GitLab VM ↔ app VM on the same Hyper-V host), an **Internal switch** is better and faster. Recommend creating a dedicated Internal switch (e.g., `HyperV-Internal`) for inter-VM traffic, in addition to or instead of the External switch.

---

### M5 — `docker login` missing from deploy script before `docker compose pull`

`docker compose pull` will fail if the GitLab registry auth token has expired. The deploy script must run `docker login` before pulling. Use a GitLab deploy token with `read_registry` scope (not personal credentials — deploy tokens don't expire unless you set them to).

---

### M6 — Registry image retention policy not configured

The plan mentions GC in `gitlab.rb` but GC only collects untagged layers. Without a tag deletion policy, the registry fills up (worker image alone is ~1.5 GB; all three images are ~2.3 GB per commit). Configure per-project in GitLab: **Settings → Packages and Registries → Container registry → Cleanup policies** → keep the most recent 10 tags.

---

### M7 — `build:` directives remain in prod overlay after registry switch

After switching to pre-built registry images, the prod overlay still has `build:` directives. If `IMAGE_TAG` is unset and someone runs `docker compose up` without it, Docker falls back to local builds. Remove `build:` directives from `docker-compose.prod.yml` once GitLab CI is the only build path, or use `--no-build` in all scripts.

---

### M8 — `version: "3.8"` in prod overlay

Deprecated in Compose v2, generates a warning. Remove from `docker-compose.prod.yml` during Step 4 cleanup.

---

### M9 — Tunnel token extraction: must be done before Traefik work

The Cloudflare tunnel token is in `/etc/systemd/system/cloudflared.service` ExecStart line. Must be extracted and saved to `.env.production` as `TUNNEL_TOKEN=...` before stopping the systemd service. Do not lose this token — if lost, a new tunnel token must be generated and the Cloudflare dashboard updated.

---

### M10 — Tailscale MagicDNS short name vs FQDN: pick one and use consistently

Once Tailscale is set up, the hostname must be used consistently across:
- `external_url` in `gitlab.rb`
- `registry_external_url`
- Runner registration `--url`
- `insecure-registries` in `/etc/docker/daemon.json` on app VM
- `DEPLOY_HOST` CI variable
- App VM's `docker login` command

Recommend MagicDNS short name (e.g., `gitlab-server`) if MagicDNS is enabled (default). Document this decision in the plan.

---

## ORDERING ISSUES

### O1 — Safe first-time Traefik cutover sequence is missing

Because production containers are on `bni-tlr_default` network, the very first Traefik deployment requires recreating all containers on `bni-network`. This is a **one-time planned downtime** (~3–5 min).

**Required sequence (add to plan as explicit step):**
1. Stop and disable GitHub runner (H6)
2. Extract tunnel token and stop cloudflared systemd service (C4, M9)
3. Push updated compose files to app VM (git pull or SCP)
4. Bring everything down at a planned low-traffic time:
   ```bash
   cd ~/bni-tlr
   docker compose -f docker-compose.yml -f docker-compose.prod.yml down
   ```
5. Bring up with new overlay (all containers now on `bni-network`):
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml up -d
   ```
6. Verify Traefik routes to app:
   ```bash
   curl http://localhost/api/health  # via Traefik on port 80
   ```
7. Retarget tunnel in Cloudflare Zero Trust dashboard: Public Hostname → `http://localhost:80`
8. Verify external access: `curl https://kronos.letsdoitsmartly.com/api/health`
9. **All subsequent deploys are zero-downtime.** This is the only planned downtime window.

---

### O2 — SSH key must be generated before CI variables can be configured

Phase 8.3 (PLAN-GITLAB-CE-SETUP) adds `DEPLOY_SSH_KEY` to GitLab variables before Phase 8.4 generates it. Correct order:
1. **8.4 first:** Generate deploy key, copy public key to app VM, test SSH
2. **8.3 second:** Add known private key to GitLab CI variables

---

### O3 — Deploy token must be created before `docker login` on app VM

Phase 8.5 (PLAN-GITLAB-CE-SETUP) `docker login` requires a GitLab deploy token that doesn't exist yet.

**Correct order:**
1. Enable container registry (Phase 5)
2. Create deploy token: Project → Settings → Repository → Deploy tokens → scope: `read_registry`
3. Configure `/etc/docker/daemon.json` on app VM (add insecure-registries)
4. `docker login` with deploy token credentials (Phase 8.5)
5. Test pipeline (Phase 8.7)

---

## MISSING DETAILS

### D1 — Tunnel retargeting is a Cloudflare dashboard operation, not a config file change

The tunnel uses a token (no local config file). Ingress rules are managed in **Cloudflare Zero Trust dashboard** → Networks → Tunnels → `<tunnel>` → Public Hostname → change service from `http://localhost:3000` to `http://localhost:80`.

This is not a file edit — it is a dashboard click. The plan incorrectly implies it involves config files.

---

### D2 — `.env.production` on app VM is the secrets source of truth — not managed by CI

The app VM's `.env.production` holds all production secrets (DB credentials, encryption keys, NextAuth secret, etc.). It is not in git. CI must source this file on the app VM before running deploy scripts. The plan must state:
- `.env.production` is never managed by CI
- New secrets must be added to it manually via SSH
- The deploy script must `source .env.production` before running any Docker Compose commands

---

### D3 — CODEOWNERS file location

GitLab checks: repo root → `docs/` → `.gitlab/`. Use `.gitlab/CODEOWNERS` to keep root clean.

---

### D4 — `build:` directive removal timing

Remove `build:` directives from `docker-compose.prod.yml` only after the GitLab CI pipeline is confirmed working. Removing them before that leaves no fallback if the registry is unreachable.

---

## VERIFICATION CHECKLIST (additions to plan)

| Check | Command | Expected |
|-------|---------|---------|
| cloudflared systemd stopped | `systemctl is-active cloudflared` | `inactive` |
| cloudflared Docker container healthy | `docker compose ps cloudflared` | `healthy` |
| Traefik routes to app | `curl http://localhost/api/health` | `{"status":"ok"}` |
| External access | `curl https://kronos.letsdoitsmartly.com/api/health` | `{"status":"ok"}` |
| member_photos in ppt-service | `docker exec <ppt-svc> ls /app/public/uploads/members` | list of .png/.jpg files |
| uploads_data in app | `docker exec <app> ls /app/uploads` | list of UUID dirs |
| Prisma baseline applied | `docker compose run --rm app npx prisma migrate status` | `No pending migrations` |
| Rollback drill | `./scripts/rollback.sh <prev-tag>` | service restored in <60s |
| SSH from GitLab VM to app VM | `ssh -i deploy_key bni@<ip> echo ok` | `ok` |
| Registry pull from app VM | `docker pull <registry>/<image>:test` | succeeds |
| GitHub runner disabled | `systemctl is-active actions.runner.*` | `inactive` |
| Worker graceful shutdown | start job, restart worker, verify job completes | job in DB → COMPLETED, not FAILED |

---

## RECOMMENDED PRE-IMPLEMENTATION ACTIONS (in order)

These must be resolved before any implementation starts:

1. **C5 — Fix deploy directory.** Update both plans: all references to `/opt/bni-tlr` → `/home/bni/bni-tlr`.

2. **C7 — Fix worker shutdown handler.** Modify `worker/src/index.ts` to wait for `currentJobPromise` before calling `browserManager.cleanup()`. This is a code change, not just a config change.

3. **C1 — Decide on Prisma CLI.** Move `prisma` to `dependencies` in `package.json` (recommended — simplest fix).

4. **C8 — Create Prisma migration baseline.** Before the first GitLab deploy, run `prisma migrate resolve --applied` on the production DB to establish a baseline.

5. **C2 — Decide on rolling update approach.** Choose Option B (Traefik retry middleware). Update Step 6 of the deploy plan.

6. **M9 — Extract tunnel token.** From `/etc/systemd/system/cloudflared.service`, save to `.env.production`. Do this before any Traefik work.

7. **O1 — Plan the one-time downtime window.** Pick a low-traffic time (BNI meetings are early morning — do it at 11 PM IST). Expect ~3–5 min. After this, all future deploys are zero-downtime.

8. **H6 — Disable GitHub runner.** Before GitLab cutover. Remove from GitHub UI and stop the systemd service.

9. **Update both plan docs** with all the above before handing to an implementer.
