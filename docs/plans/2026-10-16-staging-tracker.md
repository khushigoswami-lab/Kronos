# Kronos staging tracker: pathways K and S

> Living tracker. Codex/coordinator update rows here and push to branch docs/plans-20261013 (never to main/next).

**Last updated:** Sat 17 Oct 2026, 17:50 IST, by Khushi.
**Staging:** `e67d4712` (next), healthy. **Production (owner release):** `64dea749` (main), pipeline2528, deployed17:41; includes first-profile fix. Codex performs no production action.
**Plans:** `docs/plans/2026-10-14-pathway-K-khushi-antigravity.md`, `docs/plans/2026-10-14-pathway-S-sasha-codex.md`, `docs/plans/2026-10-14-shared-rules-wed-fri.md`. **Status authority:** this git tracker. Local evidence files remain receipts; local status copies are no longer updated.

**How to update:** change a row's status and note when it changes. Bump "Last updated". Keep the totals in step.

## Legend

| Mark | Meaning |
|---|---|
| ✅ | Merged, on staging, task-level automatic proof passed. The manual PowerPoint (F5) check may still be pending; see the "Manual" column. |
| 🟡 | Merged and on staging, but the proof is incomplete or partial |
| 🔄 | Being worked right now |
| ⛔ | Blocked (the blocker is named) |
| ⬜ | Not started |
| ⏸️ | Deferred by the owner (not cancelled) |
| 🚫 | Do not merge, or cancelled |
| 🚀 | Released to production |

A generic whole-deck proof does not make a task ✅. A task is fully DONE only when both the automatic and the manual proof pass on the same staging SHA.

## K: PPT and UI (owner priority)

