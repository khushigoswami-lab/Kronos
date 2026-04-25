# Plan: Harden ppt-service Deploy Rollout + Disk Guardrails + VM Monitoring

> **Status:** ✅ **COMPLETED 2026-04-24.** Shipped via MR !41, !42, !43 on commit `9d64ee9`. See [../decisions/2026-04-24-infra-landed.md](../decisions/2026-04-24-infra-landed.md) for the landing snapshot. Kept in active plans/ folder for reference since it's the planning doc for infra currently in prod; move to archive once the 2026-04-24 decision doc has enough adoption.

## Context

Two items in auto-memory are flagged as deferred, but their actual state differs from what's recorded:

1. **ppt-service deploy rollout bug** — real. Observed 3× on 2026-04-17/18. Each time, GitLab CI reports success but `bni-tlr-ppt-service` stays on the old sha, producing mismatched data → empty slides. Actual root cause turned out to be broader than "registry auth expired" (see below). Fix is a small script hardening pass.

2. **Disk-full guardrails** — **mostly already done**, memory was stale:
   - Weekly `docker image prune` cron → **DONE** via `scripts/deploy/docker-cleanup.sh` + `docker-cleanup.timer` (Sun 03:00, 168h image retention, 2GB BuildKit cap).
   - Hourly disk alert at ≥80%/≥90%/≥95% with Slack + MOTD → **DONE** via `scripts/deploy/disk-alert.sh` + `disk-alert.timer`.
   - Pre-deploy 80% disk gate with `FORCE_DEPLOY=1` bypass → **DONE** at `scripts/deploy-zero-downtime.sh:26-53`.
   - CI image retention → **documented** in `docs/DEPLOYMENT.md` but not verified active in GitLab UI.
   - Grow `/dev/sda2` beyond 48GB → **NOT DONE** (and needed — math shows 48GB is borderline).

The outcome: (a) eliminate the recurring production bug, (b) add active disk-prevention layers (not just alerts), (c) add real VM monitoring (currently none), (d) grow disk to a comfortable size.

---

## Part 1: ppt-service Deploy Rollout Bug

### Root cause

Three interacting issues, in order of severity:

1. **Silent pull failure** — `scripts/deploy-zero-downtime.sh:108-113` calls `docker compose pull app ppt-service bni-worker` with no validation. `docker compose pull` exits 0 even when one image's pull fails or is auth-denied, so `set -euo pipefail` doesn't catch it. The script proceeds with whatever image happens to be cached locally.

2. **`--no-recreate` + `--scale=2` masks the problem** — `scripts/deploy-zero-downtime.sh:158` uses `docker compose up -d --no-deps --scale ppt-service=2 --no-recreate ppt-service`. With `--no-recreate`, compose reuses the existing image/container definition. If the pull silently used the old cached image, the "new" container is byte-identical to the old one. Both report healthy → old container is stopped → swap completes → deploy reports success. App and worker have the same flaw; ppt-service shows the symptom more because its data contract changes more frequently.

3. **ppt-service healthcheck `start_period=10s`** in base compose is not overridden in prod (app gets 40s override, ppt-service does not). Not a root cause on its own, but means a misbehaving new container has very little time to fail its first check before being promoted to "healthy".

### Fix strategy

**Change A — Validate pulls per-service.** Replace the single bulk pull with a loop that pulls each service individually and asserts the resulting local image matches `${CI_REGISTRY_IMAGE}/<service>:${IMAGE_TAG}`. Abort with a clear error if any pull lands an image whose tag doesn't match `IMAGE_TAG`.

**Change B — Post-swap image assertion.** After each service's scale-and-swap, verify the remaining running container's image tag matches `IMAGE_TAG`. If the assertion fails, trigger the existing rollback flow. This is the authoritative "did the deploy actually happen" signal and catches the class of bug for all three services.

**Change C — ppt-service healthcheck parity.** Add a ppt-service healthcheck override to `docker-compose.prod.yml` matching app's prod values: `interval=30s, timeout=10s, retries=3, start_period=40s`.

### Critical files

- `scripts/deploy-zero-downtime.sh` — add per-service pull loop + post-swap assertions
- `scripts/rollback.sh` — apply same per-service pull validation (has identical bug)
- `docker-compose.prod.yml` — add ppt-service healthcheck override

### Non-goals

- Do NOT rip out the scale-and-swap pattern for `--force-recreate`. The zero-downtime property of the existing pattern is working correctly; the bug is purely about image freshness.
- Do NOT refactor the script into Python/Go. Keep it bash-scoped.

---

## Part 2: Disk Guardrails — Active Prevention + Real Monitoring

### Why this part exists

