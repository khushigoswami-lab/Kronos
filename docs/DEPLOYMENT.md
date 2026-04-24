# Deployment & Operations Guide - Kronos BNI-TLR

**Last Updated:** April 24, 2026

---

## Infrastructure

| Component | Location | Purpose |
|-----------|----------|---------|
| **GitLab CE** | `192.168.2.30` | Source code, CI/CD, container registry |
| **App VM** | `bni@192.168.2.25` | Production (Docker Compose + Traefik) |
| **Domain** | `kronos.letsdoitsmartly.com` | Public access via Cloudflare Tunnel |
| **Registry** | `192.168.2.30:5050` | Docker images (app, ppt-service, worker) |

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

### Main Pipeline (on merge to main)

```
build (3 Docker images → registry)  →  deploy (zero-downtime, automatic)
```

1. Builds and pushes 3 images: `app`, `ppt-service`, `worker`
2. SSHs to App VM, runs `deploy-zero-downtime.sh`
3. Rolling update: scale up → health check → stop old container
4. Smoke test: `curl /api/health`
5. Auto-rollback if smoke test fails

**Deploy is fully automatic — no manual trigger needed.**

### CI/CD Variables

Set in GitLab → `tds/kronos` → Settings → CI/CD → Variables:

| Variable | Purpose | Required |
|----------|---------|----------|
| `DEPLOY_SSH_KEY` | SSH key for App VM (file type, masked) | Yes |
| `DEPLOY_HOST` | App VM IP (`192.168.2.25`) | Yes |
| `DEPLOY_USER` | SSH user (`bni`) | Yes |
| `APPROVAL_CHECK_TOKEN` | PAT for approval enforcement | Yes |
| `AI_REVIEW_ENABLED` | `true`/`false` — toggle AI code review | Optional |
| `APPROVAL_CHECK_ENABLED` | `true`/`false` — toggle approval enforcement | Optional |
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

# 4. Create MR on GitLab (https://192.168.2.30)
#    Pipeline runs automatically: lint, typecheck, build-verify, SAST

# 5. Merge to main
#    Build + deploy triggers automatically — zero-downtime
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