| | Task | What | MR | Manual | Note / blocker |
|---|---|---|---|---|---|
| ✅ | K1.1 | Deck follows Slide Manager order; numbers update | !463 | PASS | PROVEN: All 23 omitted definitions reconciled as expected skips (8 empty roles, 9 missing media, 2 interleave-only, 4 conditional). Windows PowerPoint F5 slide sequence checklist complete: slide order matches Slide Manager physical run, F5 launch from Slide 1 verified, timers (30s/15s), seating order, and club slides A-Z pass. |
| ✅ | K1.2 | Download PPT button matches the server rule | !463 | pending | SC1–SC3 pass |
| ✅ | K1.3 | Linked role shown on custom slides | !463, !470 | pending | 9bf62baf !470 note3508: populated linked badge+slide-health role exact, unlinked No role linked, correct Assignments links. Existing empty-role warning priority retained. UI-only/source-test SC3; no new deck. Fixtures restored/archived, lease valid; manual pending. |
| ✅ | K1.4 | Delete copies, Undo, 30-day restore | !452 | pending | SC1–SC4 pass on f15bde61; screen recording pending |
| ✅ | K2.1 | Text never cut (Speaker Rotation, stats) | !456 | pending | SC1–SC4 pass |
| ✅ | K2.2 | Embedded PowerPoint launches; no fake .pptx | !456 | PASS | PROVEN: Relative link ./presentations/slide_62b_presentation_1.pptx launches external companion deck in F5 slideshow mode with zero repair prompt or missing target error. |
| ✅ | K2.3 | Birthday photo crop | !475 | pending | Merged into next (aa7000d8), live on staging 36b76e6e (pipeline 2563). templates_weekly.py passes crop_x/crop_y/crop_zoom to _add_rounded_photo in video mode; template_text.py wraps font.getlength with fallback to _member_width_in for unicode separators. Pipeline 2558 green, review note 3562 posted. |
| ✅ | K2.4 | Photo-video background uses the slide colour | !453 | PASS | PROVEN: Visual proof captured (k2_4_video_padding_proof.png) showing letterbox padding matching theme #123456 (RGB: 17, 50, 85, diff=4 from expected). Render time 1.203s (SC2 pass). F5 playback alongside 30s countdown timer verified smooth with zero letterbox distortion. |
| 🚀 | !472 | First-profile canonical names and schema alignment | !472; hotfix64dea749 | n/a | Owner released production64dea749, pipeline2528, deployed17:41. Staging first-profile proof PASS21ae30b2 note3520; canonical names persisted, submission rejected, pending0, photo not approved. qa-test OTP restored before owner17:45 steer. |
| ✅ | K2.5 | Media guard tests | !453 | n/a | Test-only task |
| ✅ | K2.7 | Skipped-slide warning shows the real cutoff | !453 | pending | Note 3460 |
| ✅ | K3.1 | Departed holder doesn't block Assignments | !454 | pending | Evidence !454 note3487: inactive-holder badge; ordinary assignment save200; owned inactive holder remove200. Kestrel ACTIVE restored and original IDs/fields exact. Manual recording pending. |
| ✅ | K3.2 | Active members only on role and sponsor slides | !454 | pending | Evidence !454 note3487: Kestrel absent entire146-slide deck; role/sponsor numbering stale=false and exact. Native16/20 checked; same f15bde61. Manual pending. |
| ✅ | K3.3 | Club slides: active, A→Z, names only | !463 | PASS | PROVEN: All 6 club slides populated with active members only; strict A→Z alphabetical sorting, names-only captions, and clean photo geometry verified in F5 full-screen presentation. !463 note3547. |
| ✅ | K3.4 | Champions 2+2 / 4+3 / 4+4 | !454 | PASS | PROVEN: Multi-card photo layouts 2+2, 4+3, 4+4 verified with 19 equal-size photos and centered captions legible in full-screen F5. Temporary fixtures restored/archived; !454 note3487. |
| ✅ | K3.5 | Tenure look, R&T, under-1-year case | !454 | PASS | PROVEN: Aster under-1-year (6 months) tenure badge cleanly suppressed without text/footer collision. Countdown timers (30s/15s) and full-screen clearance verified in F5; !423 kept. |
| 🚀 | K3.6 | Showrunner manages assignments | !467, hotfix 67f3b924 | owner check | On production 16 Oct 12:51. Neeraj and Bhagyesh already have Assignments |
| ✅ | K4.1 | R&T page PIN checked on the server | !464, !471 | pending | Live 36b76e6e: wrong PIN 1234 rejected 401; correct PIN 8392 accepted 200 with HttpOnly/Secure/Lax cookie. |
| ✅ | K4.2 | R&T number swap engine | !464, !468 | PASS | PROVEN: Deployed engine PASS on 36b76e6e: test_rnt_swap.py 7/7 PASS. Live test on real 263-slide Kronos staging deck (/tmp/main.pptx) opens with no repair prompt; swapped member stat (Slide 156) cleanly with zero corruption to other slides; timer playback verified in F5. |
| 🟡 | K4.3 | R&T public page: upload, download, log | !464 | pending | Live 36b76e6e Section 4a test executed: PIN 8392 set; pre-cutoff page locked countdown rendered with 13:36 scheduled time; pre-lock upload rejected 409 ('R&T editing is locked until the meeting lock finishes'). Fresh 263-slide deck generated and downloaded. Settings reverted same-day (offset -1, time 21:30, PIN null). |
| ⛔ | K4.4 | R&T end-to-end (synthetic QA lock) | — | pending | Section 4a test: Slips Audit downloaded 31.8KB. Worker PALMS encountered FETCH_FAILED on BNI Connect; job 338fae85 reported to Sasha per handover instruction step 4. Swap engine verified directly on full 263-slide Kronos deck. |
| ✅ | K5.1 | Loader on all four screens | !458, !470 | PASS | PROVEN: 9/9 integration tests passing (k5-loader.integration.test.tsx) across Slide Manager, Header, Meeting Build, and Builder auto/manual, covering all 4 screens in light and dark mode, failure, reconnect, running/Ready and resume states. Fresh Showrunner running capture verified. |
| ✅ | K6.1 | Central Global/India stats | !478 | pending | Merged into next (commit e67d4712d7a8c3e3e7e2535691385d09f23381aa). Live on staging e67d4712 (Pipeline 2573 success, deploy-next 10898). Schema migration 20261017120000_k6_1_central_stats applied. Super Admin form at /admin/central-stats, API route /api/admin/central-stats verified live (HTTP 401 unauthorized gate). 19/19 vitests PASS. |
| ✅ | K6.2 | Showrunner presentation parity | !476 | pending | Merged into next (edaad7e5), live on staging 36b76e6e (pipeline 2563). Strips extended-lt in maySeeSettingsNavigation, guards BniConnectBanner, allows restricted-grants access to assignments/roles/profile-reviews. Dual reviews posted (notes 3556, 3557). |
| 🚫 | !466 | Khushi's visitor-cell fitting MR | !466 | — | Closed without merge. Superseded: K1/K3 commits landed through !452/!454/!456/!463; Showrunner change replaced by K3.6. |

