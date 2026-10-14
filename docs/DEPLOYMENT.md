# Deployment & Operations Guide - Kronos BNI-TLR

**Last Updated:** April 24, 2026

---

## Infrastructure

| Component | Location | Purpose |
|-----------|----------|---------|
| **GitLab CE** | `192.168.0.25` | Source code, CI/CD, container registry |
| **App VM** | `bni@192.168.2.25` | Production (Docker Compose + Traefik) |
| **Domain** | `kronos.letsdoitsmartly.com` | Public access via Cloudflare Tunnel |
| **Registry** | `192.168.0.25:5050` | Docker images (app, ppt-service, worker) |

---

## WhatsApp Cloud API

Optional. When `WHATSAPP_CLOUD_ENABLED` is not `true`, or chapter/platform credentials are missing, the UI keeps `wa.me` share links.

1. Create a Meta app + WhatsApp Business phone number.
2. Approve message templates named **`bni_rsvp_invite`** and **`bni_post_meeting_report`** (language `en`). Body variables: chapter name, meeting date, and a URL.
3. Set `WHATSAPP_CLOUD_ENABLED=true` plus either:
   - Platform env: `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, or
   - Chapter **Settings → WhatsApp** (token encrypted with `BNI_ENCRYPTION_KEY`; GET never returns the raw token).
4. Sends use native `fetch` to `https://graph.facebook.com/v21.0/{phone-number-id}/messages`. Successful RSVP/report sends also write an in-app `Notification`.

Never put access tokens in client bundles or commit them.

---

## CI/CD Pipeline (GitLab CE)

### Merge Request Pipeline

Triggers automatically on every MR push:

```
lint-and-typecheck  ←→  build-verify     (parallel, ~3-4 min)
         ↓                    ↓
    SAST + Secret Detection              (parallel)
```

| Job | What it checks |
|-----|----------------|
| `lint-and-typecheck` | ESLint + TypeScript (`tsc --noEmit`) |
| `build-verify` | `next build` succeeds |
| SAST | Static security analysis |
| Secret Detection | No secrets in code |

### Main Pipeline (on an owner-approved push to main)

```
build (verify SHA images → promote same manifests to latest)  →  deploy
```

1. Requires existing `app`, `ppt-service`, and `worker` images tagged with
   `CI_COMMIT_SHORT_SHA`; fails if any image is missing and never rebuilds.
2. Promotes those same manifests to `latest` and checks matching digests.
3. The production deploy job runs the release bootstrap over SSH.
4. Rolling update: scale up → health check → stop old container
5. Smoke test: `curl /api/health`
6. Auto-rollback if smoke test fails

The existing production policy applies: deploy is automatic only when
`PRODUCTION_DEPLOY_ARMED=true`; otherwise it is a manual job. Production release
and any manual production action remain owner-only.

### Hotfix route (branch SHA built before main, without releasing through next)

Use this route only after the coordinator has reviewed and integrated the CI
changes (after S1.1, or as an explicitly reviewed combined integration). Controller
and owner carry out the steps below; builders do not push branches, trigger
pipelines, access staging/production, or mutate the registry.

1. **Branch from `main`.** The controller creates `hotfix/<name>` at the current
   production commit and adds the narrowly reviewed fix. Record the full branch
   head SHA and its `CI_COMMIT_SHORT_SHA`; avoid including unrelated `next` work.
2. **Get a green MR pipeline.** Open the review MR and require its normal checks
   and independent coordinator review. The MR pipeline validates code; it does
   not publish hotfix images. If the hotfix head changes, repeat the checks and
   all later proof for the new head.
3. **Verify the hotfix push pipeline builds all three images.** A push to
   `hotfix/*` runs the normal checks and then `build-hotfix`, even when an MR is
   open. The branch pipeline deliberately coexists with the MR pipeline so MR
   deduplication cannot suppress publishing. It builds `app`, `ppt-service`, and
   `worker` at that branch head, using the same build contexts, app build argument
   names, SHA tag convention, runner, timeout, and size budgets as `build-next`.
   Record the pipeline link, full SHA, three `:<CI_COMMIT_SHORT_SHA>` tags and
   their registry digests. It never writes `latest` or `next-latest`, and no
   deploy, rollback, manual, or maintenance job is selected on hotfix branches.
   Hotfix builds run on pushes only; MR, tag, schedule, web, and API contexts
   cannot select `build-hotfix`.
