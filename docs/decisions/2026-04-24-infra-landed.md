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

3. **Monitoring stack** on GitLab VM (192.168.2.30) — see [../runbooks/monitoring.md](../runbooks/monitoring.md) for specifics. Retires the old `scripts/deploy/disk-alert.sh` once operator disables its timer; until then the two overlap and may double-notify on disk events.

4. **`/dev/sda2` grew from 48GB → 70GB** on bni-server (ext4 online resize, zero downtime). Current use ~48%, comfortable for ~1 year of Postgres + image churn.

5. **CI safety guards**: `$CI_PIPELINE_SOURCE != "schedule"` on build/deploy/rollback jobs so the weekly registry-cleanup schedule can't accidentally redeploy prod.

## Still open (at time of landing)

- [2026-04-24-deploy-head1-picker-fix.md](../plans/2026-04-24-deploy-head1-picker-fix.md) — swap picker fix (non-urgent; rollback catches faults).
- Slim the 3.58GB bni-worker image (deferred; disk grow gave headroom so no longer urgent).
- Retire `disk-alert.timer` on bni-server once operator confirms Prometheus alerts reliable (after ~1 week of overlap).
- Monitoring stack migration from GitLab VM to dedicated monitoring VM (target 2026-05-24).
- Optional GitOps hygiene: re-deploy monitoring stack from merged repo rather than hand-edited configs (functionally equivalent today; cleaner provenance after).

## Reference docs

- Plan: [docs/plans/2026-04-24-ppt-deploy-and-disk-guardrails.md](../plans/2026-04-24-ppt-deploy-and-disk-guardrails.md)
- Ops handoff (done): [docs/ops/2026-04-24-deploy-and-disk-hardening-handoff.md](../ops/2026-04-24-deploy-and-disk-hardening-handoff.md)