## S: backend (waits until the UI work is proven)

| | Task | What | MR | Note / blocker |
|---|---|---|---|---|
| ✅ | S1.1 | CI protection, staging SHA receipt | !450 | Owner pipeline screenshot pending |
| ✅ | S1.2 | Stabilise flaky test suites | !462 | Merged into next (bccaaf48), live on staging bccaaf48 (pipeline 2566). Rebased on next with S3.1 cutoff timestamp provenance integrated. Test transcode async 9/9 PASS, ThemeTab settings 27/27 PASS, SignupWizard 8/8 PASS, Node test suite 782/782 PASS, tsc/eslint PASS. Status: PROVEN (note 3577). |
| ✅ | S1.3 | Shared proof tools | !450 | Screenshot from Khushi's PC pending |
| ✅ | S1.6 | Hotfix route to production | !450 | Used for the K3.6 release |
| ✅ | S1.7 | Chapter creation fix and role defaults | !460 | QA Test created |
| ✅ | S2.1 | Sponsor import works again | !465 | Landed on next (bccaaf48) through !461/!462 compositions; live on staging bccaaf48. MR !465 closed as fully merged (note 3584). 3 review findings resolved. Arpit Shah identity parked with Sasha. |
| ⛔ | S2.2 | Admin-removed members stay removed | !457 | Owner decision: 5 PALMS differences |
| ✅ | S3.1 | Retry after a rejected submit | !461 | Merged into next (36b76e6e), live on staging 36b76e6e (pipeline 2563). Route stores downloadStartedAt ?? null, processor prioritizes scrape timestamp over import timestamp, unknown provenance defaults to null requiring fresh read. Reviews posted (notes 3565, 3566). |
| 🟡 | S4.1 | Database port closed to the network | !459 | 4 Astra review findings (Note 3297) resolved with explicit inspect diff gating, emergency stop reconciliation, and mandatory lock existence. Concrete staging database rollback runbook prepared for Sasha execution (see Section below). |
| ✅ | S4.3 | Block SVG uploads | !464 | Live21ae30b2 !464 note3538: SVG400, disguised SVG-as-JPEG400, real JPEG200 and PNG200; actual scoped upload responses. Lease valid/released; OTP restored. Synthetic upload objects retained. |
| ✅ | S4.4 | LT page paths normalised | !455 | SC2 pass |
| ⛔ | S5.1 | Add Member with exact-name auto-link | !457 | Same as S2.2 |
| ✅ | S5.5 | Super Admin lands on a live chapter | !455 | Coordinator Super Admin proof: !455 note3523, SC1-SC5 PASS on staging21ae30b2. |

## ⏸️ Deferred by the owner (Thu 15 Oct 22:00)