The existing setup is alert-heavy but prevention-thin. Weekly prune + hourly alerts only catch disk pressure *after* it accumulates. The 2026-04-17 incident is evidence: 4 same-day deploys blew the disk before the weekly prune could fire, and the alert would have notified while the outage was already underway. **Alerts are not prevention.**

### Layer 1 — Post-deploy image rotation (keep last 3 tagged images per service, locally)

The real disk killer is image-tag accumulation across rapid deploys. Weekly prune with 168h retention misses this: 4 deploys in 24h each leave a fresh-enough image that the prune won't touch. Time-based retention is the wrong axis — use **count-based** retention.

**Change to `scripts/deploy-zero-downtime.sh`**: after step 14's `docker image prune -f`, add a per-service count-based rotation that keeps the 3 most recent non-`:latest` tags per service and removes older ones.

Trade-off: rollback targets older than 3 deploys will need a re-pull from the registry. Acceptable — the rollback script already pulls.

### Layer 2 — Registry-side retention enforced in code, not just UI

The "keep 10 tags, 30-day age" policy lives in GitLab UI config today. UI config drifts silently. The self-hosted registry at 192.168.2.30:5050 runs on a separate VM with its own disk ceiling.

**Add a scheduled CI job** `registry-cleanup` in `.gitlab-ci.yml` that enforces retention via the GitLab API:
- Iterates all registry repositories in the project
- Calls the `DELETE /projects/:id/registry/repositories/:repo_id/tags` endpoint with `keep_n=10, older_than=14d, name_regex_keep=latest`
- Runs on schedule only (`$CI_PIPELINE_SOURCE == "schedule" && $MAINTENANCE_JOB == "registry-cleanup"`)
- Requires `$MAINTENANCE_PAT` variable (PAT with `api` scope) in GitLab CI/CD settings
- Scheduled weekly via GitLab UI → CI/CD → Schedules

Auditable (pipeline logs), versioned, survives UI-setting drift.

### Layer 3 — Per-build image size regression check

