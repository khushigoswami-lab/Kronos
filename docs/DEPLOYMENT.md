# Deployment & Operations Guide - Kronos BNI-TLR

**Last Updated:** April 16, 2026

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

### Registry retention (optional, one-time, no code)

GitLab CE accumulates every image from every MR in its container registry. Set
a retention policy under:

```
Admin → Settings → Packages and registries → Container Registry → Cleanup policy
Keep the N most recent tags: 10
Remove tags older than: 30 days
```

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