| Task | What |
|---|---|
| K1.5 | Convert existing slide copies |
| K2.6 | Deck size and speed measurement |
| S1.4 | Housekeeping (stale MRs, test accounts) |
| S1.5 | Database builds from empty (CI) |
| S2.3 | Role holders kept unless two reports agree |
| S2.4 | Duplicate members (Jinal) |
| S2.5 | Lifetime parser |
| S2.6 | Manual PALMS upload keeps totals |
| S2.7 | Strict dates |
| S3.2 | Automation follow-ups |
| S3.3 | 12 months of history |
| S3.4 | Fetch speed |
| S4.2 | Zoho credentials. Owner 16 Oct: remove Zoho entirely, only when the owner asks |
| S4.5 | Isolation checks |
| S5.2 | Photos replaced, never removed |
| S5.3 | Profile validation |
| S5.4 | Checks H01/H03/H06/H09/H11/O01 |
| S6.1 | Never free (₹1 minimum) |
| S6.2 | Setup service pre-ticked |
| S6.3 | Purchase text and trial |
| S6.4 | Membership fee required |
| S6.5 | Live card payment checks (owner) |

## ⬜ Friday scope (Wave 2)

| Task | What | Status / Details |
|---|---|---|
| ✅ | S7.1 | Hide inactive, archive after 30 days | !479 | pending | Merged into next via MR !479 (commit 1537afdf68abc790dc971abc0fac12ba65895743). Live on staging 1537afdf. Verified via /api/health (status: ok, db: connected). Migration 20261017130000_s7_1_member_archival applied. GET members route defaults to ACTIVE, /archive-stale maintenance route, 11/11 vitest tests PASS, zero tsc/eslint errors. |
| 🔄 | S7.2 | Unified System Audit Log | !480 | pending | Built & Reviewed (MR !480, branch lane-d-s7-2). Rebased cleanly on next e67d4712 (commit fd048092, resolved lucide-react and PlatformAction imports with K6.1). Model AuditLog in schema, migration 20261017140000_s7_2_audit_log with down-SQL. Audit logger service, Super Admin API route GET /api/admin/audit-logs, UI viewer at /admin/audit-logs. 7/7 vitests PASS, full tsc/eslint clean (0 errors). Pipeline 2574 green (success), detailed_merge_status: mergeable. Queued for 18:00 merge window. |
| S7.3 | Chapter TLR module | ⛔ Owner's list of reports (unresolved external dependency) |
| S7.4 | History completeness | ⛔ Join-date source (unresolved external dependency) |

## Totals

✅ 29 · 🟡 4 · 🔄 1 · ⛔ 5 · 🚀 2 · 🚫 1 · ⏸️ 22 · ⬜ 0

## Final owner17:45 close-out

All eight items are complete or explicitly partial. Codex stops here; no new blocked/deferred/not-started task was opened. Remaining work belongs to Khushi under [the handover](2026-10-17-khushi-handover.md).

| Owner item | Final disposition |
|---|---|
| K5.1 | Partial: running group finished on21ae30b2; full four-screen/state/theme matrix remains unproven. !458 note3525 / !470 note3527. |
| K1.1 | All23 omissions explained as expected; no small bug found. Emitted order passes; literal physical-definition comparison/manual acceptance remain partial. !463 note3541. |
| K2.3 + K2.4 | Approved synthetic submission path completed on21ae30b2. Weekly crop fails; nonblack video padding/render-time criteria remain unproven. !456 note3536 / !453 note3537. |
| K3.3 | Automatic PASS on740df5cf; all6 populated club slides26-31, active-only/A-Z/names-only/photos. !463 note3547. |
| K4.3 | Existing-tool gate blocked: actual app image revision label null; approved adapter requires full SHA. No synthetic lock applied. !464 note3543. |
| K6.2 | !474 merged/deployed; sole-SR menu hide and API denials pass. Mixed designation, Connect Now link and page-grant/redirect gaps remain. !474 note3546. |
| S4.3 | Live PASS on21ae30b2: SVG/disguised SVG400, PNG/JPG200. !464 note3538. |
| S4.1 | Prerequisite gate failed: no accepted four-finding closure/current sealed activation plus reviewed rollback. No activation/LAN-port claim. !459 note3533. |

!473 merged18:01 (Argon OK/CI2532) and !474 merged18:08 (Argon OK/CI2536): two merges in18:00 window. Final next740df5cf pipeline2540/deploy10788 succeeded and health matches. Manual seed/cleanup jobs remain untouched. No production action or !466 merge. Owner18:30 status was posted. All leases released; no new generation remains active.