The worker image is 3.58GB (5× app's size). Accidental dependency bloat compounds the disk problem.

**New script `scripts/ci/check-image-size.sh`** runs in the build job after each image is pushed. Fails the build if any image exceeds its budget:
- app: 1200 MB
- ppt-service: 1200 MB
- bni-worker: 4000 MB

Budgets start generous; tighten over time.

### Layer 4 — VM monitoring: Prometheus + Grafana

**Decision:** Prometheus + Grafana + Alertmanager + exporters. Self-hosted, free forever, per-project. Logs (Loki) and traces (Tempo) can be added later for specific projects without touching this setup.

**Initial placement:** co-located on existing GitLab VM (192.168.2.30) as Docker containers.
**Migration target:** dedicated monitoring VM by 2026-05-24.

**Stack components (all as containers):**
- Prometheus — time-series DB, scrapes exporters every 15s. Retention 30d → 1y post-migration.
- Grafana — web dashboard on :3000. Sole entry point for humans. Tailscale-only access.
- Alertmanager — routes alerts to existing Slack webhook.
- node_exporter — host metrics per monitored VM.
- cAdvisor — per-container Docker metrics per monitored VM.
- postgres_exporter — Postgres metrics on VMs running Postgres.

**Initial scrape targets:**
- bni-server (192.168.2.25 / Tailscale IP)
- gitlab (192.168.2.30 / Tailscale IP) — hosts the stack during co-location
- monitoring VM (once migrated) — self-scrape

#### Portability-first install (so migration is painless)

1. Everything in a single `docker-compose.monitoring.yml` with persistent data in `/opt/monitoring/data/{prometheus,grafana,alertmanager}`. Migration = rsync data + compose up.
2. Scrape config uses Tailscale IPs (100.x.x.x) or MagicDNS, not `192.168.*`.
3. CPU/memory limits on monitoring containers while co-located with GitLab.
4. Prometheus `retention.time=30d, retention.size=20GB` initially; bump to 365d/50GB post-migration.
5. All configs in version control (`infra/monitoring/` folder in this repo initially, promote to `infra-monitoring` repo later).

#### Alerting baseline (ship on day 1)

Route everything to existing Slack webhook:
- `DiskUsageHigh` — any root partition ≥80% for 10m (warn), ≥90% for 5m (critical)
- `DockerContainerDown` — any `bni-tlr-*` container not running ≥2m
- `PostgresTooManyConnections` — `pg_stat_activity` count > 80 for ≥5m
- `HostMemoryHigh` — used+cached >90% for 10m
- `PrometheusTargetDown` — any scrape target unreachable ≥5m

After verification, retire `scripts/deploy/disk-alert.sh` + its timer.

#### Migration to dedicated VM (target 2026-05-24)

1. Provision new VM. 2 vCPU, 4GB RAM, 50GB disk. Install Docker + Tailscale.
2. Checkout monitoring configs on new VM.
3. Stop stack on GitLab VM.
4. `rsync -av /opt/monitoring/data/ bni@<new-vm-tailscale>:/opt/monitoring/data/`.
5. `docker compose up -d` on new VM.
6. Update bookmarks; extend Prometheus retention to 365d.
7. Remove stack from GitLab VM.

### Layer 5 — Grow `/dev/sda2` from 48GB to 72GB

**Decision:** grow the BNI TLR VM root disk from 48GB → 72GB.

- Steady-state under Layer 1: ~35GB used. On 48GB that's ~73% — borderline, bumps the 80% deploy gate. On 72GB that's ~49% — comfortable.
- Root cause of tightness is the 3.58GB worker image. Slimming the worker is a separate follow-up.
- Postgres DB will grow independently; 48GB leaves no room for it.
- Existing 80% gate + Layer 1 rotation + weekly prune stay in place as belt-and-suspenders.

**Procedure (online, zero downtime for ext4):**

```bash
# Step 1 — Hypervisor: expand virtual disk 48GB → 72GB
# (Proxmox: qm resize, ESXi: vmkfstools, KVM/virsh: virsh blockresize)

# Step 2 — Inside the VM:
ssh bni@192.168.2.25
sudo growpart /dev/sda 2
sudo resize2fs /dev/sda2
df -h /
```

Document in `docs/DEPLOYMENT.md` as a known-good runbook for future VMs.

---

## Non-goals (whole plan)

- Do NOT use SaaS monitoring (Datadog / New Relic / Netdata Cloud paid). Hard cost constraint: free forever, self-hostable.
- Do NOT install the full LGTM stack today. Start with Prom+Grafana; add Loki/Tempo per-project when a concrete need appears.
- Grow `/dev/sda2` to 72GB exactly (not 96GB, not "stay at 48GB").
- Do NOT remove the pre-deploy 80% disk gate; it's prevention, complementary to monitoring.
- Do NOT leave monitoring permanently co-located with GitLab. 30-day migration window is part of the plan.

---

## Suggested MR split

- **MR 1** — Part 1 only (deploy script hardening). 3 files, ~60 lines total. Isolated, low-risk, high-value.
- **MR 2** — Part 2 Layers 1–3 (image rotation, registry cleanup CI job, size budget check). Script + CI changes.
- **MR 3** — Part 2 Layer 4 (monitoring stack as a new `infra/monitoring/` folder). Config files only; no prod code affected.
- **MR 4** — Part 2 Layer 5 + docs (DEPLOYMENT.md runbook updates).

Ops-side actions tracked separately (not in MRs):
- Grow `/dev/sda2` on BNI VM (hypervisor + VM-side resize)
- Install monitoring stack on GitLab VM
- Install exporters on each monitored VM
- Create `MAINTENANCE_PAT` in GitLab CI/CD variables
- Schedule `registry-cleanup` pipeline weekly in GitLab UI
- Verify GitLab registry cleanup policy is active (UI)

---

## Verification (end-to-end)

### ppt-service fix (Part 1)

1. **Happy-path deploy on prod:** after merge, run deploy script. All three `assert_service_image` lines should log success.
2. **Post-deploy sanity:** `docker compose ps --format '{{.Service}} {{.Image}}'` — all three services should show the new sha.
3. **Live smoke test:** generate a PPT; confirm slides that exercise recent template changes render correctly.
4. **Failure-mode check:** manually tag an old image as the current `IMAGE_TAG` on a scratch VM; deploy script should abort before swap with a clear pull-validation error.

### Disk guardrails + monitoring (Part 2)

1. **Image rotation (Layer 1):** after a deploy, `docker images | grep "${CI_REGISTRY_IMAGE}"` shows exactly 3 tagged images per service plus `:latest`.
2. **Registry retention (Layer 2):** trigger scheduled `registry-cleanup` pipeline manually; registry shows ≤10 non-`latest` tags per repo.
3. **Image size budget (Layer 3):** push a branch that intentionally inflates an image past budget; `check-image-size.sh` fails with clear message.
4. **Monitoring smoke test:** browse to `http://<gitlab-tailscale-ip>:3000` (Grafana). Explore → `up` returns 1 for all targets. Import dashboards: Node Exporter Full (1860), Docker and system monitoring (893), PostgreSQL Database (9628).
5. **Alert end-to-end:** temporarily lower `DiskUsageHigh` threshold; verify Slack notification arrives within 1 minute.
6. **Migration dry-run (before 2026-05-24):** rsync `/opt/monitoring/data/` to a scratch VM; verify Grafana shows historical data through the cutover.
7. **Layer 5 disk grow:** `df -h /` reports ~72GB total and <50% used after resize; one deploy round passes without hitting the 80% gate.
