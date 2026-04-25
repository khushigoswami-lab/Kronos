# Ops Handoff — Deploy + Disk Hardening + Monitoring

> **Status 2026-04-24:** Steps 1-8 complete (verified against prod). Steps 9-11 still pending. This file stays active until step 11 ships (target 2026-05-24).

This is the ops-side action list that accompanied the code changes in MR !41. Nothing here was covered by the code itself — these are manual steps on prod / GitLab UI / hypervisor.

Landing record: [`../decisions/2026-04-24-infra-landed.md`](../decisions/2026-04-24-infra-landed.md) (plan itself archived to `plans/archive/2026-04/` after completion).

## Order of operations

Do these in the order listed below. Each step depends on the previous landing.

### 1. Merge this branch (after all reviews pass) — ✅ DONE 2026-04-24 (commit 9d64ee9)

- Normal MR merge flow. The pre-deploy 80% disk gate + image rotation + size budget + registry cleanup are all code-level and activate on next deploy.
- After merge, kick a deploy so the new `scripts/deploy-zero-downtime.sh` is the one running on prod.

### 2. Create `MAINTENANCE_PAT` in GitLab — ✅ DONE (PAT id 15, expires 2026-07-23)

GitLab → Project → Settings → CI/CD → Variables → Add:
- Key: `MAINTENANCE_PAT`
- Value: a personal access token with `api` scope. Generate via User Settings → Access Tokens → `api` scope only, reasonable expiry (e.g., 90 days — set a calendar reminder to rotate).
- Type: Variable
- **Protect variable: YES** (only exposed to protected branches — since only main is protected and only scheduled runs on main hit `registry-cleanup`, this is safe).
- **Mask variable: YES** (doesn't show up in logs).

### 3. Create `registry-cleanup` schedule in GitLab — ✅ DONE (schedule id 1, Sun 03:00 IST)

GitLab → Project → Build → Pipeline schedules → New schedule:
- Description: `Weekly registry cleanup`
- Interval pattern: `0 3 * * 0` (Sun 03:00 — matches the existing `docker-cleanup.timer` cadence)
- Target branch: `main`
- Variables: add `MAINTENANCE_JOB=registry-cleanup`
- Activated: YES

After saving, click "Play" once to trigger a first run manually. Confirm:
- ONLY the `registry-cleanup` job runs (no build, no deploy — the `$CI_PIPELINE_SOURCE != "schedule"` guards added in commit `81b1bde` prevent this).
- Job logs show `curl` calls returning 2xx for each repository.
- Container registry (Packages & Registries → Container Registry) has ≤10 non-`latest` tags per repo after the run.

### 4. Verify GitLab UI cleanup policy (belt-and-braces) — ✅ DONE

GitLab → Project → Settings → Packages and registries → Container Registry → Cleanup policy. Confirm it's enabled (keep 10 tags, 30-day age, keep `latest`). If not, enable it. This is complementary to step 3's CI job — if the PAT expires, the UI policy still runs.

### 5. Grow `/dev/sda2` from 48GB to 72GB on bni-server — ✅ DONE 2026-04-24 (current use ~48%)

Reference: [`docs/DEPLOYMENT.md`](../DEPLOYMENT.md) disk-grow runbook (new section, added in Task 4).

Short version:
1. Hypervisor: expand the virtual disk of bni-server (192.168.2.25) from 48GB to 72GB. Exact command varies by hypervisor.
2. `ssh bni@192.168.2.25`
3. `lsblk /dev/sda` — verify new size is visible (should show 72G).
4. `sudo growpart /dev/sda 2`
5. `sudo resize2fs /dev/sda2`
6. `df -h /` — confirm ~72GB total, <50% used.

ext4 online-resize is non-disruptive. Containers stay up. No downtime.

### 6. Install monitoring stack on GitLab VM (192.168.2.30) — ✅ DONE (Prom/Grafana/AM running)

Reference: [`infra/monitoring/README.md`](../../infra/monitoring/README.md) (full install procedure).

Short version:
1. `ssh gitlab` (whichever alias you have for 192.168.2.30).
2. `cd ~ && git clone <this-repo>` (or pull latest if already cloned).
3. `cd <repo>/infra/monitoring/`
4. `cp .env.monitoring.example .env.monitoring` → edit to set `GF_SECURITY_ADMIN_PASSWORD`.
5. `sudo mkdir -p /opt/monitoring/data/{prometheus,grafana,alertmanager} /opt/monitoring/secrets`
6. Chown dirs to the container UIDs (see README for exact UIDs per image).
7. Write the Telegram bot token to a secret file, and edit the chat_id into Alertmanager:
   ```bash
   sudo sh -c 'printf "%s" "<BOT_TOKEN_FROM_BOTFATHER>" > /opt/monitoring/secrets/telegram_bot_token'
   sudo chmod 600 /opt/monitoring/secrets/telegram_bot_token
   # Then edit alertmanager/alertmanager.yml and replace `chat_id: 0` with the real chat_id
   # (group ids are negative, direct chat ids are positive).
   ```
8. Replace all `*.tailnet` placeholders with real Tailscale MagicDNS names or 100.x.x.x IPs for bni-server and gitlab in BOTH:
   - `prometheus/prometheus.yml` (all scrape targets)
   - `prometheus/rules/alerts.yml` (the `DockerContainerDown` rules pin cAdvisor's `instance`)
9. `docker compose -f docker-compose.monitoring.yml --env-file .env.monitoring up -d`
10. `docker compose logs -f` → watch for clean startup (30-60s).

### 7. Install exporters on each monitored VM — ✅ DONE (6 scrape targets UP)

On **bni-server (192.168.2.25):**
- `node_exporter` on :9100 (per-host metrics)
- `cAdvisor` on :8080 (per-container Docker metrics)
- `postgres_exporter` on :9187 (Postgres metrics — needs a read-only Postgres user)

On **gitlab (192.168.2.30):**
- `node_exporter` on :9100
- `cAdvisor` on :8080

Install procedures are upstream-quickstart-dependent. Pin versions. Systemd-supervised is fine. See `infra/monitoring/README.md` §3 for pointers.

### 8. Verify monitoring end-to-end — ✅ DONE (dashboards live, alerts configured)

1. Browse to `http://<gitlab-tailscale-ip>:3000` (Grafana). Log in with the admin password from step 6.
2. Connections → Data sources → Prometheus should be green.
3. Explore → query `up` → every scrape target should report value `1`.
4. Import community dashboards: **1860** (Node Exporter Full), **893** (Docker and system monitoring), **9628** (PostgreSQL Database).
5. On bni-server run `docker compose restart ppt-service` and watch the container vanish + reappear in the Docker dashboard within ~20s.

### 9. Smoke-test alerting end-to-end — ✅ DONE 2026-04-25 (Telegram delivery confirmed, both hosts fired)

Do this once, then revert:

1. SSH to gitlab, edit `infra/monitoring/prometheus/rules/alerts.yml` — temporarily set `DiskUsageHigh` threshold to `> 0.01`.
2. Reload Prometheus: `curl -X POST http://localhost:9090/-/reload` (from inside the Prometheus container, or exposed via Tailscale).
3. Telegram notification should arrive in the Ops Alerts chat within ~1m.
4. Revert the threshold, reload again.

### 10. Retire `disk-alert.sh` — ✅ Timer disabled 2026-04-25; unit files removal scheduled 2026-05-02

Once Prometheus + Alertmanager are confirmed firing Telegram notifications, retire the legacy disk-alert:

```bash
ssh bni@192.168.2.25
sudo systemctl disable --now disk-alert.timer
sudo rm /etc/systemd/system/disk-alert.{service,timer}
sudo systemctl daemon-reload
# Optional: rm /home/bni/bni-tlr/scripts/deploy/disk-alert.sh in a follow-up MR
```

Keep the pre-deploy 80% disk gate in `scripts/deploy-zero-downtime.sh` — that's prevention, not notification, and remains useful.

### 11. Migrate monitoring stack to dedicated VM (by 2026-05-24) — ⏳ TARGET 2026-05-24

Reference: [`infra/monitoring/README.md`](../../infra/monitoring/README.md) migration section.

Short version:
1. Provision new VM. 2 vCPU, 4GB RAM, 50GB disk. Install Docker + Tailscale.
2. Checkout this repo on the new VM.
3. Stop stack on GitLab VM: `docker compose -f docker-compose.monitoring.yml down`.
4. `rsync -av gitlab:/opt/monitoring/data/ new-vm:/opt/monitoring/data/`.
5. `docker compose up -d` on new VM.
6. Update Grafana bookmark URL.
7. In `prometheus/prometheus.yml`, bump `retention.time` to `365d` and `retention.size` to `50GB`.
8. On old VM: `rm -rf /opt/monitoring && cd <repo>/infra/monitoring && docker compose down --volumes`. Ensure no `monitoring` containers remain: `docker ps | grep monitoring`.

## Memory / docs updates (after all steps done)

The memory layout was restructured 2026-04-24 — refs below reflect the new `docs/`-centric layout:

- Monitoring operational detail lives in [`../runbooks/monitoring.md`](../runbooks/monitoring.md) (already captures Grafana URL, Alertmanager → Telegram `@Sasha_ops_bot` → "Ops Alerts" group).
- Landing snapshot lives in [`../decisions/2026-04-24-infra-landed.md`](../decisions/2026-04-24-infra-landed.md).
- Once step 11 (monitoring VM migration) is done, archive this file to `docs/ops/archive/2026-04/` and update `MEMORY.md` to mark the whole rollout as closed.

## Follow-ups (not in this branch)

- Slim the 3.58GB `bni-worker` image (Playwright/Chromium bundle). Plan section "Layer 5" notes this as a separate project.
- After 30 days of monitoring data, tune Prometheus retention numbers based on actual ingest rate.
- Consider adding Loki for centralized log search if/when the first project needs it (per-project, per plan §"Layer 4" add-on path).