> **Note (2026-04-24):** The hourly `disk-alert.timer` is being retired in
> favor of Prometheus-based alerts (see [Monitoring stack](#monitoring-stack-prometheus--grafana--alertmanager)
> below). On a fresh install, **SKIP the `disk-alert.*` unit-file copies** —
> only install `docker-cleanup.*`. The `disk-alert` install lines below are
> kept for historical/debug reference and for operators restoring an older
> VM snapshot. See also [Retirement of the old disk-alert timer](#retirement-of-the-old-disk-alert-timer).

### One-time install on the App VM

After the guardrails PR is merged, SSH to the VM, pull the latest repo, and
enable the two systemd timers:

```bash
ssh bni@192.168.2.25
cd ~/bni-tlr
git pull gitlab main

# Scripts must be executable (git should preserve the exec bit; chmod if not)
chmod +x scripts/deploy/docker-cleanup.sh scripts/deploy/disk-alert.sh

# Install the systemd units
sudo cp scripts/deploy/docker-cleanup.service  /etc/systemd/system/
sudo cp scripts/deploy/docker-cleanup.timer    /etc/systemd/system/
sudo cp scripts/deploy/disk-alert.service      /etc/systemd/system/
sudo cp scripts/deploy/disk-alert.timer        /etc/systemd/system/
sudo systemctl daemon-reload

# Enable + start both timers
sudo systemctl enable --now docker-cleanup.timer
sudo systemctl enable --now disk-alert.timer

# Confirm scheduled
systemctl list-timers | grep -E 'docker-cleanup|disk-alert'

# Optional: configure Slack-compatible alert webhook (falls back to motd if unset)
sudo mkdir -p /etc/bni-tlr
sudo tee /etc/bni-tlr/disk-alert.env > /dev/null <<EOF
DISK_ALERT_WEBHOOK_URL=https://hooks.slack.com/services/XXX/YYY/ZZZ
EOF
sudo chmod 600 /etc/bni-tlr/disk-alert.env

# Trigger each once to verify
sudo systemctl start docker-cleanup.service
journalctl -u docker-cleanup.service -n 20
sudo systemctl start disk-alert.service
journalctl -u disk-alert.service -n 10
```

### What each piece does

| Layer | File | Purpose |
|---|---|---|
| **Prevention** | `scripts/deploy/docker-cleanup.sh` | Weekly (Sun 03:00 local). Prunes images untagged > 7d, caps build cache at 2 GB, drops stopped containers > 24h. |
| **Early signal** | `scripts/deploy/disk-alert.sh` | Hourly. Warn at 80%, critical at 90%, destructive auto-prune at 95%. Webhook (if configured) + motd banner fallback. |
| **Deploy gate** | `scripts/deploy-zero-downtime.sh` `check_free_space()` | Refuses deploy when `/` ≥ 80%. `FORCE_DEPLOY=1` bypass for genuine emergencies. |

### Registry retention (authoritative: scheduled CI job)

GitLab CE accumulates every image from every MR in its container registry.
Authoritative retention is enforced by the scheduled `registry-cleanup` job in
`.gitlab-ci.yml`, which calls the GitLab API to keep only the 10 most recent
tags (plus `:latest`) and drops tags older than 14 days. The UI cleanup policy
below is kept as a belt-and-braces backup only.

**One-time ops setup:**

1. **Create the PAT.** In GitLab → User Settings → Access Tokens, generate a
   PAT with `api` scope. Then add it under `tds/kronos` → Settings → CI/CD →
   Variables as `MAINTENANCE_PAT` (type: Variable; flags: **Protected** and
   **Masked**). Set a reasonable expiry (e.g. 90 days) and add a calendar
   reminder to rotate — PATs expire silently, and if the scheduled
   `registry-cleanup` job stops running, retention silently drifts onto the
   belt-and-braces UI policy (30-day age vs 14-day here).
2. **Schedule the job.** GitLab → `tds/kronos` → CI/CD → Schedules → New
   schedule. Weekly (e.g. Sundays 04:00). Add a variable
   `MAINTENANCE_JOB=registry-cleanup`. Target branch: `main`.
3. **Verify first run.** After the first scheduled trigger, confirm the
   pipeline's `registry-cleanup` job exits 0 and the job log lists the deleted
   tags per repository.

**Belt-and-braces UI policy (optional):**

```
Admin → Settings → Packages and registries → Container Registry → Cleanup policy
Keep the N most recent tags: 10
Remove tags older than: 30 days
```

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

Prometheus + Grafana + Alertmanager stack for disk, container, and Postgres
metrics with Telegram alerting (via a Telegram bot + destination chat).

- **Configs:** `infra/monitoring/` in this repo (compose file, scrape config,
  alert rules, Alertmanager routing, Grafana provisioning).
- **Data (host, NOT in repo):** `/opt/monitoring/data/{prometheus,grafana,alertmanager}`.
- **Dashboards:** Grafana at `http://<tailscale-ip>:3000` — behind Tailscale,
  not public. Prometheus (`:9090`) and Alertmanager (`:9093`) bind to
  `127.0.0.1` only; reach them via `ssh -L` or via Grafana's Explore tab.
- **Install / migrate:** see [`infra/monitoring/README.md`](../infra/monitoring/README.md)
  for the full first-install procedure, per-target-VM exporter setup, and the
  rsync-based migration from the GitLab VM to a dedicated monitoring VM.

### Retirement of the old disk-alert timer

Once the new Prometheus alerts (`DiskUsageHigh`, `DockerContainerDown`,
`PostgresTooManyConnections`, `HostMemoryHigh`, `PrometheusTargetDown`) are
confirmed firing correctly to Telegram in production, retire the legacy
hourly disk-alert timer on the App VM:

```bash
ssh bni@192.168.2.25
sudo systemctl disable --now disk-alert.timer
# Leave the unit files in place for ~1 week as rollback insurance.
# Then, once confident Prometheus is reliable:
sudo rm /etc/systemd/system/disk-alert.{service,timer}
sudo systemctl daemon-reload
```

Keep in place:
- `scripts/deploy/docker-cleanup.sh` + its timer (still the weekly prune).
- The pre-deploy 80% disk gate in `scripts/deploy-zero-downtime.sh` (defence
  in depth — an alert is not a deploy gate).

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

Automated via cron on `192.168.2.30`:
- **Daily 2 AM:** GitLab data backup (`gitlab-backup create`)
- **Weekly Sunday 3 AM:** Config backup (`gitlab.rb`, `gitlab-secrets.json`)
- **Retention:** 7 days

---

## Related Docs

- [README.md](../README.md) — Project overview, setup, workflow
- [ZERO-DOWNTIME-DEPLOY-RUNBOOK.md](ZERO-DOWNTIME-DEPLOY-RUNBOOK.md) — Deploy troubleshooting