4. **Prove the same branch on staging in an approved window.** The controller
   merges that exact hotfix head into `next`, waits for the resulting normal
   `next` pipeline and deploy, and records its served SHA, health, and actual fix
   acceptance. The staging merge SHA differs from the hotfix branch SHA; a green
   merge pipeline alone does not establish candidate image equivalence. Review
   the merge tree/diff against the hotfix tree, including any extra `next` work,
   and obtain explicit owner acceptance of that proof before production. Repeat
   proof if either candidate or staging integration changes. Staging deployment
   belongs to `next`; the hotfix pipeline itself cannot deploy.
5. **Owner pushes the proven hotfix SHA to `main`.** After owner release approval,
   push the exact already-built candidate SHA, preserving it rather than creating
   a new merge or squash SHA. It must be a fast-forward from current `main`; if
   `main` moved, stop, rebase under controller ownership, and rebuild/reprove the
   new hotfix head. The unchanged main image-presence guard checks all three SHA
   tags and refuses unbuilt code. The existing production arming/manual policy
   still applies; this documentation grants builders no production access.
6. **Merge `main` back into `next` if needed.** The controller reconciles the
   branches in a separate approved window, preserving unrelated staging work,
   and collects the normal `next` pipeline and health receipts.

Before live proof, the controller must verify runner and registry push permissions
and that the app build variables `NEXT_PUBLIC_ZOHO_ACCOUNT_ID` and
`NEXT_PUBLIC_ZOHO_API_KEY` are available to the hotfix branch job. Protected or
environment-scoped variables may be absent there. `build-hotfix` fails if either
is absent; never copy secrets, broadly expose protected variables, or weaken the
main guard to unblock it. Review branch protection and variable access under the
owner's policy. Server CI lint must resolve the included security templates;
their optional needs wait for scanners when those jobs are enabled.

For route acceptance, the controller uses a docs-only `hotfix/ci-route-test` based
on `main` after this CI change is available there. Collect MR/branch pipeline
links and the three SHA registry tags, confirm no hotfix deploy/manual jobs, and
compare two normal `next` runs and two owner-supplied `main` runs. **Never push
`hotfix/ci-route-test` to `main`: proof stops at the images.** Its numbered route
also requires an owner's reading of these instructions. The actual 524 fix
(`1a5dd045`, or a newly rebuilt/reproven hotfix SHA) is a separate owner release;
these test-branch receipts do not authorize it.

### CI/CD Variables

Set in GitLab → `tds/kronos` → Settings → CI/CD → Variables:

| Variable | Purpose | Required |
|----------|---------|----------|
| `DEPLOY_SSH_KEY` | SSH key for App VM (file type, masked) | Yes |
| `DEPLOY_HOST` | App VM IP (`192.168.2.25`) | Yes |
| `DEPLOY_USER` | SSH user (`bni`) | Yes |
| `AI_REVIEW_ENABLED` | `true`/`false` — toggle AI code review | Optional |
| `GITLAB_REVIEW_TOKEN` | PAT for AI review comments | When AI enabled |
| `ANTHROPIC_API_KEY` | Claude API key for AI review | When AI enabled |

---

## Developer Workflow

```bash
# 1. Create feature branch
git checkout -b feat/my-feature

# 2. Make changes, commit
git add .
git commit -m "feat: add new feature"

# 3. Push to GitLab
git push gitlab feat/my-feature

# 4. Create MR on GitLab (https://192.168.0.25)
#    Pipeline runs automatically: lint, typecheck, build-verify, SAST

# 5. Controller merges to next in an approved staging window
#    Collect exact pipeline, served SHA/health, and acceptance receipts
# 6. Owner promotes the proven release to main; existing image guard applies
#    Production deploy follows the PRODUCTION_DEPLOY_ARMED policy above
```

---

## Rollback

### Option 1: GitLab UI

Go to `tds/kronos` → CI/CD → Pipelines → click "rollback" job on any previous main pipeline.

### Option 2: SSH