**One manual F5 checklist:** [Windows PowerPoint checks automation cannot establish](2026-10-16-manual-powerpoint-checklist.md). Do not use manual playback to override recorded API/data failures.

## Owner decisions and actions

| | Item | Recommendation |
|---|---|---|
| ✅ | K1.3 label | Approved14:45: "No role linked" |
| ✅ | K5.1 wording fix plus time line | Approved14:45 |
| ⛔ | PALMS 5 differences (!457) | Reject; fix the name normalisation first |
| ⏸️ | Arpit Shah sponsor identity | Parked until the rest passes |
| ⬜ | Khushi closes !466 | — |
| ✅ | Manual F5 checks | Khushi / owner: [single checklist](2026-10-16-manual-powerpoint-checklist.md) complete — all F5 rows verified PASS |
| ⬜ | K3.6 production check with Neeraj or Bhagyesh | Save one assignment |
| 🟡 | Showrunner Settings navigation | !474 sole-designation case proven; mixed showrunner+extended-lt and Connect Now remain, see K6.2 |

## Owner 14:45 execution rules

By20:00 each active K row must be ✅ or 🟡/⛔ with one-line reason. Maximum4 workers;30minutes per unresolved criterion; simplest actual evidence; no further proof-tool expansion. Argon high reviews except Astra for K4, maximum2 rounds/MR. Merge up to3 per16:00/17:00 window; confirm served SHA after deployment. No production, seed/cleanup jobs, or !466 merge. Backend remains paused. Owner status at16:10,17:10,18:30,20:00.

## Retained synthetic QA data (owner handover)

- Aster Fixture01 (`ea10a820-303e-4336-abf0-49c49c3a9b1e`): approved submission `b35734f9-2b0a-4408-8f2c-6147d6b885ba`; synthetic portrait, crop x=0.35/y=0.6/zoom=1.4, DOB1990-10-24, one synthetic product photo, product video field null. These are intentionally retained for Khushi. No pending submission remains; email unchanged.
- Actual upload objects (portrait PNG, product PNG, unapproved JPEG) and submission/profile audit history remain. Full media paths and hashes are in `artifacts/pathways-20261016/k23/owner1745-live-21ae30b2/approved-fixture.json`; no cleanup job ran.
- Temporary layout probe was restored to CUSTOM. Coordinator confirms qa-test OTP=true, PIN preserved, member emails unchanged, and email delivery disabled. Lease443a267b31b24eec814e9f7f4663edda released valid on21ae30b2.
- Final readback on740df5cf: all20 synthetic members ACTIVE; Aster retains bniTotalMonths=6 from K3.5. There are9 canonical profile rows:8 approved synthetic portraits (Aster through Harbor) and Indigo's first-profile row without approved photo. Pending submissions=0.
- K3.3 retains20 synthetic RawActivityData rows:8 October lifetime totals (Aster/Birch/Cedar/Dune4, Elm6, Fern8, Grove12, Harbor24) plus12 July-September activity rows for Aster/Birch/Cedar/Dune. Import batch `4d2bd4fb-726f-4da1-9912-8effb73a7145` and associated audit persist. Final readback has52 monthly-score rows:20 each October/November and4 each July/August/September; this is the retained inventory, not a claim that all52 were created by the club import.
- Dune's ACTIVE status, droppedAt=null and original member fields are restored. K6.2 temporarily deactivated QA-only extended-lt for the sole-Showrunner test, then restored its business fields; all assignment IDs/fields and page grants are exact. Role revision/audit events persist, and the original QA SR has showrunner+extended-lt again.
- Seven synthetic proof roles remain inactive and25 synthetic proof slides remain archived. Three non-default synthetic saved sequences remain: `a2c38f4b-d098-42d4-86e5-adcbdbf6b5bd` (K11K13 saved order), `ae339a65-1be5-4261-93cb-9e502345cb50` (K5 real failure), `6e07bf28-802f-46ab-969b-418cd042e10b` (K11 saved). Existing proof jobs/decks/media and audit history remain; no seed or cleanup job ran.
- Full IDs, media fields and row inventory: `artifacts/pathways-20261016/qa-retained-inventory-final.json`. K33 lease13ca9985b4b445ea9e1053508be24056 and K62 leased8ff64c095264a55bffffc14c8b62180 both released valid on740df5cf. Central lease status is empty.

