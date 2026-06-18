# Blue/Green Migration — ROADMAP & Progress Tracker

> **Living status doc** for the kronos blue/green production migration — the resume point for a new chat.
> **Full plan (the spec):** [2026-06-17-blue-green-prod-migration.md](2026-06-17-blue-green-prod-migration.md) — Hard Rules, Decisions Locked, per-MR detail, and the Fresh-Chat Execution Prompts.
> **Operating model:** Claude = **advisor** (writes prompts, reviews reports — does NOT code/commit/execute). Separate **orchestrator** chats execute via the prompts. **Sasha** runs the human/dashboard/Hyper-V steps.
> **Last updated:** 2026-06-18.

## TL;DR — where we are
Phase 1 (build & validate the new VM). **DONE:** `next` branch, MR-A, VM provisioning, MR-B, build-baseline, **MR-C (tunnel + gate)**. **NEXT → MR-E (seed prod data) + MR-F (stagger scraper)**; then MR-D (CI deploy), MR-G/H → validate on the gated `bni.*` → fold in the dev's features → Phase 2 cutover.

## The VM — `bni-staging` (canonical facts)
- **192.168.0.41**/24 (gw `.1`, DNS `.71` + `8.8.8.8`), external switch (same as `BNI-TLR-SERVER`)
- Ubuntu 26.04 LTS cloud image · Docker 29.5.3 · static **8 GB** + 2 GB swap · 80 GB
- SSH: `sasha@192.168.0.41`; private key on the Hyper-V host at `E:\Virtual\bni-staging\bni-staging_ed25519`
- Repo at `/home/sasha/bni-tlr` on branch `next`; stack runs **LAN-only** (port 80; reachable with `Host: bni.letsdoitsmartly.com`)
- Secrets (env files `.env` / `.env.docker` / `.env.production`, chmod 600, gitignored): **fresh** `DB_PASSWORD`, `NEXTAUTH_SECRET`, `WORKER_API_KEY`; `BNI_ENCRYPTION_KEY` **copied from prod**

## Branch / deploy model
- `main` → **old prod** (kronos, 192.168.0.40), untouched; auto-deploys via CI.
- `next` → **new VM** (manual via MR-B today; CI auto-deploy wired in MR-D). **HEAD: `54df1d7`.**
- **Cutover** = merge `next`→`main`, repoint `main`'s deploy target + `DEPLOY_USER` (→`sasha`) + `DEPLOY_HOST` (→`.41`), delete `next`. **Cutover ingress = Cloudflare Tunnel reroute, NOT DNS.**

## Progress
| Step | Status | Notes |
|------|--------|-------|
| `next` branch + planning docs | ✅ | committed to `next` |
| MR-A — hostname parameterization | ✅ merged to `next` | `PUBLIC_HOSTNAME`, prod-safe default (unset → kronos) |
| VM provisioning (`bni-staging`) | ✅ | live, Docker-ready, 8 GB |
| MR-B — stack on the VM | ✅ | 5 containers healthy, LAN-verified; incidental compose fix `54df1d7` |
| Build-baseline / diagnosis | ✅ | Docker build clean; baseline = 2 worker test suites fail |
| MR-C — tunnel + gate | ✅ | locally-managed `cloudflared` tunnel (UUID `8e21da27`, 4 QUIC conns); gate = **app NextAuth** (Cloudflare Access dropped — see gate note below) |
| MR-D — `next`→VM CI deploy | ⬜ | needs GitLab CI vars `DEPLOY_{HOST,USER,SSH_KEY}_NEXT` |
| MR-E — seed prod data (full) | ⏳ **NEXT** | dump→restore; **pair with MR-F** — stop worker + stagger schedule to avoid prod BNI-session collision |
| MR-F — stagger scraper | ⬜ | DB/env only (no code fork) |
| MR-G — monitoring | ⬜ | add `.41` as a Prometheus target (tds-infra) |
| MR-H — backup | ⬜ | add to Hyper-V pull (tds-infra) |
| Feature integration | ⬜ | pending the dev's feature list + the untracked migrations |
| Phase 2 — cutover | ⬜ | baseline + tunnel reroute + final data sync |