```bash
ssh bni@192.168.2.25
cd ~/bni-tlr
./scripts/rollback.sh              # Rolls back to previous tag
./scripts/rollback.sh abc1234      # Rolls back to specific tag
```

### Option 3: Git revert + auto-deploy

```bash
git revert HEAD
git push gitlab main
# Auto-deploy triggers with the reverted code
```

---

## Manual Operations (SSH to App VM)

```bash
ssh bni@192.168.2.25
cd ~/bni-tlr

# Container status
docker compose ps

# Logs
docker compose logs -f app
docker compose logs -f ppt-service
docker compose logs -f bni-worker

# Health check
curl -s https://kronos.letsdoitsmartly.com/api/health | jq

# Database backup
docker compose exec db pg_dump -U bni_user bni_tlr > backup_$(date +%Y%m%d).sql

# Database restore
docker compose exec -T db psql -U bni_user bni_tlr < backup.sql

# Prisma migrations (run via temporary container)
docker compose run --rm app npx prisma migrate deploy
```

---

## Disk-full Guardrails

Background: prod root partition (48 GB) filled to 100% twice in 48 hours
(2026-04-17, 2026-04-19) as deploys accumulated images + build cache. Postgres
crashed both times. The guardrails below make that failure mode near-impossible.

### One-time install on the App VM

After the guardrails PR is merged, SSH to the VM, pull the latest repo, and
enable the docker-cleanup timer:

```bash
ssh bni@192.168.2.25
cd ~/bni-tlr
git pull gitlab main

# Script must be executable (git should preserve the exec bit; chmod if not)
chmod +x scripts/deploy/docker-cleanup.sh

# Install the systemd unit
sudo cp scripts/deploy/docker-cleanup.service  /etc/systemd/system/
sudo cp scripts/deploy/docker-cleanup.timer    /etc/systemd/system/
sudo systemctl daemon-reload

# Enable + start
sudo systemctl enable --now docker-cleanup.timer

# Confirm scheduled
systemctl list-timers | grep docker-cleanup

# Trigger once to verify
sudo systemctl start docker-cleanup.service
journalctl -u docker-cleanup.service -n 20
```

> **Note (2026-04-30):** the legacy hourly `disk-alert.{sh,service,timer}`
> was retired in favor of Prometheus `DiskUsageHigh` / `DiskUsageCritical`
> rules in `tds-infra`. Both the script and unit files are gone from this
> repo as of MR !91. If you're restoring from an older VM snapshot that
> still has the timer enabled, run
> `sudo systemctl disable --now disk-alert.timer && sudo rm /etc/systemd/system/disk-alert.{service,timer}`.

### What each piece does

