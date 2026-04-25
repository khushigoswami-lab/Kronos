# Plan — Disk-full guardrails for prod VM

## Context

The prod VM (`bni@192.168.2.25`, 48 GB root partition) has hit 100% disk twice in 48 hours:
- **2026-04-17:** four same-day deploys piled images + build cache on top of each other; DB crashed, recovered manually with `docker image prune -a --until=6h`. Documented in memory as [project_disk_incident_2026_04_17.md](../../C:/Users/Administrator/.claude/projects/d--Projects-GoGreen/memory/project_disk_incident_2026_04_17.md). Guardrails deferred.
- **2026-04-19:** same failure class. Postgres crash-looped on checkpoint write (`pg_logical/replorigin_checkpoint.tmp: No space left on device`). App stuck 503 for hours because nobody was watching. Recovered with another ad-hoc prune (freed 14 GB).

Each outage followed the same pattern: deploys accumulate images + build cache monotonically, disk fills, Postgres PANICs on WAL checkpoint, every request 503s until a human notices and prunes by hand. Time to detection is whatever time it takes a user to report. Time to fix is ~5 minutes once a human is looking.

The right shape of fix is the same three-layer pattern we used for upload permissions ([2026-04-19 hotfix](../../src/lib/ppt/bundle.ts)): prevent the drift, alert on the drift early, refuse to compound the drift.

**Out of scope:** larger disk, dedicated docker volume, container runtime replacement. Those are months of work for marginal improvement over properly-guardrailed 48 GB.

---

## Scope

Three additions as one PR, landing together:

1. **Scheduled cleanup cron** — weekly `docker image prune` + `docker builder prune` on the prod VM. Keeps disk growth bounded.
2. **Disk alert at 80%** — hourly check that notifies when root partition crosses 80%. Buys hours of lead time before critical.
3. **Pre-deploy free-space gate** — `scripts/deploy-zero-downtime.sh` refuses to deploy if `/` is < 20% free. Stops the bleed at the pipeline level.

Each works independently; together they make disk-full outages nearly impossible.

---

## Step 1 — Weekly scheduled cleanup cron

Create a script + a systemd timer unit (preferred over `/etc/cron.d` because it shows nicely in `systemctl status` and survives timezone changes cleanly).

**Files to add:**

- **`scripts/deploy/docker-cleanup.sh`** (new, executable, checked in):
  - Prunes dangling images + images untagged for > 7 days: `docker image prune -a --filter "until=168h" -f`
  - Prunes build cache down to 2 GB ceiling: `docker builder prune -f --keep-storage 2g`
  - Logs free-space before/after to a single summary line for cron journal
  - Exits 0 always (errors don't need to page; they're visible in journal)

- **`scripts/deploy/docker-cleanup.service`** (new, systemd unit):
  - `Type=oneshot`, `ExecStart=/home/bni/bni-tlr/scripts/deploy/docker-cleanup.sh`
  - `User=bni`, with `docker` group membership (already the case)

- **`scripts/deploy/docker-cleanup.timer`** (new, systemd timer):
  - `OnCalendar=Sun 03:00`, `Persistent=true` (catches up on missed runs after reboot)
  - `Unit=docker-cleanup.service`

- **`docs/DEPLOYMENT.md`** (modify): add a "One-time install" section documenting:
  ```
  sudo cp scripts/deploy/docker-cleanup.{service,timer} /etc/systemd/system/
  sudo systemctl daemon-reload
  sudo systemctl enable --now docker-cleanup.timer
  ```

**Why weekly and not daily:** daily prune on an actively-deployed VM risks pruning images that are about to be rolled back to. A 7-day window aligns with the outer deploy cadence and keeps the most recent working set around for emergencies.

**Verify (manual on prod VM):**
- `systemctl list-timers | grep docker-cleanup` shows next trigger
- `sudo systemctl start docker-cleanup.service` one-shot run
- `df -h /` before/after reclaims something (anywhere from a few MB to several GB depending on accumulation)
- `journalctl -u docker-cleanup.service -n 20` shows the summary line

