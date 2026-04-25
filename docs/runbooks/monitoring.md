# Monitoring Stack Runbook

> Prometheus + Grafana + Alertmanager on GitLab VM; Telegram alerts. Installed 2026-04-24.

## Stack

Co-located on GitLab VM 192.168.2.30; migration to dedicated VM planned by 2026-05-24.

- Prometheus v2.55.0 (127.0.0.1:9090 only) — scrapes every 15s
- Grafana 11.3.0 (100.124.27.93:3000 via Tailscale) — admin / `Csa7TUMvV5BnPVj8c+pUpEFfPCulmB0f`
- Alertmanager v0.27.0 (127.0.0.1:9093 only) → Telegram

## Scrape targets

6 targets, all UP:
- node_exporter on both VMs
- cAdvisor on both VMs
- postgres_exporter on bni-server

GitLab VM's cAdvisor uses port 18080 (GitLab Puma holds 8080). node_exporter on GitLab VM uses bridge+published port (NOT host network) because DOCKER-USER iptables REJECT blocks host-mode containers from the bridge network.

## Alertmanager routing

- Bot `@Sasha_ops_bot` → group "Ops Alerts" (chat_id -5236225170, committed in alertmanager.yml)
- Bot token at `/opt/monitoring/secrets/telegram_bot_token` (chown 65534:65534, chmod 600) — Alertmanager container uid `nobody`, MUST be readable by that uid
- Mount target inside container: `/run/secrets/telegram_bot_token` (NOT `/etc/alertmanager/...` because that's `:ro` mounted and you can't overlay a file inside a read-only mount)

## Paths on GitLab VM

- Stack compose + configs: `/home/gitlab/monitoring/` (hand-edited copy of repo `infra/monitoring/`)
- Persistent data: `/opt/monitoring/data/{prometheus,grafana,alertmanager}` (NOT in repo)
- Secrets: `/opt/monitoring/secrets/` (NOT in repo)
- Exporter composes: `/home/gitlab/exporters/compose.yml` (GitLab VM) + `/home/bni/exporters/compose.yml` (bni-server)

## Repo-side canonical copies

Use these for re-sync or fresh install:
- `infra/monitoring/docker-compose.monitoring.yml`
- `infra/monitoring/prometheus/{prometheus.yml,rules/alerts.yml}`
- `infra/monitoring/alertmanager/alertmanager.yml`
- `infra/monitoring/grafana/provisioning/`
- `infra/monitoring/exporters/{gitlab-vm,bni-server}-compose.yml`
- `infra/monitoring/README.md` — full install + migration runbook

## Alert rules (5)

The `docker` group was removed 2026-04-24 — cAdvisor v0.52 + Docker 29 doesn't populate the `name` label reliably.

- DiskUsageHigh (>85% warn, 10m)
- DiskUsageCritical (>90% critical, 5m)
- HostMemoryHigh (>90% warn, 10m)
- PostgresTooManyConnections (>80% of max_connections, 5m)
- PrometheusTargetDown (up==0, 5m)

## Registry cleanup

Weekly GitLab pipeline schedule id 1, fires Sun 03:00 Asia/Kolkata with `MAINTENANCE_JOB=registry-cleanup` + `MAINTENANCE_PAT` (PAT id 15, expires 2026-07-23). Main-branch build/deploy/rollback jobs are guarded with `$CI_PIPELINE_SOURCE != "schedule"`.