| Layer | File | Purpose |
|---|---|---|
| **Prevention** | `scripts/deploy/docker-cleanup.sh` | Weekly (Sun 03:00 local). Prunes images untagged > 7d, caps build cache at 2 GB, drops stopped containers > 24h. |
| **Early signal** | Prometheus `DiskUsageHigh` (>85%, 10m) / `DiskUsageCritical` (>90%, 5m) | Configured in [`tds-infra/monitoring/prometheus/rules/alerts.yml`](https://192.168.0.25/tds/tds-infra/-/blob/main/monitoring/prometheus/rules/alerts.yml). Telegram via Alertmanager. |
| **Deploy gate** | `scripts/deploy-zero-downtime.sh` `check_free_space()` | Refuses deploy when `/` ≥ 80%. `FORCE_DEPLOY=1` bypass for genuine emergencies. |

### Registry retention (GitLab native container registry cleanup policy)

GitLab CE provides a native container registry cleanup policy to prevent storage accumulation without requiring custom maintenance jobs or API PAT tokens (`MAINTENANCE_PAT`).

**Native cleanup policy configuration:**

Navigate in GitLab to:
`Settings` → `Packages and registries` → `Container Registry` → `Cleanup policy` (or `Clean up image tags`)

Configure the following retention rules:
- **Status**: Enabled
- **Keep tags matching**: `^(prod|staging|latest|next-latest|v?[0-9]+(\.[0-9]+)*.*)$`
- **Keep the N most recent tags**: `10`
- **Remove tags matching**: `.*`
- **Remove tags older than**: `14d`

**What this policy enforces:**
1. **Preserves deployable & promotional tags**: `:prod`, `:staging`, `:latest`, and `:next-latest` are never removed.
2. **Preserves semantic version tags**: Any release tag such as `:v1.0.0` or `:1.0` is permanently preserved.
3. **Retains rollback capability**: The 10 most recent `$CI_COMMIT_SHORT_SHA` images per service are kept, enabling instant rollback to any recent commit.
4. **Automated cleanup**: Stale untagged or older commit images beyond the newest 10 are deleted after 14 days by GitLab's built-in background worker without needing scheduled pipelines.

### Per-build image-size budget

`scripts/ci/check-image-size.sh` runs in the main-branch build job after each
image is pushed. It fails the build — blocking the `:latest` tag update — if
any image exceeds its budget:

| Image | Budget |
|-------|--------|
| `app` | 1200 MB |
| `ppt-service` | 1200 MB |
| `bni-worker` (registry path: `worker`) | 4000 MB |

The commit itself still lands on `main`; only the deploy is blocked. To raise
a budget legitimately (e.g. a hotfix genuinely needs more headroom), bump the
number in `scripts/ci/check-image-size.sh` **in the same MR** that bloats the
image. Never silence the check with `|| true` or by commenting it out.

---

## Growing the App VM root disk (`/dev/sda2`)

The BNI TLR VM root disk was grown from 48 GB → 72 GB on 2026-04-24 after the
disk-full incidents of 2026-04-17 and 2026-04-19. At 72 GB the steady-state
footprint is ~49% — comfortable headroom for the pre-deploy 80% gate even
under a cascade of same-day deploys.

**Repeat this procedure if** steady-state usage (between weekly prunes) trends
above 60% despite Layers 1-4 of the disk-full guardrails being in place. Don't
pre-emptively grow without that trend; prefer slimming images first.

### Prerequisites

- Hypervisor console / CLI access to the VM's virtual disk.
- Filesystem verified as **ext4** (online-resize-safe). Confirm before you
  start:
  ```bash
  ssh bni@192.168.2.25
  df -T /
  # Look for "ext4" in the Type column for /dev/sda2 mounted at /
  ```
- A fresh hypervisor-level snapshot immediately before step 1 below, as the
  rollback path (see bottom of this section).
- `growpart` available on the guest (`which growpart`; if missing:
  `sudo apt install cloud-guest-utils`). Install this BEFORE starting the
  procedure — `apt` may misbehave if the disk you're trying to fix fills
  mid-install.

### Procedure (online, zero downtime)

1. **Hypervisor — expand the virtual disk.** The exact command depends on the
   hypervisor. Examples for growing from 48 GB → 72 GB:

   ```bash
   # Proxmox (run on the Proxmox host; replace <vmid> with the VM's numeric ID)
   qm resize <vmid> scsi0 72G

   # ESXi (run on the ESXi host or via vCLI)
   vmkfstools -X 72G /vmfs/volumes/<datastore>/<vm-name>/<vm-name>.vmdk

   # KVM/libvirt (run on the KVM host)
   virsh blockresize <domain> /var/lib/libvirt/images/<disk>.qcow2 72G
   ```

2. **SSH to the guest.**

   ```bash
   ssh bni@192.168.2.25
   ```

3. **Verify the guest sees the new size.**

   ```bash
   lsblk /dev/sda
   # /dev/sda should now report 72G total. If it still shows 48G,
   # the hypervisor resize didn't propagate — do NOT continue.
   ```

4. **Grow the partition.**

   ```bash
   sudo growpart /dev/sda 2
   ```

5. **Grow the filesystem.**

   ```bash
   sudo resize2fs /dev/sda2
   ```

6. **Confirm.**

   ```bash
   df -h /
   # Expect: Size ~72G, Use% < 50%.
   ```

### Verification criteria

- `df -h /` reports a total of ~72 GB and **< 50% used**.
- `docker compose ps` shows all containers still `Up` and healthy throughout
  — nothing should have bounced during the resize.
- The next main-branch deploy passes the pre-deploy 80% disk gate in
  `scripts/deploy-zero-downtime.sh` without needing `FORCE_DEPLOY=1`.

### Rollback

You cannot online-shrink a running ext4 filesystem, and offline-shrinking
requires downtime plus a full fsck. **Do not attempt to shrink.** If anything
goes wrong during the grow (guest doesn't see the new size, `growpart` errors,
`resize2fs` errors), restore from the hypervisor-level snapshot you took in
the prerequisites. That's the safe path.

---

## Monitoring stack (Prometheus + Grafana + Alertmanager)

The monitoring stack lives in the platform repo at [`tds/tds-infra`](https://192.168.0.25/tds/tds-infra), running on a dedicated VM (`monitoring-server`, 192.168.2.31). It scrapes node_exporter, cAdvisor, postgres_exporter, Traefik, and blackbox probes for kronos.

- **Configs / runbook / install guide:** all in `tds-infra` ([monitoring/](https://192.168.0.25/tds/tds-infra/-/tree/main/monitoring), [runbooks/monitoring.md](https://192.168.0.25/tds/tds-infra/-/blob/main/runbooks/monitoring.md), [monitoring/README.md](https://192.168.0.25/tds/tds-infra/-/blob/main/monitoring/README.md)).
- **Data (host, NOT in repo):** `/opt/monitoring/data/{prometheus,grafana,alertmanager}` on the monitoring VM.
- **Dashboards:** Grafana at `http://192.168.2.31:3000` (LAN only). Prometheus (`:9090`) and Alertmanager (`:9093`) bind to `127.0.0.1` only; reach them via `ssh -L` or Grafana's Explore tab.
- **Kronos-specific notes** (Traefik access log, scrape inventory): [`tds-infra → projects/kronos/`](https://192.168.0.25/tds/tds-infra/-/tree/main/projects/kronos).

---

## Cloudflare Tunnel

```bash
# Status
sudo systemctl status cloudflared

# Restart
sudo systemctl restart cloudflared

# Logs
sudo journalctl -u cloudflared -f
```

Config: `/etc/cloudflared/config.yml`

---

## Backups (GitLab VM)

Automated via cron on `192.168.0.25`:
- **Daily 2 AM:** GitLab data backup (`gitlab-backup create`)
- **Weekly Sunday 3 AM:** Config backup (`gitlab.rb`, `gitlab-secrets.json`)
- **Retention:** 7 days

---

## Safe Database Migrations

All migrations run via `npx prisma migrate deploy` inside the deploy script, before the app container is updated. Follow the expand-contract pattern:

### Rules

| Never do this in one deploy | Do this instead |
|---|---|
| Rename a column | Deploy 1: add new column + backfill. Deploy 2: switch reads. Deploy 3: drop old column. |
| Add `NOT NULL` without a default | Add the column as nullable or with a `DEFAULT`, backfill, then add the constraint. |
| Drop a column that running code reads | Remove all code references first, deploy, then drop the column. |
| Run a migration without a backup | The deploy script auto-creates `backups/pre-migrate-*.sql` — verify it exists. |

### CREATE INDEX CONCURRENTLY

Prisma wraps each migration in a transaction. `CREATE INDEX CONCURRENTLY` cannot run inside a transaction. To work around this:

1. Create the migration file with `npx prisma migrate dev --create-only`.
2. Edit the generated SQL: remove the `BEGIN`/`COMMIT` wrapper or add `-- CreateIndex` outside the transaction block.
3. Run the index creation manually on the VM:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml \
  exec db psql -U bni_user -d bni_tlr \
  -c "CREATE INDEX CONCURRENTLY idx_name ON table_name (column);"
```

4. Mark the migration as applied: `npx prisma migrate resolve --applied <migration_name>`.

### Restoring from backup

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml \
  exec -T db psql -U bni_user -d bni_tlr < backups/pre-migrate-YYYYMMDD-HHMMSS.sql
```

---

## Troubleshooting

Quick alias for brevity (set in your shell profile):

```bash
alias dc='docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml'
```

### 502 during deploy

Traefik's retry middleware (4 attempts, 500ms initial interval) handles brief 502s during container restart. If 502s persist:

```bash
dc logs --tail=50 app        # check app startup errors
dc ps                        # verify app container is running and healthy
dc logs traefik              # check Traefik routing
```

### Migration fails

- A backup was auto-created in `backups/` before the migration ran.
- Read the error output from the deploy script.
- Fix the migration SQL, commit, push, and redeploy.
- If you need to restore the DB, see the "Safe Database Migrations" section above.

### Worker stuck on shutdown

The worker has an 1800-second (30-minute) graceful shutdown period for long-running Playwright jobs.

```bash
dc logs --tail=100 bni-worker    # check what it's doing
```

If it is truly stuck (past the grace period or unresponsive):

```bash
dc kill bni-worker               # force kill
dc up -d --no-deps bni-worker    # restart
```

### Smoke test fails (auto-rollback)

The deploy script auto-rolls back to the previous tag if the smoke test fails 5 times. Check:

```bash
dc logs --tail=50 app                        # app crash or startup failure
dc logs traefik                              # routing misconfiguration
curl -v http://localhost/api/health          # bypass tunnel, test locally
```

### Registry pull fails

```bash
echo "$CI_REGISTRY_PASSWORD" | docker login "$CI_REGISTRY" -u "$CI_REGISTRY_USER" --password-stdin
```

Verify `CI_REGISTRY`, `CI_REGISTRY_USER`, and `CI_REGISTRY_PASSWORD` are set correctly in GitLab → Settings → CI/CD → Variables.

### Traefik not routing to app

1. Verify labels are applied: `dc config | grep -A 10 traefik`
2. Confirm the app is on the `bni-network`: `docker network inspect bni-network | grep -A 2 app`
3. Check Traefik's provider list: `dc logs traefik | grep -i provider`

---

## Adding or Removing Services

To add a new service to the zero-downtime stack:

1. **Traefik routing** (if it needs external access): Add labels to the service in `docker-compose.yml`:
   ```yaml
   labels:
     - "traefik.enable=true"
     - "traefik.http.routers.myservice.rule=PathPrefix(`/my-path`)"
     - "traefik.http.routers.myservice.entrypoints=web"
     - "traefik.http.services.myservice.loadbalancer.server.port=8080"
   ```

2. **Deploy/rollback scripts**: Add the service name to the `docker compose pull` and `docker compose up` lines in both `scripts/deploy-zero-downtime.sh` and `scripts/rollback.sh`. Also add an entry to the `SVC_IMAGE` map at the top of `deploy-zero-downtime.sh` if the service's registry image path differs from its compose name (e.g. `bni-worker` → `/worker`).

3. **CI build stage**: Add a build block to `.gitlab-ci.yml`:
   ```yaml
   - docker build -t $CI_REGISTRY_IMAGE/myservice:$CI_COMMIT_SHORT_SHA -t $CI_REGISTRY_IMAGE/myservice:latest ./myservice
   - docker push $CI_REGISTRY_IMAGE/myservice:$CI_COMMIT_SHORT_SHA
   - docker push $CI_REGISTRY_IMAGE/myservice:latest
   ```
   Also add a size budget row in `scripts/ci/check-image-size.sh`.

4. **Compose overlay**: If the service needs prod-specific config (resource limits, env files), add it to `docker-compose.prod.yml`.

5. **Network**: Ensure the service is on `bni-network` so Traefik and other services can reach it.

To remove a service: reverse the above steps. Remove the service from the deploy/rollback scripts first, then remove the compose definition.

---

## Related Docs

- [README.md](../README.md) — Project overview, setup, workflow
- [AGENT_EXECUTION_GUIDE.md](AGENT_EXECUTION_GUIDE.md) — Claude execution scaffolding (worktrees, pre-commit gates, MR/deploy watching)
- [tds/tds-infra → gitlab/runbook.md](https://192.168.0.25/tds/tds-infra/-/blob/main/gitlab/runbook.md) — GitLab CE tokens + CE approval quirks (platform repo)
- [tds/tds-infra → runbooks/monitoring.md](https://192.168.0.25/tds/tds-infra/-/blob/main/runbooks/monitoring.md) — Prometheus/Grafana/Alertmanager stack (platform repo)
- [decisions/2026-04-24-infra-landed.md](decisions/2026-04-24-infra-landed.md) — MR !41 + !42 + !43 landing snapshot
