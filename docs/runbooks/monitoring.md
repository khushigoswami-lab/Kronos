# Monitoring Stack Runbook

> Prometheus + Grafana + Alertmanager on dedicated monitoring VM. Telegram alerts. Migrated 2026-04-25.

## Stack

Dedicated VM: `monitoring-server` at LAN IP 192.168.2.31 (Debian 13, Docker 29.4.1). No Tailscale — LAN-only access; Telegram covers remote alerting.

- Prometheus v2.55.0 (127.0.0.1:9090 only) — scrapes every 15s, retention 365d/50GB
- Grafana 11.3.0 (0.0.0.0:3000 — browse at http://192.168.2.31:3000) — admin / `Csa7TUMvV5BnPVj8c+pUpEFfPCulmB0f`
- Alertmanager v0.27.0 (127.0.0.1:9093 only) → Telegram

## Scrape targets

10 targets:
- node_exporter on both VMs (192.168.2.25:9100 bni-server, 192.168.2.30:9100 gitlab-vm)
- cAdvisor on both VMs (192.168.2.25:8080 bni-server, 192.168.2.30:18080 gitlab-vm)
- postgres_exporter on bni-server (192.168.2.25:9187)
- traefik on bni-server (192.168.2.25:8082)
- blackbox: external HTTPS probe of https://kronos.letsdoitsmartly.com (public path)
- blackbox_internal: HTTPS probe of https://192.168.2.30 (GitLab CE, LAN path)
- blackbox_tcp: TCP probe of 192.168.2.25:80 (Traefik, LAN path; Traefik is domain-routed and never serves 2xx on bare IP, so TCP is the right check)

GitLab VM's cAdvisor uses port 18080 (GitLab Puma holds 8080). node_exporter on GitLab VM uses bridge+published port (NOT host network) because DOCKER-USER iptables REJECT blocks host-mode containers from the bridge network.

## Alertmanager routing

- Bot `@Sasha_ops_bot` → group "Ops Alerts" (chat_id -5236225170, committed in alertmanager.yml)
- Bot token at `/opt/monitoring/secrets/telegram_bot_token` (chown 65534:65534, chmod 600) — Alertmanager container uid `nobody`, MUST be readable by that uid
- Mount target inside container: `/run/secrets/telegram_bot_token` (NOT `/etc/alertmanager/...` because that's `:ro` mounted and you can't overlay a file inside a read-only mount)

## Paths on monitoring-server (192.168.2.31)

- Stack compose + configs: `/home/sasha/kronos/infra/monitoring/` (live git clone of this repo, currently tracking `feat/monitoring-phase-b`)
- Persistent data: `/opt/monitoring/data/{prometheus,grafana,alertmanager}` (NOT in repo)
- Secrets: `/opt/monitoring/secrets/` (NOT in repo)

Exporter composes (on the VMs being scraped, not here):
- GitLab VM: `/home/gitlab/exporters/compose.yml`
- bni-server: `/home/bni/exporters/compose.yml`

## Repo-side canonical copies

Use these for re-sync or fresh install:
- `infra/monitoring/docker-compose.monitoring.yml`
- `infra/monitoring/prometheus/{prometheus.yml,rules/alerts.yml}`
- `infra/monitoring/alertmanager/alertmanager.yml`
- `infra/monitoring/grafana/provisioning/`
- `infra/monitoring/exporters/{gitlab-vm,bni-server}-compose.yml`
- `infra/monitoring/README.md` — full install + migration runbook

To sync repo changes to the running stack (e.g. after merging an MR that touches `infra/monitoring/`):
```bash
ssh sasha@192.168.2.31
cd /home/sasha/kronos
git pull
cd infra/monitoring
docker compose -f docker-compose.monitoring.yml --env-file .env.monitoring up -d
# Hot-reload (no container restart needed) for rule/route changes:
curl -s -X POST http://127.0.0.1:9090/-/reload      # Prometheus
curl -s -X POST http://127.0.0.1:9093/-/reload      # Alertmanager
```

## Alert rules

39 rules across 5 groups (full source: [`infra/monitoring/prometheus/rules/alerts.yml`](../../infra/monitoring/prometheus/rules/alerts.yml)):

- **host** — disk/memory/CPU/load/network/swap/OOM/file-descriptor/clock-sync (incl. DiskUsageHigh, DiskUsageCritical, HostMemoryHigh/Critical, OOMKillDetected, HostHighLoadAverage)
- **traefik** — TraefikHighHttp5xxRate (`for: 15m` — bumped from 5m so brief 502 tails during WAN outages don't double-page alongside SiteDown), TraefikConfigReloadFailed
- **postgres** — connections, deadlocks, long-running queries, lock waits, checkpoint pressure, rollback rate, replication lag, exporter scrape, table bloat, PostgresTableNotVacuumed
- **availability** — SiteDown (external blackbox probe), SiteSlowResponse (>3s, suppressed by SiteDown via alertmanager inhibit_rule), InternalServiceDown (LAN probes), SSLCertExpiringSoon/Critical
- **meta** — PrometheusTargetDown, AlertmanagerNotificationFailed, PrometheusTSDBError

The `docker` group was removed 2026-04-24 — cAdvisor v0.52 + Docker 29 doesn't populate the `name` label reliably. Container outages are caught indirectly via blackbox probes + the deploy script's `assert_service_image` helper.

## Traefik access log

Enabled via `--accesslog` flags in [docker-compose.traefik.yml](../../docker-compose.traefik.yml). Written as JSON to `/var/log/traefik/access.log` on bni-server (host bind mount, survives container restarts).

Important: `ClientHost` will always show the Cloudflare Tunnel container IP (e.g. `172.18.0.1`) since Cloudflare terminates the public TCP connection. The real visitor IP comes from the `CF-Connecting-IP` header — surfaced in the log under `request_Cf-Connecting-Ip`. Always use that field for forensics, not `ClientHost`.

```bash
# Tail
ssh bni@192.168.2.25 'sudo tail -f /var/log/traefik/access.log | jq'

# Top real client IPs in the rotated set
ssh bni@192.168.2.25 "sudo cat /var/log/traefik/access.log | jq -r '.\"request_Cf-Connecting-Ip\"' | sort | uniq -c | sort -rn | head -20"

# Who got 429'd, with their real IP, path, and User-Agent
ssh bni@192.168.2.25 "sudo cat /var/log/traefik/access.log | jq -r 'select(.DownstreamStatus==429) | [.StartUTC, .\"request_Cf-Connecting-Ip\", .RequestPath, .\"request_User-Agent\"] | @tsv'"
```

Rotation: [`infra/traefik/access-log-logrotate.conf`](../../infra/traefik/access-log-logrotate.conf) — daily, 14-day retention, compresses with delay, sends SIGUSR1 to the Traefik container after rotation so it reopens the file. Install on bni-server with:
```bash
sudo cp infra/traefik/access-log-logrotate.conf /etc/logrotate.d/traefik
```

## Registry cleanup

Weekly GitLab pipeline schedule id 1, fires Sun 03:00 Asia/Kolkata with `MAINTENANCE_JOB=registry-cleanup` + `MAINTENANCE_PAT` (PAT id 15, expires 2026-07-23). Main-branch build/deploy/rollback jobs are guarded with `$CI_PIPELINE_SOURCE != "schedule"`.
