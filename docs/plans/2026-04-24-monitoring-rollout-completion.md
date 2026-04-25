# Monitoring Rollout — Finishing Pending Ops (Steps 9-11)

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to work through this task-by-task.
> **Prerequisite:** Read [AGENT_EXECUTION_GUIDE.md](../AGENT_EXECUTION_GUIDE.md) first for the commit/MR/deploy/memory conventions. **However, this plan is operator-heavy** — see "Agent vs operator" below.

**Goal:** Close out the three pending items from [docs/ops/2026-04-24-deploy-and-disk-hardening-handoff.md](../ops/2026-04-24-deploy-and-disk-hardening-handoff.md): smoke-test Prometheus/Alertmanager alerting end-to-end (step 9), retire the legacy `disk-alert.sh` timer on the App VM (step 10), and migrate the monitoring stack from the GitLab VM to a dedicated VM (step 11, target 2026-05-24).

**Architecture:** Two phases. **Phase A (Tasks 1-3)** is a same-day sequence: exercise the Prometheus → Alertmanager → Telegram path end-to-end, then retire the legacy hourly disk-alert on bni-server once Prometheus alerting is trusted. **Phase B (Tasks 4-9)** is the monitoring VM migration: provision a new VM (now scheduled to run NOW on TDSSERVER's E: drive — see [`d:\Projects\Hyper-V\monitoring-vm-setup-guide.md`](../../../Hyper-V/monitoring-vm-setup-guide.md) for the full Hyper-V build steps), rsync persistent data, cut over Prometheus scrape config + Grafana bookmark, decommission the old stack. Run rsync (Task 5) outside BNI meeting hours (Wednesday 6-9 AM IST) — that's the only time-sensitive window.

**Tech Stack:** Prometheus + Alertmanager (configs in `infra/monitoring/`), systemd (timers on bni-server), Docker Compose (monitoring stack), Tailscale (inter-VM networking), rsync (data migration).

## Agent vs operator split

Unlike plans #1 and #2, this one cannot run end-to-end from a worktree — most tasks need SSH + hypervisor + Tailscale access the agent doesn't have. Role assignment per task:

| Task | Agent can do | Operator (Sasha) must do |
|------|--------------|--------------------------|
| 1. Smoke-test alerting | Write the commands, interpret output | SSH to GitLab VM, edit alert rules, paste back results |
| 2. Retire disk-alert.sh | Write the commands | SSH to bni-server, run them |
| 3. Commit ops status update | Edit `.md` files, create MR | Approve/merge |
| 4. Provision new VM | Write install scripts + cloud-init snippet | Create VM, assign Tailscale, run install |
| 5. Stop + rsync data | Write exact rsync command, verify size | Run rsync, confirm progress |
| 6. Start stack on new VM | Write `docker compose up` line, verify targets UP | Run command, share `up == 1` output |
| 7. Update scrape config + retention | Edit `infra/monitoring/prometheus/prometheus.yml` + commit | Approve/merge |
| 8. Decommission old stack | Write decommission commands | SSH to GitLab VM, run them |
| 9. Docs + memory updates | Edit `.md` files, commit | Approve/merge |

**Executing subagent (per [AGENT_EXECUTION_GUIDE §2a](../AGENT_EXECUTION_GUIDE.md#2a-required-execution-skills-the-full-stack)):** use subagent-driven-dev + verification-before-completion. TDD skill doesn't apply — no testable logic. **Frontend skills don't apply** — no UI work.

**Scope boundaries:**
- ✅ Complete steps 9, 10, 11 from the ops handoff.
- ✅ Keep all Phase A + Phase B verification outputs so future audits can confirm the rollout closed cleanly.
- ❌ Do NOT redesign the monitoring stack, alert rules, or exporter layout — those are already in prod and working.
- ❌ Do NOT add Loki / centralized logging / new dashboards in this plan — flagged as separate follow-ups in the ops handoff.
- ❌ Do NOT slim the bni-worker image (a separate deferred follow-up).

## Rollback stance

- **Phase A is fully reversible**: any alert-threshold change is undone in the same task; disk-alert.sh removal has its systemd unit files retained locally on bni-server for ~1 week as rollback insurance.
- **Phase B is rsync-cutover**: the old stack on the GitLab VM is left RUNNING until the new stack is verified UP. If the new stack has issues, revert Grafana bookmark + scrape config; old stack keeps collecting. Only after 48h of clean new-stack operation do we decommission the old one.

---

### Task 0: Pre-flight

**Files:** None — verification only.

**Step 1: Confirm current state hasn't drifted since 2026-04-24**

```bash
# On GitLab VM (ssh gitlab)
docker compose -f /home/gitlab/monitoring/docker-compose.monitoring.yml ps
# Expect: prometheus, grafana, alertmanager all Up (healthy)

curl -s http://localhost:9090/api/v1/targets | jq '.data.activeTargets | map(select(.health=="up")) | length'
# Expect: 6
```

If any target is down or any container is not healthy, STOP. Fix that first — this plan assumes the baseline handoff steps 1-8 are still green.

**Step 2: Confirm operator access**

Operator (Sasha) confirms they currently have:
- [ ] SSH to `bni@192.168.2.25` (App VM)
- [ ] SSH to the GitLab VM (192.168.2.30) with sudo
- [ ] Hypervisor access to create a new VM for Phase B
- [ ] Grafana admin login (password from memory: per monitoring runbook)
- [ ] Tailscale admin ability (to approve the new VM into the tailnet)

If any of these are missing, STOP and resolve access before Phase B. Phase A only needs the first two.

---

## Phase A — smoke-test alerting + retire legacy disk-alert (same day)

### Task 1: Smoke-test alerting end-to-end (handoff step 9)

**Files:**
- Modify (temporarily on GitLab VM): `/home/gitlab/monitoring/prometheus/rules/alerts.yml`

**Goal:** prove that a firing Prometheus alert actually reaches Telegram "Ops Alerts" via Alertmanager's `@Sasha_ops_bot`.

**Step 1: Operator captures the current DiskUsageHigh threshold for safe restore**

```bash
ssh gitlab
sudo grep -A2 -B1 'alert: DiskUsageHigh' /home/gitlab/monitoring/prometheus/rules/alerts.yml
# Save the output — you'll restore the original threshold after Step 4
```

**Step 2: Temporarily lower the threshold to force a fire**

Edit `/home/gitlab/monitoring/prometheus/rules/alerts.yml` on the GitLab VM — change the DiskUsageHigh expression so it evaluates true on current state. E.g., if the expression reads `> 0.85`, change to `> 0.01`. Do NOT also change `for:` duration (keep 10m so you're not waiting long for evaluation).

Actually — 10m is too long for a smoke test. Also drop `for: 10m` → `for: 30s` for this test.

**Step 3: Reload Prometheus**

```bash
curl -sX POST http://localhost:9090/-/reload
# Expect: empty body, exit 0. If it fails, `docker logs monitoring_prometheus_1` for the parse error.
```

Wait 30-60 seconds for Prometheus to evaluate + for Alertmanager to group + send.

**Step 4: Confirm Telegram receipt**

Operator: check the "Ops Alerts" Telegram group for a message from `@Sasha_ops_bot` titled something like `[FIRING:1] DiskUsageHigh` with hostname in the labels.

- ✅ If received: smoke test PASSES. Continue.
- ❌ If NOT received after 2 minutes: STOP. Check Alertmanager logs: `docker logs monitoring_alertmanager_1 --tail=50`. Common causes: bot token expired, chat_id wrong, Telegram API unreachable from container. Do NOT proceed to Task 2.

**Step 5: Restore original threshold and `for:` duration + reload**

Edit the same alert rule back to its original values (from Step 1 capture). Then:

```bash
curl -sX POST http://localhost:9090/-/reload
curl -s http://localhost:9090/api/v1/rules | jq '.data.groups[].rules[] | select(.name=="DiskUsageHigh") | .query, .duration'
# Expect: original threshold + 10m duration
```

**Step 6: Commit the restore — NO commit needed**

The rules file on the GitLab VM is a hand-edited operational copy (`/home/gitlab/monitoring/` is NOT in the repo — see `docs/runbooks/monitoring.md`). Repo-side copies in `infra/monitoring/` already have the correct original thresholds; you just touched the operational copy. Don't commit.

**Step 7: Record the smoke test in the ops handoff**

The agent edits `docs/ops/2026-04-24-deploy-and-disk-hardening-handoff.md`:

```diff
- ### 9. Smoke-test alerting end-to-end — ⏳ PENDING (Sasha to confirm)
+ ### 9. Smoke-test alerting end-to-end — ✅ DONE YYYY-MM-DD (Telegram delivery confirmed)
```

Commit that diff alone — small, scoped. Use conventional-commits `docs(ops):` prefix.

---

### Task 2: Retire `disk-alert.sh` on bni-server (handoff step 10)

**Gate:** Task 1 smoke test must have PASSED. Do not start this task until Telegram alerting has been verified reliable.

**Files:** None on the repo side (unit files are on the VM, not in git).

**Step 1: Operator disables the systemd timer**

```bash
ssh bni@192.168.2.25
sudo systemctl disable --now disk-alert.timer
sudo systemctl status disk-alert.timer
# Expect: "Active: inactive (dead)", Loaded: "disabled"
```

**Step 2: Verify the pre-deploy 80% disk gate still exists**

```bash
grep -n 'check_free_space' ~/bni-tlr/scripts/deploy-zero-downtime.sh
# Expect: a line number where check_free_space is defined + called
```

This is the PREVENTION layer that stays in place. `disk-alert.sh` was only the NOTIFICATION layer, and Prometheus now handles that.

**Step 3: Leave unit files on disk for 1 week (rollback insurance)**

Do NOT run `rm /etc/systemd/system/disk-alert.*` yet. Keep them for a week in case Prometheus alerting regresses unexpectedly and we need to re-enable the fallback.

Operator sets a calendar reminder for 2026-05-DD (1 week from Task 2 execution) to run the cleanup:

```bash
ssh bni@192.168.2.25
sudo rm /etc/systemd/system/disk-alert.{service,timer}
sudo systemctl daemon-reload
# Optional follow-up MR: rm ~/bni-tlr/scripts/deploy/disk-alert.sh from the repo
```

**Step 4: Record the retirement in the ops handoff**

The agent edits `docs/ops/2026-04-24-deploy-and-disk-hardening-handoff.md`:

```diff
- ### 10. Retire `disk-alert.sh` (ONLY after step 9 works) — ⏳ GATED on step 9
+ ### 10. Retire `disk-alert.sh` — ✅ Timer disabled YYYY-MM-DD; unit files removal scheduled YYYY-MM-DD+7
```

Commit alone with `ops(monitoring): retire legacy disk-alert.timer after Prometheus smoke test`.

---

### Task 3: Phase A handoff commit

Batch the two ops-handoff edits from Task 1 Step 7 and Task 2 Step 4 into a single MR if you prefer one PR per phase. Otherwise commit per task — either is fine, no code-level risk.

Pre-commit gate: `docs/ops/` is markdown — the only relevant check is markdown-lint if the repo has one, otherwise skip to push. See [AGENT_EXECUTION_GUIDE §3](../AGENT_EXECUTION_GUIDE.md#3-per-task-pre-commit-gate).

**MR title:** `ops(monitoring): close out alerting smoke-test + disk-alert retirement (Phase A)`

**Post-merge:** nothing to deploy — these are ops docs only.

---

## Phase B — monitoring VM migration (now: provision on TDSSERVER E: drive)

### Task 4: Provision the dedicated monitoring VM

**Reference:** [`d:\Projects\Hyper-V\monitoring-vm-setup-guide.md`](../../../Hyper-V/monitoring-vm-setup-guide.md). That guide is the canonical, step-by-step Hyper-V build (Phase 1: VM creation; Phase 2: Debian install; Phase 3: SSH hardening + static IP; Phase 4: Docker). Follow it through Phase 4, then return here for Task 5.

**Decision (2026-04-24):** Provision NOW on TDSSERVER's E: drive (2 TB SAS HDD) instead of waiting for the original 2026-05-24 target. Rationale: removes the GitLab-VM-co-location single-point-of-failure immediately, frees GitLab VM resources, avoids a future planned-maintenance window. E: drive is acceptable for monitoring's modest write load (see Appendix B in the setup guide).

**Specs locked in the guide:**
- VM name: `Monitoring-Server` (host) / `monitoring-server` (Linux hostname)
- 2 vCPU, dynamic memory 1-4 GB (startup 2 GB)
- 50 GB dynamic VHDX at `E:\Virtual\Monitoring-Server\Monitoring-Server.vhdx`
- Generation 2 UEFI, Secure Boot on with Microsoft UEFI CA template
- **Debian 12 minimal** (lighter than Ubuntu, same Docker tooling)
- Static LAN IP `192.168.2.31` (no Tailscale — see "Why no Tailscale" in the setup guide)
- On the same external switch as the existing VMs

**Step 1: Operator works through Phases 1-4 of the Hyper-V setup guide**

That covers VM creation, Debian install, SSH key + hardening + static IP, Docker install. Estimated wall-clock: 35-50 minutes (Debian minimal install is faster than Ubuntu).

**Step 2: Operator confirms hand-off to this plan**

After Phase 4 of the setup guide, operator shares:
- ✅ SSH from TDSSERVER works (`ssh sasha@192.168.2.31` connects without password)
- ✅ Docker working (`docker run --rm hello-world` exits 0)
- ✅ Static IP confirmed (`ip -4 addr show` shows `192.168.2.31/24`)

If any of those aren't green, return to the setup guide's Appendix C (Troubleshooting) — do NOT proceed.

**Step 3: Add the new VM to Windows Server Backup + double-check E: is in the source list**

Per [`d:\Projects\Hyper-V\monitoring-vm-setup-guide.md`](../../../Hyper-V/monitoring-vm-setup-guide.md) Appendix A — the existing backup script targets D: by default; ensure E: is included as a source volume so the new VHDX is captured.

**Step 4: Checkout repo on the new VM**

The new VM is on the LAN; GitLab CE is on the LAN; SSH-to-GitLab over the LAN works.

```bash
ssh sasha@192.168.2.31
# Add GitLab VM as known_host (first-time only)
ssh-keyscan 192.168.2.30 >> ~/.ssh/known_hosts
# Clone over SSH (the new VM needs SSH access to GitLab). If sasha doesn't have a deploy key set up,
# use HTTPS with a read-only deploy token instead, OR copy your existing key:
#   scp ~/.ssh/id_ed25519 sasha@192.168.2.31:~/.ssh/   # then chmod 600
git clone git@192.168.2.30:tds/kronos.git ~/kronos
cd ~/kronos/infra/monitoring
```

---

### Task 5: Rsync persistent data from old VM to new VM

**Files:** None.

**Step 1: Stop the monitoring stack on the GitLab VM**

```bash
ssh gitlab
cd /home/gitlab/monitoring
docker compose -f docker-compose.monitoring.yml down
```

Alerting + scraping is OFFLINE while this is happening. **Target window: 15-30 minutes** depending on data volume. Do NOT run during BNI meeting hours (Wednesday 6-9 AM IST).

**Step 2: Rsync the data directory from GitLab VM to new VM**

Run from the new VM (pull) over the LAN — simpler than push because SSH keys are less likely to be cross-wired:

```bash
ssh sasha@192.168.2.31
# Set up SSH access to GitLab VM if not already done
ssh-keyscan 192.168.2.30 >> ~/.ssh/known_hosts

sudo mkdir -p /opt/monitoring/data /opt/monitoring/secrets
sudo rsync -av --progress sasha@192.168.2.30:/opt/monitoring/data/ /opt/monitoring/data/
sudo rsync -av --progress sasha@192.168.2.30:/opt/monitoring/secrets/ /opt/monitoring/secrets/
# Expect progress bars for Prometheus TSDB, Grafana SQLite + dashboards, Alertmanager state.
```

If `sudo` over SSH fails, rsync as root on both sides or chown the data dirs for the rsync user temporarily.

**Step 3: Verify data sizes match**

```bash
ssh sasha@192.168.2.30 'sudo du -sh /opt/monitoring/data/*'
ssh sasha@192.168.2.31 'sudo du -sh /opt/monitoring/data/*'
# Expect: identical sizes per subfolder (prometheus, grafana, alertmanager)
```

If sizes differ by more than a few MB, rsync again to pick up deltas.

---

### Task 6: Start the stack on the new VM + verify targets UP

**Files:**
- On the new VM: `/opt/monitoring/secrets/telegram_bot_token` (should be copied from rsync; permissions chown 65534:65534, chmod 600 per [docs/runbooks/monitoring.md](../runbooks/monitoring.md))

**Step 1: Verify the secret file permissions**

```bash
ssh sasha@192.168.2.31
sudo ls -la /opt/monitoring/secrets/
# Expect: telegram_bot_token, owner uid 65534 (nobody), mode 600
# If wrong: sudo chown 65534:65534 /opt/monitoring/secrets/telegram_bot_token && sudo chmod 600 /opt/monitoring/secrets/telegram_bot_token
```

**Step 2: Start the stack**

```bash
cd ~/kronos/infra/monitoring
docker compose -f docker-compose.monitoring.yml --env-file .env.monitoring up -d
docker compose logs -f --tail=50
# Watch for clean startup: ~30-60s for Prometheus to open TSDB, Grafana to load SQLite, Alertmanager to send TestMessage.
```

**Step 3: Confirm all scrape targets are UP**

```bash
curl -s http://localhost:9090/api/v1/targets | jq '.data.activeTargets | map({job, health, lastError})'
# Expect: 6 entries, all health="up", no lastError strings.
```

**Step 4: Confirm Grafana is reachable**

Operator: browse to `http://192.168.2.31:3000` (must be on the LAN — Tailscale not configured for monitoring; see setup guide "Why no Tailscale" if you want remote access). Log in with the admin password, verify Home dashboard loads, Explore tab queries `up` returning 6 series.

**Step 5: If anything fails, revert — old stack still intact**

```bash
# On old GitLab VM:
ssh sasha@192.168.2.30
cd /home/gitlab/monitoring
docker compose -f docker-compose.monitoring.yml up -d
# Old stack resumes; do NOT proceed to Task 7 until the new stack is debugged.
```

---

### Task 7: Update repo configs for new VM + bump retention

**Files:**
- Modify: `infra/monitoring/prometheus/prometheus.yml` — change `retention.time` to `365d`, `retention.size` to `50GB` (per ops handoff).
- Review: scrape target addresses. If the old `prometheus.yml` had any `localhost` references (e.g. for cAdvisor on the GitLab VM that used to be co-located), change them to the explicit LAN IP `192.168.2.30` for those targets since the monitoring stack no longer sits on the GitLab VM. Bni-server targets at `192.168.2.25` stay as-is.
- Update: `docs/runbooks/monitoring.md` — change the "Stack" section to reflect the new VM's location (hostname `monitoring-server`, LAN IP `192.168.2.31`), remove the "Installed 2026-04-24; co-located on GitLab VM" note. Note that Tailscale is no longer used for monitoring access (LAN only — Telegram covers remote alerting).

**Step 1: Edit `infra/monitoring/prometheus/prometheus.yml`**

Under `global:` or `storage:` (wherever retention is configured — or via `--storage.tsdb.retention.time` / `--storage.tsdb.retention.size` as Prometheus flags in `docker-compose.monitoring.yml`), update:

- `retention.time: 365d` (was likely 15d default)
- `retention.size: 50GB` (matches new VM's disk size)

**Step 2: Re-verify scrape targets are still reachable from the new VM**

If any scrape target in `prometheus.yml` was `http://localhost:9100` assuming cAdvisor/node_exporter on the same host, change it to the GitLab VM's LAN IP `192.168.2.30` explicitly. The bni-server targets at `192.168.2.25` stay unchanged. Verify each target with curl from the new VM:

```bash
curl -s http://192.168.2.30:9100/metrics | head -5    # node_exporter on GitLab VM
curl -s http://192.168.2.30:18080/metrics | head -5   # cAdvisor on GitLab VM (port 18080, not 8080)
curl -s http://192.168.2.25:9100/metrics | head -5    # node_exporter on bni-server
curl -s http://192.168.2.25:8080/metrics | head -5    # cAdvisor on bni-server
curl -s http://192.168.2.25:9187/metrics | head -5    # postgres_exporter on bni-server
# All should return Prometheus exposition format (text/plain with metric names).
```

**Step 3: Commit the changes**

```bash
git add infra/monitoring/prometheus/prometheus.yml docs/runbooks/monitoring.md
git commit -m "$(cat <<'EOF'
feat(monitoring): migrate stack to dedicated VM; bump retention to 365d/50GB

Monitoring stack moved from GitLab VM (192.168.2.30) to dedicated
monitoring VM at 192.168.2.31 (Debian 12 + Docker on TDSSERVER E:
drive). Tailscale not used here — LAN access only; Telegram covers
remote alerting. Prometheus retention bumped from default to
365d/50GB per the new VM's disk budget. Scrape targets unchanged
except for replacing any `localhost` refs with explicit `.30` IPs.

Ops handoff step 11 now complete.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

**Step 4: Push + MR**

Standard flow per [AGENT_EXECUTION_GUIDE §4](../AGENT_EXECUTION_GUIDE.md#4-mr-creation). No deploy side-effect — monitoring configs are hand-synced to the new VM (see `docs/runbooks/monitoring.md` "Repo-side canonical copies").

**Step 5: Sync the committed config to the new VM**

```bash
ssh sasha@192.168.2.31
cd ~/kronos
git pull
cp -r infra/monitoring/prometheus/ /home/sasha/monitoring/prometheus/
docker compose -f docker-compose.monitoring.yml restart prometheus
# Confirm reload:
curl -s http://localhost:9090/api/v1/status/flags | jq '{retention_time: .data["storage.tsdb.retention.time"], retention_size: .data["storage.tsdb.retention.size"]}'
# Expect: retention_time="365d", retention_size="50GiB" (or similar)
```

---

### Task 8: Observe the new stack for 48 hours

**Goal:** confirm the new stack is fully operational before decommissioning the old one. This is the rollback gate.

**Step 1: Leave both stacks running**

Old stack on GitLab VM + new stack on dedicated VM, both scraping the same targets. Prometheus scrape has no side effect on the scraped targets (pull model), so double-scraping is safe.

**Step 2: Daily checks for 48 hours**

Operator does once each day for 2 days:

1. Verify new Grafana shows up-to-date data (last scrape within 30s on a dashboard).
2. Verify Alertmanager on the new stack routes correctly by checking for the daily watchdog / heartbeat message in Telegram (if configured) — or manually by temporarily lowering a threshold again as in Task 1.
3. Skim `docker logs` on both stacks for any errors / restarts.

**Step 3: Decision gate**

- ✅ No errors + Telegram alerting confirmed from new stack: proceed to Task 9.
- ❌ Any issue: keep old stack running, debug the new stack, do NOT start Task 9.

---

### Task 9: Decommission old stack on GitLab VM

**Files:** None — on the VM only.

**Step 1: Operator stops + removes old stack**

```bash
ssh sasha@192.168.2.30
cd /home/gitlab/monitoring
docker compose -f docker-compose.monitoring.yml down --volumes
# --volumes drops the anon volumes; named bind mounts under /opt/monitoring/data still exist on disk
sudo rm -rf /opt/monitoring
docker ps | grep monitoring
# Expect: no output (no remaining containers)
```

**Step 2: Remove the hand-edited compose + config tree**

```bash
sudo rm -rf /home/gitlab/monitoring
# The repo copy at ~/kronos/infra/monitoring/ is untouched — it's the canonical source.
```

**Step 3: Free up the cAdvisor port on GitLab VM**

The GitLab VM's cAdvisor was bound to 18080 specifically because 8080 was taken by GitLab Puma (per monitoring runbook). The exporter stack on GitLab VM (`/home/gitlab/exporters/compose.yml`) stays up — it's the thing being scraped, not the monitoring stack. No change needed there.

```bash
docker ps | grep exporter
# Expect: node_exporter and cAdvisor still running (these are on each monitored VM; separate from the monitoring stack we just tore down)
```

---

### Task 10: Final docs + memory update + archive the ops handoff

**Files:**
- Modify: `docs/ops/2026-04-24-deploy-and-disk-hardening-handoff.md` — all 11 steps now ✅
- Move: `docs/ops/2026-04-24-deploy-and-disk-hardening-handoff.md` → `docs/ops/archive/2026-04/`
- Modify: `docs/runbooks/monitoring.md` — update "Installed 2026-04-24; co-located on GitLab VM; migration to dedicated VM planned by 2026-05-24" → current state reflecting the new location.
- Modify: `docs/decisions/2026-04-24-infra-landed.md` — under "Still open", move the monitoring migration item to a new "Follow-on, now landed" subsection with the date.
- Modify: memory `MEMORY.md` — if any entry still references the old "planned by 2026-05-24" migration, update.

**Step 1: Edit the ops handoff**

Mark steps 9, 10, 11 all ✅ DONE YYYY-MM-DD. Update the "Status 2026-04-24" header line to "Status YYYY-MM-DD: COMPLETE — all 11 steps shipped. File archived."

**Step 2: Move to archive**

```bash
mkdir -p docs/ops/archive/2026-04/
git mv docs/ops/2026-04-24-deploy-and-disk-hardening-handoff.md docs/ops/archive/2026-04/
```

**Step 3: Update runbook + decision doc + memory**

Straightforward sed-style edits to remove "target 2026-05-24" language since the target is met.

**Step 4: Commit + MR**

```bash
git add docs/ops/ docs/runbooks/monitoring.md docs/decisions/2026-04-24-infra-landed.md
git commit -m "$(cat <<'EOF'
docs(ops): close monitoring rollout — all 11 handoff steps complete

- Archive the 2026-04-24 deploy+disk hardening handoff (steps 1-8 were
  already done on 2026-04-24; steps 9-11 closed YYYY-MM-DD).
- Update monitoring runbook to reflect new dedicated-VM location
  (192.168.2.31, no Tailscale).
- Update infra-landed decision doc: monitoring migration moves from
  "Still open" to "Landed".

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

Plus memory updates per [AGENT_EXECUTION_GUIDE §8](../AGENT_EXECUTION_GUIDE.md#8-memory-update-on-success).

**Step 5: Build the Linux VM template (recommended one-time investment)**

After the monitoring stack has been stable on the new VM for a week or two, follow [`d:\Projects\Hyper-V\linux-vm-template-guide.md`](../../../Hyper-V/linux-vm-template-guide.md) to turn the monitoring VM into a reusable Debian + Docker template. ~15 minutes; saves ~30 minutes per future Linux VM.

---

## Out-of-scope follow-ups

1. **Slim the bni-worker image** (3.58 GB → target ~1.5 GB). Playwright/Chromium bundle optimization. Deferred 2026-04-24 because disk grow gave headroom.
2. **Loki / centralized log search.** Optional add-on; evaluate once the first project has an actual log-search need.
3. **Tune Prometheus retention based on 30-day ingest rate.** After a month of real data, check `prometheus_tsdb_size_bytes` vs `365d/50GB` config and adjust if trends differ from estimate.
4. **GitOps hygiene for monitoring configs.** Currently `/home/<user>/monitoring/` on the new VM is a hand-edited copy of `infra/monitoring/`. Consider a deploy script (even `rsync -av infra/monitoring/ /home/<user>/monitoring/` after `git pull`) so configs stay in sync automatically. Low priority — current approach works.
5. **Remove `scripts/deploy/disk-alert.sh` from the repo** in a follow-up MR once the 1-week safety window post-retirement has elapsed.