## Known issues / watch-items
- **Gate decision (SUPERSEDES plan Decisions #3/#12):** staging is gated by the **app's own NextAuth login only**, NOT Cloudflare Access — Zero Trust needs plan activation + a card-on-file, and the dashboard-token tunnel also failed while un-activated. Tunnel is **locally-managed `cloudflared`** (UUID `8e21da27`), same model as prod. Post-cutover prod uses app NextAuth + intended public routes (no edge gate), exactly like kronos.
- **`audio_uploads` compose fix (`54df1d7`):** removed `audio_uploads:/app/uploads/audio` from the ppt-service **base** (it collides with prod's `uploads_data:/app/uploads:ro` → EROFS on Docker 29.5). Correct fix. **TODO:** (a) verify the chapter-audio feature still works on the VM (audio lives under `uploads_data/audio`); (b) consider cherry-picking to `main` — prod's older Docker tolerates the clash today (low urgency), but it'd bite prod if it upgrades Docker before cutover.
- **Schema bootstrap:** `prisma migrate deploy` fails from scratch (P3018, missing foundational migrations — known, [[project-local-db-bootstrap]]); MR-B used `prisma db push`. After MR-E restores the prod dump (with `_prisma_migrations`), incremental `migrate deploy` works again — relevant to the cutover deploy.
- **Test baseline:** 2 worker suites fail (`cron-parser` not resolvable at root vitest) on both `next` and `main` = pre-existing. tsc clean, Docker build clean (the MR-A "tsc/build fails" were Windows/worktree artifacts). Flag anything beyond those 2 suites as a regression.
- **Deploy-user gap:** prod uses `bni@` + `~/bni-tlr`; staging uses `sasha`. MR-D's deploy job uses `sasha`; cutover must update `DEPLOY_USER` **and** `DEPLOY_HOST`.
- **`rollback.sh`** still has the legacy `docker compose ps -q | head -1` picker ([[project-deploy-head1-bug]]) — latent; don't rely on rollback on the new VM without fixing.
- **Untracked dev migrations** (`20260417_designation_improvements/`, `20260417b_sync_member_profile_schema/`, loose `add_validation_status.sql`) + **`MemberProfile` NOT NULL drift** ([[project-schema-drift-memberprofile]]) — handle in feature integration before any VM `migrate deploy`.

## NEXT — MR-E (seed prod data) + MR-F (stagger scraper), done together
- **MR-E:** full `pg_dump` of prod (read-only) → restore into bni-staging's DB; restore upload volumes (`uploads_data`, `member_photos`, `profile_uploads`, `slide_content`). Unscrubbed clone (Decision #8) → real prod admin creds work for login; the fresh `NEXTAUTH_SECRET` only invalidates old sessions. The restore overwrites the `db push` schema with prod's schema + `_prisma_migrations`, so incremental `migrate deploy` works afterward.
- **MR-F (must pair with E):** the seeded `BniFetchSchedule` rows would make the new VM's worker scrape on prod's schedule → BNI concurrent-session collision. **Stop the worker before restore; set staggered cron / `nextScheduledAt` (offset from prod) before restarting.** DB/env only, no code fork.
- Then: **MR-D** (CI `next`→VM auto-deploy; needs GitLab CI vars `DEPLOY_{HOST,USER,SSH_KEY}_NEXT`), **MR-G/H** (monitoring/backup), and **feature integration** (pending the dev's feature list).

## How to resume in a new chat
1. Read this doc + the full plan + the project memory ([[project-blue-green-migration]]) for full context.
2. Claude resumes as **advisor**: it reviews the latest orchestrator report and hands the next prompt. Per-MR prompt templates live in the plan's **§Fresh-Chat Execution Prompts**.
3. **Immediate next action:** get the `cloudflared config.yml` peek, then run MR-C.