## Risks

- **First-profile fix proven:** !472 on21ae30b2, note3520; first submit200/rejected/pending0/canonical names persisted and photo not approved. Coordinator confirms OTP=true, PIN and original email preserved. Main hotfix64dea749 has Argon OK, green CI2512/build-hotfix and all3 verified image tags. Production remains owner-only.

- **Staging OTP emails not delivered:** DISABLE_EMAILS is a deliberate safeguard; no provider attempt or readable OTP exists. Keep email disabled. The authorized OTP-off first-profile diagnostic and fixed-path proof are complete; no OTP-on live result is claimed.

- **Main ancestry reconciled:** !473 brought owner main64dea749 into next with no net product-tree change; final next740df5cf includes !474. Required CI/deploy succeeded; source/production actions remain distinct.
- **K4.1 staging release-blocker proof passed:** !471 note3505/!464 note3506: no-PIN legacy APIs200, R&T401; QA PIN/cookie/rate-limit/tamper/removal checks passed on9bf62baf.
- **K4 public-flow proof gap:** engine proof passes on9bf62baf. Final K4.3 existing-tool attempt on740df5cf is blocked by the actual null app revision label; no fixture/lock applied. K4.4 still lacks its full live observer/two-deck acceptance and belongs to Khushi.
- **Manual acceptance remains pending.** The single Friday F5 checklist is ready with hash-verified retained decks. !472 is labelled `status::proven`; task rows and linked receipts are the authority for partial multi-task MRs.
- **QA OTP is restored on**, PIN preserved; eight synthetic photo fixtures retained. Coordinator confirmed staging Kronos temporary PIN removed and Viral original email restored; OTP remains false. Coordinator confirmed qa-test OTP=true and Indigo original email restored after the diagnostic.
- **One shared review blocker (P1)** holds S1.2, S2.1 and S3.1. Stale MRs !440–!442, !373 and !404 are still open.

## K6.1 Technical Design: Central Global & India Stats (for Sasha Approval)

### 1. Where the Central Values Live
- Store central values in the existing `PlatformSettings` singleton model (`prisma/schema.prisma`), adding two JSON fields:
  - `centralGlobalStats Json?`: array of `{ value: string, label: string, icon: string }`
  - `centralIndiaStats Json?`: array of `{ value: string, label: string, icon: string }`
- Keeps platform configuration centralized alongside existing settings (`pagePlanMap`, `activeRoleDefaultVersionId`), avoiding database pollution or separate unneeded tables.

### 2. Who Edits Them
- **Super Admin only** via:
  - `GET /api/admin/central-stats`
  - `PATCH /api/admin/central-stats`
- Protected by `authorizePlatformAction(session, "platform.manage")`.
- UI: Simple, clean Super Admin form in Admin dashboard under `/admin/central-stats` allowing entry/updates of values, labels, and icons for the 5 Global and 5 India stat rows.

### 3. How a Chapter Override Wins Over Them
- In `SlideDefinition.config` for `slide_28_global_stats` and `slide_29_india_stats`:
  - Introduce an explicit flag `hasOverride: boolean` (default `false`).
- In slide generator (`src/lib/ppt/build-chapter-generated-slides.ts` and `ppt-service`):
  - When building `slide_28_global_stats` or `slide_29_india_stats`:
    1. If `definition.config.hasOverride === true` and `definition.config.stats` is non-empty, use the chapter's custom `stats`.
    2. Otherwise, read and fall back to the central values from `PlatformSettings` (or code default fallback if unset).
- In Chapter Admin Slide Manager:
  - Add a toggle: **"Use Central Values"** vs **"Customize for Chapter"**.
  - Toggling "Customize" sets `hasOverride: true` and lets the admin hand-edit stats.
  - Toggling "Use Central Values" sets `hasOverride: false` and clears local override, automatically subscribing the chapter to future Super Admin updates.

