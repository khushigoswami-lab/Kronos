# Monitoring stack (Prometheus + Grafana + Alertmanager)

Central observability for the BNI TLR Tracker fleet. Installs on the existing
GitLab VM (`192.168.2.30`) as a temporary home; migrate to a dedicated
monitoring VM within ~30 days (see "Migration" below).

Stack:
- **Prometheus** `v2.55.0` — scrape, TSDB, alert evaluation
- **Grafana** `11.3.0` — dashboards
- **Alertmanager** `v0.27.0` — routes alerts to Telegram

Exporters (`node_exporter`, `cAdvisor`, `postgres_exporter`) are installed
**per-target-VM**, not in this stack. See "Target-VM exporters" below.

Configs live here in the repo at `infra/monitoring/`. Time-series data lives
on the host at `/opt/monitoring/data/` and is NOT in the repo.

---

## 1. Prerequisites

- Ubuntu/Debian VM with Docker Engine + Docker Compose v2.
- Tailscale installed, running, and the VM is reachable at a MagicDNS name or
  `100.x.x.x` IP from the other fleet nodes.
- Outbound network access to `api.telegram.org` (for Alertmanager) and to
  Docker Hub (for image pulls).
- A Telegram bot (create via [@BotFather](https://t.me/BotFather) → `/newbot`)
  and a destination chat (direct with the bot, or a group with the bot added).
  You need the bot token and the chat_id — see §2.2.
- Free disk: at least 25 GB on whichever filesystem holds `/opt/monitoring`
  (Prometheus TSDB budgeted at 20 GB, plus headroom).

---

## 2. First install

Run these on the target VM (e.g. `gitlab` = `192.168.2.30`).

### 2.1. Clone the repo and enter the dir

```sh
git clone <repo-url> bni-tlr-tracker
cd bni-tlr-tracker/infra/monitoring
```

### 2.2. Configure secrets

```sh
cp .env.monitoring.example .env.monitoring
# edit .env.monitoring and set GF_SECURITY_ADMIN_PASSWORD
```

Write the Telegram bot token to a file (NOT an env var — keeps it out of
`docker inspect` output):

```sh
sudo mkdir -p /opt/monitoring/secrets
# Paste the bot token from @BotFather (format: 123456:ABC-...)
sudo sh -c 'printf "%s" "<paste-bot-token>" > /opt/monitoring/secrets/telegram_bot_token'
sudo chmod 600 /opt/monitoring/secrets/telegram_bot_token
# IMPORTANT: the file must be readable by alertmanager's in-container uid
# (nobody = 65534). chown root:root 600 will NOT work — the container can't
# read it and retries silently until manual intervention. See logs:
#   docker logs monitoring-alertmanager | grep "could not read"
sudo chown 65534:65534 /opt/monitoring/secrets/telegram_bot_token
```

The committed `alertmanager/alertmanager.yml` points at Sasha's "Ops Alerts"
Telegram group (chat_id `-5236225170`). If you are setting up a different
destination, edit the `chat_id:` line there before bringing up the stack
(group ids are negative, direct ids are positive). Chat_id is not a secret
on its own — sending requires the bot token — so it stays committed.

### 2.3. Create data directories

```sh
sudo mkdir -p /opt/monitoring/data/{prometheus,grafana,alertmanager}
# Grafana runs as uid:gid 472:472 inside the container.
sudo chown -R 472:472 /opt/monitoring/data/grafana
# Prometheus runs as uid 65534 (nobody) by default.
sudo chown -R 65534:65534 /opt/monitoring/data/prometheus
# Alertmanager runs as uid 65534 too.
sudo chown -R 65534:65534 /opt/monitoring/data/alertmanager
```

### 2.4. Fix the scrape targets

Edit `prometheus/prometheus.yml` and replace every `*.tailnet` placeholder
with the actual Tailscale MagicDNS name or `100.x.x.x` IP of each target VM.
Example: `bni-server.tailnet:9100` → `bni-server.tail1234.ts.net:9100`.

Do the same in `prometheus/rules/alerts.yml` — the `DockerContainerDown`
rules pin `instance="bni-server.tailnet:8080"` so they scope per-host; that
value must match the cAdvisor scrape target in `prometheus.yml`.

See "Tailscale hostnames" at the bottom of this README for how to look them
up.

### 2.5. Set GRAFANA_BIND_ADDR

Set `GRAFANA_BIND_ADDR` in `.env.monitoring` to the host's Tailscale IP
(e.g. `100.64.1.23`) if you want Tailscale peers to reach Grafana directly.
The default (`127.0.0.1`) means only the monitoring VM itself can reach
Grafana — useful if you'd rather access it via `ssh -L 3000:127.0.0.1:3000`.

### 2.6. Smoke-test DNS + Tailscale reachability

Container-network to Tailscale-peer reachability depends on host DNS
passing through Docker's resolver. Confirm before bringing up the stack so
a misconfigured host fails loud here instead of as silent scrape failures
later:

```sh
# From the monitoring VM, confirm DNS + Tailscale reachability of a target:
docker run --rm alpine:latest sh -c 'apk add --quiet bind-tools && nslookup bni-server.<your-tailnet>.ts.net'
# Expect: Address: 100.x.x.x  (Tailscale peer IP)
# If DNS fails, verify tailscaled on this host has MagicDNS enabled:
#   tailscale status | head
```

### 2.7. Bring up the stack

```sh
docker compose -f docker-compose.monitoring.yml --env-file .env.monitoring up -d
docker compose -f docker-compose.monitoring.yml ps
```

Grafana will be reachable at `http://$GRAFANA_BIND_ADDR:3000` — i.e. at
`127.0.0.1:3000` on the monitoring VM by default, or at
`http://<tailscale-ip>:3000` if you set `GRAFANA_BIND_ADDR` to the host's
Tailscale IP in §2.5. Log in as `admin` with the password from
`.env.monitoring`.

Prometheus and Alertmanager are bound to `127.0.0.1` only. Reach them via
`ssh -L` or via Grafana's Explore tab.

---

## 3. Target-VM exporters

Canonical compose files for each VM's exporters live in this repo under
`infra/monitoring/exporters/`:

- `gitlab-vm-compose.yml` — node_exporter + cAdvisor **on port 18080** (8080
  is taken by GitLab Puma). Both in bridge/published-port mode to work
  around GitLab VM's `DOCKER-USER` iptables REJECT rule (see comments in
  the file).
- `bni-server-compose.yml` — node_exporter + cAdvisor:8080 +
  postgres_exporter. node_exporter in host network mode for richer network
  metrics. postgres_exporter uses the existing app's Postgres credentials
  via a non-committed `.env` file; see the top of the compose for how to
  populate it from the running container.

Deploy on each target VM:

```sh
# On the target VM:
mkdir -p ~/exporters
# Copy the matching compose from this repo (e.g. via scp or git):
scp infra/monitoring/exporters/<vm>-compose.yml <vm>:~/exporters/compose.yml
ssh <vm> "cd ~/exporters && docker compose up -d"
```

**Known caveat — cAdvisor v0.52 + Docker 29**: the `container_last_seen`
metric does not populate the `name` label for Docker containers out of the
box in this combination. Any alert rule that matches on
`container_last_seen{name=~"..."}` will fire false positives (zero series
matching regex → `absent()==1`). This is why the `docker` alert group in
`prometheus/rules/alerts.yml` was removed during the 2026-04-24 install.
Per-container down-detection needs a different signal (blackbox probes,
per-container `/metrics` endpoints, or downgraded cAdvisor). Until then,
container outages are caught by Traefik 5xx + the deploy script's
`assert_service_image` helper.

### Firewall

Ports 9100 / 8080 / 9187 need to be reachable by the monitoring VM's
Prometheus container. If both VMs are on the same LAN (as in our current
setup), no special firewall changes are needed. On multi-site setups where
the monitoring VM reaches targets over Tailscale, allow the monitoring
VM's Tailscale IP to the exporter ports via `tailscale acl` or the target
VM's firewall. Never expose these ports publicly.

---

## 4. Verifying

1. **Prometheus health**: `curl -fs http://127.0.0.1:9090/-/healthy` on the
   monitoring VM.
2. **Targets green**: open Grafana → Explore → Prometheus →
   `up{job=~"node|cadvisor|postgres"}`. Every target should report `1`.
3. **Import dashboards** (Grafana → Dashboards → New → Import → by ID):
   - **1860** — Node Exporter Full
   - **893** — Docker and system monitoring (cAdvisor)
   - **9628** — PostgreSQL Database
4. **Test alerting**: temporarily lower `DiskUsageHigh` threshold to e.g.
   `0.01` in `prometheus/rules/alerts.yml`, then:
   ```sh
   docker compose -f docker-compose.monitoring.yml exec prometheus \
     wget -qO- --post-data='' http://localhost:9090/-/reload
   ```
   Watch for a Telegram message in your alert chat. Revert the threshold and reload again.

> **Operator note on legacy `disk-alert.sh` overlap:** Until
> `disk-alert.timer` on bni-server is retired (see `docs/DEPLOYMENT.md`
> monitoring section), disk alerts may fire twice per event — once from the
> legacy script, once from Prometheus. This is expected. When you're
> confident Prometheus alerting is reliable, disable the legacy timer with
> `ssh bni@192.168.2.25 sudo systemctl disable --now disk-alert.timer`.
> Keep the legacy script on disk for a week as rollback insurance, then
> delete.

---

## 5. Migration to a dedicated monitoring VM

When a dedicated VM is provisioned (target: within 30 days of first
install), move the stack off the GitLab VM without losing history:

1. **Prep the new VM** — install Docker + Tailscale; clone the repo; create
   `/opt/monitoring/data/` directories and secrets file per §2.2–§2.3.
2. **Stop the stack on the old host** (GitLab VM):
   ```sh
   docker compose -f docker-compose.monitoring.yml down
   ```
3. **Rsync the TSDB and Grafana DB** to the new host:
   ```sh
   sudo rsync -aHAX --numeric-ids \
     /opt/monitoring/data/ new-host:/opt/monitoring/data/
   ```
4. **Copy/re-create secrets** — DO NOT rsync `/opt/monitoring/secrets/` in
   the clear; re-write `telegram_bot_token` on the new host per §2.2.
5. **Update scrape targets** — if the monitoring VM's own job name changes
   or if DNS changes, edit `prometheus/prometheus.yml` on the new host.
6. **Start the stack on the new host**:
   ```sh
   docker compose -f docker-compose.monitoring.yml --env-file .env.monitoring up -d
   ```
7. **Verify** per §4. Confirm 3+ days of historical data are visible in
   Grafana (proves the rsync worked).
8. **Tear down on the old host** — once the new stack has been running
   clean for 24 h, delete `/opt/monitoring/data/` on the GitLab VM.

---

## 6. Where to find things

- Compose file: `infra/monitoring/docker-compose.monitoring.yml`
- Prometheus scrape config: `infra/monitoring/prometheus/prometheus.yml`
- Alert rules: `infra/monitoring/prometheus/rules/alerts.yml`
- Alertmanager routing: `infra/monitoring/alertmanager/alertmanager.yml`
- Grafana provisioning: `infra/monitoring/grafana/provisioning/`
- **Data** (host, NOT repo): `/opt/monitoring/data/{prometheus,grafana,alertmanager}`
- **Secrets** (host, NOT repo): `/opt/monitoring/secrets/telegram_bot_token`, `.env.monitoring`

### Useful commands

```sh
# Tail logs
docker compose -f docker-compose.monitoring.yml logs -f prometheus
docker compose -f docker-compose.monitoring.yml logs -f grafana
docker compose -f docker-compose.monitoring.yml logs -f alertmanager

# Hot-reload Prometheus after editing prometheus.yml or alerts.yml
curl -X POST http://127.0.0.1:9090/-/reload

# Hot-reload Alertmanager after editing alertmanager.yml
curl -X POST http://127.0.0.1:9093/-/reload

# Check current active alerts
curl -s http://127.0.0.1:9093/api/v2/alerts | jq

# Validate configs locally before reloading in prod
docker run --rm -v "$PWD/prometheus":/etc/prometheus prom/prometheus:v2.55.0 \
  promtool check config /etc/prometheus/prometheus.yml
docker run --rm -v "$PWD/prometheus":/etc/prometheus prom/prometheus:v2.55.0 \
  promtool check rules /etc/prometheus/rules/alerts.yml
docker run --rm -v "$PWD/alertmanager":/etc/alertmanager prom/alertmanager:v0.27.0 \
  amtool check-config /etc/alertmanager/alertmanager.yml
```

### Common troubleshooting

- **Grafana can't reach Prometheus** — both must be on the `monitoring`
  network. `docker network inspect monitoring` should list both containers.
- **No data in Grafana** — check Prometheus Targets page
  (`http://127.0.0.1:9090/targets`) for scrape errors; fix hostnames / open
  firewall ports on target VMs.
- **No Telegram alerts** — `docker compose logs alertmanager` first; then
  check the bot token file is readable inside the container:
  `docker compose exec alertmanager cat /etc/alertmanager/telegram_bot_token`.
  Also confirm you replaced `chat_id: 0` in `alertmanager.yml` with the real
  chat_id, and that the bot is still a member of the destination chat
  (if someone removed it from the group, sends return `403: Forbidden`).
- **Permission denied on /prometheus or /var/lib/grafana** — re-apply
  ownership from §2.3.

---

## 7. Tailscale hostnames

The scrape targets in `prometheus/prometheus.yml` ship with obviously-fake
`*.tailnet` placeholders to make it impossible to accidentally run against
them. Before starting the stack, replace each one with either:

- The Tailscale **MagicDNS** name, e.g. `bni-server.tail1234.ts.net`, or
- The Tailscale **100.x.x.x** IP.

Look them up with:

```sh
tailscale status
# or, from the Tailscale admin console:
# https://login.tailscale.com/admin/machines
```

Prefer MagicDNS names — they survive IP reassignment.

After editing, hot-reload Prometheus:

```sh
curl -X POST http://127.0.0.1:9090/-/reload
```

---

## 8. What is intentionally NOT here

- **Loki / Tempo** — logs and traces. Not needed yet per the
  `2026-04-24-ppt-deploy-and-disk-guardrails` plan ("Start with Prom+Grafana;
  add Loki/Tempo per-project when a concrete need appears").
- **Systemd unit** — Docker's `restart: unless-stopped` policy already
  auto-starts the stack on VM boot. Add a systemd unit only if you move to
  rootless Docker or need ordering guarantees vs. other services.
- **Bundled dashboards** — import by ID (1860 / 893 / 9628) so we don't
  have to track upstream revisions.
- **Retired**: `scripts/deploy/disk-alert.sh` + systemd timer will be
  retired AFTER these Prometheus alerts are verified working in production
  (separate ops step).