---

## Step 2 — Hourly disk-usage alert

Alert when root partition crosses 80%. Simple bash script + systemd timer. Alert channel is a Slack-compatible webhook URL (reuses whatever notification plumbing exists; if nothing is wired, the script falls back to writing a motd banner so any SSH login sees it).

**Files to add:**

- **`scripts/deploy/disk-alert.sh`** (new, executable):
  - Reads `df --output=pcent /` → integer
  - If ≥ 80, POSTs to `$DISK_ALERT_WEBHOOK_URL` (env var) with a Slack-compatible JSON body including hostname, percentage, top 3 `/var/lib/docker/*` space consumers
  - Also writes a `/etc/update-motd.d/99-disk-alert` stub so next SSH login surfaces the warning (fallback for when webhook isn't set)
  - Idempotent: doesn't re-alert within 4 hours (stamp file at `/var/run/disk-alert.stamp`) so the webhook doesn't spam

- **`scripts/deploy/disk-alert.service`** + **`disk-alert.timer`** (new, systemd):
  - Timer: `OnCalendar=hourly`, `Persistent=true`
  - Service: `Type=oneshot`, reads `DISK_ALERT_WEBHOOK_URL` from `/etc/bni-tlr/disk-alert.env` (ignored by git, set by ops)

- **`docs/DEPLOYMENT.md`** (modify): document the webhook env file. If webhook URL is absent, the script still runs and leaves a motd marker — no alert is lost, just delivered on next login.

- **`.gitignore`** (modify): add `/etc/bni-tlr/` tree note (actually N/A — that path is outside repo).

**Thresholds:**
- 80% → warn
- 90% → critical (different message, same webhook)
- 95% → critical + also fire a `docker system prune --volumes` as last-ditch self-rescue (only this tier triggers destructive auto-action; 80%/90% are notify-only)

**Verify:**
- Temporarily lower threshold to 5% in the script, run once, confirm webhook fires / motd banner appears
- Put it back to 80%
- `systemctl list-timers` shows hourly schedule

---

## Step 3 — Pre-deploy free-space gate

Modify the existing zero-downtime deploy script to refuse if `/` is below 20% free. Converts a silent disk-full outage into a loud "deploy blocked" pipeline failure, surfaced in GitLab CI output where it'll be seen.

**Files to modify:**

- **`scripts/deploy-zero-downtime.sh`** (existing):
  - Add a `check_free_space()` function at the top that runs `df --output=pcent / | tail -1 | tr -d '% '` → integer
  - Abort with clear error message if ≥ 80%: suggest running `./scripts/deploy/docker-cleanup.sh` first
  - Skip the check via `FORCE_DEPLOY=1` env var (escape hatch for rare cases)

- **`.gitlab-ci.yml`** (existing, modify):
  - In the deploy job, before invoking the deploy script, run a quick `ssh bni@prod 'df -h /'` and log it — makes disk usage visible in every deploy log, so trend is obvious

**Verify:**
- Locally run `scripts/deploy-zero-downtime.sh` with a faked `df` alias that returns 85% — script aborts with the expected error
- Run with `FORCE_DEPLOY=1` — bypasses the check
- Next real deploy shows the `df -h /` line in the pipeline log

---

## Step 4 — (optional, nice to have) GitLab registry retention

Not a code change; one-time setting in GitLab admin.

Path: `Admin → Settings → Packages and registries → Container Registry → Cleanup policy`
Set: keep last 10 tags per repo, delete anything older than 30 days.

No PR needed. Document in `docs/DEPLOYMENT.md` alongside the cron install.

---

## Critical files

**New:**
- [scripts/deploy/docker-cleanup.sh](../../scripts/deploy/docker-cleanup.sh)
- [scripts/deploy/docker-cleanup.service](../../scripts/deploy/docker-cleanup.service)
- [scripts/deploy/docker-cleanup.timer](../../scripts/deploy/docker-cleanup.timer)
- [scripts/deploy/disk-alert.sh](../../scripts/deploy/disk-alert.sh)
- [scripts/deploy/disk-alert.service](../../scripts/deploy/disk-alert.service)
- [scripts/deploy/disk-alert.timer](../../scripts/deploy/disk-alert.timer)

**Modified:**
- [scripts/deploy-zero-downtime.sh](../../scripts/deploy-zero-downtime.sh) — add `check_free_space()` gate
- [.gitlab-ci.yml](../../.gitlab-ci.yml) — log `df -h /` in deploy job
- [docs/DEPLOYMENT.md](../../DEPLOYMENT.md) — document one-time systemd install + optional webhook env file + registry retention setting

**Reused utilities (don't rewrite):**
- Existing Docker registry auth in the deploy script
- Existing SSH-to-prod pattern in `.gitlab-ci.yml`

---

## Verification

After merge + one-time install on prod VM:

1. **Cleanup cron:** `systemctl list-timers` lists `docker-cleanup.timer` with a Sunday 03:00 next-run. `sudo systemctl start docker-cleanup.service` runs it manually; `df -h /` shows reclaimed space or a clean "nothing to prune" log.

2. **Disk alert:** drop threshold to 5 temporarily, wait for the hourly tick (or trigger manually), confirm the webhook message arrives OR the motd banner appears. Restore threshold to 80.

3. **Pre-deploy gate:** run a local `scripts/deploy-zero-downtime.sh` with a faked `df` to return >80% → script aborts with the intended message. Un-fake and run the next real deploy to confirm normal flow still works.

4. **End-to-end regression:** the next scheduled cleanup runs, prunes successfully, disk stays under 80% for a full week without intervention. If it doesn't, we know accumulation rate is higher than weekly — either shorten the interval or size up.

---

## Risk summary

1. **Prune removes an image we were about to roll back to.** Mitigation: 7-day `until` window keeps the most recent working set. For rare cases where rollback to > 7-day image is needed, the image is still in the GitLab registry and `docker compose pull` retrieves it — just slower.

2. **False-positive disk alert** from other services inflating usage. Acceptable — the alert description will point at the top consumers so triage is fast.

3. **Pre-deploy gate blocks urgent hotfix when disk is coincidentally full.** `FORCE_DEPLOY=1` escape hatch, but only used knowingly.

4. **Destructive auto-prune at 95% deletes something unexpected.** Only `docker system prune --volumes -f --filter=until=1h` which targets 1-hour-idle resources — narrow enough to be safe. If paranoid, drop that tier and rely on human response to 90% critical alert.

5. **Webhook URL is never configured.** Script falls back to motd. A solo-dev setup is acceptable; just know that "nobody noticed for 8 hours" is still possible if SSH isn't used. Longer-term fix: wire the URL on day one of install.

6. **Systemd timer fails silently.** `systemctl status` will show failures; the weekly cadence means a failure gets caught within 7 days. Add `OnFailure=` unit if we need harder guarantees (out of scope).

---

## Why NOT a bigger refactor

Things considered and explicitly deferred:

- **Move `/var/lib/docker` to its own partition.** Requires downtime for migration. Solves isolation between docker usage and DB WAL growth. Do after these three cheap fixes prove insufficient (unlikely).
- **Grow root partition to 96+ GB.** Easy but doesn't fix root cause. Just buys more runway for the same bad pattern. Do if #1 shows growth rate is genuinely unbounded.
- **Self-hosted image-layer GC in the registry.** GitLab registry retention policy (Step 4) covers this for free.
- **Alternative container runtimes (podman etc.).** Zero upside for this problem.

---

## Rollout

Single MR, all six new files + three modifications. After merge:

1. SSH to prod, pull latest.
2. Run the one-time systemd install (documented in `DEPLOYMENT.md`).
3. (Optional) set `/etc/bni-tlr/disk-alert.env` with webhook URL.
4. Confirm `systemctl list-timers` shows both timers scheduled.
5. Trigger `docker-cleanup.service` once manually to verify + reclaim anything accumulated during MR cycle.

Zero downtime — systemd enables run alongside the live app. No app/ppt-service container restart needed.