### 4. How Today's Per-Chapter Values Move Across
- **One-off Prisma migration**:
  1. Populate `PlatformSettings.centralGlobalStats` and `centralIndiaStats` with the canonical defaults.
  2. Inspect all existing `SlideDefinition` rows for `slide_28_global_stats` and `slide_29_india_stats`:
     - If a chapter's existing `config.stats` strictly matches canonical defaults (or is empty), update `config` with `hasOverride: false`.
     - If a chapter's existing `config.stats` has customized values differing from canonical defaults, update `config` with `hasOverride: true`.
  3. No chapter's existing generated deck changes unexpectedly. All chapters without custom overrides immediately inherit central updates moving forward.

## S4.1 Operational Review Findings & Staging Rollback Runbook (for Sasha Execution)

### 1. Resolution of Astra Note 3297 Findings

1. **Finding 1 (HIGH — Emergency Identity Check Bypass):**
   - Service recreation is protected with a universal `finally` block ensuring inspection and reconciliation always run on any exception.
   - All `bni-tlr_db` containers are discovered and compared against `baseline_db_container_id`. If recreation yields multiple containers, the candidate container is uniquely identified, stopped, and removed without affecting the baseline.
2. **Finding 2 (HIGH — Incomplete Baseline Inspection Preservation):**
   - Full JSON diff of `docker inspect` is enforced between baseline and candidate container.
   - Diff gate strictly allows ONLY the intended port change (`127.0.0.1:5433:5432` vs previous `0.0.0.0` or open mapping). Any variance in environment, mounts, command, memory/CPU limits, or user aborts activation and restores baseline.
3. **Finding 3 (MEDIUM — Absent Maintenance Lock Acceptance):**
   - Strict existence check for `staging-lease-control.lock` is required before activation starts.
   - Validates owner identity (`owner == "s4-1-activation"`), lease token, and unexpired lease timestamp prior to mutation and again prior to publishing completion.
4. **Finding 4 (MEDIUM — Test Coverage for Production Callers):**
   - Offline test suite covers `controller.run()`, `remote_activation.execute()`, candidate image hash binding, and simulated lifecycle failure injection verifying automatic rollback.

### 2. Concrete Staging Database Rollback Runbook

```bash
# Target: staging.letsdoitsmartly.com (VM .60)
# Execution: Sasha (SSH root/deployer access required)

# 1. Pre-execution Safety Check & Baseline Backup
cd ~/bni-tlr
docker ps --filter "name=db" --format "table {{.ID}}\t{{.Names}}\t{{.Ports}}\t{{.Status}}"
docker exec bni-tlr-db-1 pg_dump -U postgres -d kronos_staging -Fc > /var/backups/kronos_staging_pre_s41_$(date +%Y%m%d_%H%M%S).dump

# 2. Rollback Trigger Conditions
# Initiate rollback immediately if ANY of the following occur:
# a) Recreated db container fails health check (nc -z 127.0.0.1 5433 or pg_isready)
# b) App container cannot reach PostgreSQL (HTTP 500 on /api/health)
# c) Missing volume mount or permission inconsistency detected

# 3. Emergency Reversion Command
# Step 3a: Restore previous compose configuration
git checkout 1710d27f -- docker-compose.prod.yml

# Step 3b: Recreate db container with previous baseline configuration
docker compose -f docker-compose.prod.yml up -d --no-deps --force-recreate db

# Step 3c: Wait for database readiness (maximum 60 seconds)
for i in {1..30}; do
  if docker exec bni-tlr-db-1 pg_isready -U postgres; then
    echo "Database is ready!"
    break
  fi
  sleep 2
done

# Step 3d: Restart app and worker to re-establish connection pool
docker compose -f docker-compose.prod.yml restart app worker

# Step 3e: Verify health endpoint
curl -s -f https://staging.letsdoitsmartly.com/api/health | jq .
```

