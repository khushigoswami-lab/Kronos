# Infra work landed 2026-04-24

> Snapshot of what shipped in MR !41 + !42 + !43. Historical record — see docs/runbooks/ for current operational state.

## Summary

Landed on main at commit 9d64ee9f (2026-04-24) via three merged MRs:
- **MR !41** — fix(infra): deploy integrity + disk guardrails + monitoring stack (19 commits)
- **MR !42** — fix(ci): port check-image-size.sh to POSIX sh (build runner is Alpine, no bash)
- **MR !43** — chore: gitignore `**/__pycache__/` + pptx-hyperlink-poc prod artifacts

## What's now live in prod

1. **Deploy script hardening** (`scripts/deploy-zero-downtime.sh`) — per-service `docker compose pull` with post-pull image-inspect verification; `assert_service_image` helper called after each scale-and-swap; `SVC_IMAGE` map so `bni-worker` correctly maps to `/worker` image path; `rollback_and_exit` trampoline. Rollback integration proven: caught a real fault on first deploy and returned to the previous good sha. (Separate known bug in the swap-picker — see [2026-04-24-deploy-head1-picker-fix.md](../plans/2026-04-24-deploy-head1-picker-fix.md).)

2. **Image management** (all active, no operator needed):
   - Layer 1: count-based rotation (keep last 3 tags per service locally) at end of every successful deploy.
   - Layer 2: scheduled `registry-cleanup` GitLab pipeline (id 1, Sun 03:00 IST) enforcing keep-10 / 14d-age via API, authoritative over UI policy.
   - Layer 3: `check-image-size.sh` budget guard (app 1200MB, ppt-service 1200MB, worker 4000MB) in the build job.

3. **Monitoring stack** — migrated 2026-04-25 to dedicated `monitoring-server` at 192.168.2.31 (Debian 13 + Docker on TDSSERVER E: drive). See [../runbooks/monitoring.md](../runbooks/monitoring.md) for current operational state. `disk-alert.timer` retired 2026-04-25 after Prometheus alerting smoke-tested end-to-end.

4. **`/dev/sda2` grew from 48GB → 70GB** on bni-server (ext4 online resize, zero downtime). Current use ~48%, comfortable for ~1 year of Postgres + image churn.

5. **CI safety guards**: `$CI_PIPELINE_SOURCE != "schedule"` on build/deploy/rollback jobs so the weekly registry-cleanup schedule can't accidentally redeploy prod.

## Still open (at time of landing, 2026-04-24)

- [2026-04-24-deploy-head1-picker-fix.md](../plans/2026-04-24-deploy-head1-picker-fix.md) — swap picker fix (non-urgent; rollback catches faults).
- Slim the 3.58GB bni-worker image (deferred; disk grow gave headroom so no longer urgent).

## Landed since (follow-on closed 2026-04-25)

- `disk-alert.timer` retired on bni-server — Prometheus alerting smoke-tested end-to-end (MR !49).
- Monitoring stack migrated to dedicated `monitoring-server` at 192.168.2.31; old stack on GitLab VM decommissioned. All scrape targets UP (MR !53).
- Platform infra (monitoring + GitLab CE notes) split out of this repo into `tds/tds-infra` on 2026-04-30 (MR !90 here). Monitoring VM now clones `tds-infra` and runs the stack from `/home/sasha/tds-infra/monitoring/`.
- `scripts/deploy/disk-alert.{sh,service,timer}` removed from this repo on 2026-04-30 (MR !91). Prometheus-side alerting validated in production (real `DiskUsageHigh` event on gitlab-vm fired + cleared correctly on 2026-04-30 after disk pressure was relieved).

## Reference docs

- Plan: [docs/plans/2026-04-24-ppt-deploy-and-disk-guardrails.md](../plans/2026-04-24-ppt-deploy-and-disk-guardrails.md)
- Ops handoff (done): [docs/ops/2026-04-24-deploy-and-disk-hardening-handoff.md](../ops/2026-04-24-deploy-and-disk-hardening-handoff.md)
