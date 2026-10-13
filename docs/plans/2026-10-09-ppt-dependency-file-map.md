# PPT change plan: task, file and dependency map (for a one-day parallel build)

**Date:** 9 Oct 2026. **Status:** planning only. No code written, no branch, no MR, no server touched.
**Inputs:** [Phase 1](2026-10-09-ppt-phase1-change-plan.md), [Phase 2](2026-10-09-ppt-phase2-change-plan.md), [Phase 3](2026-10-09-ppt-phase3-change-plan.md), [start here](2026-10-09-khushi-start-here.md).
**Code read at:** `gitlab/next` `8f6669b7`. The three plans were written at `1abb6598`. Between the two commits only 19 documentation files changed (`git diff --stat`), so every path and line number in the plans still holds.

## 0. Read this first

**What this is.** One map of which task touches which file, and which task must merge before which. It is meant for splitting the work into parallel agent lanes. A **node** below is one merge request (MR). The three plans hold **59 tasks**. Some tasks are split into several MRs in their own text (N01, J01, J02 and so on). Split out, that is **87 MR nodes**: 86 carry code, and H01 is only a verification gate. Dependencies are worked out per MR node because that is what blocks a merge.

**How it was built.** File lists come from each plan's "Change" section. Every file to EDIT was checked to exist at `gitlab/next`; every file to CREATE was checked not to exist. Where a plan was vague I confirmed in code. The two open MRs were fetched (`refs/merge-requests/373/head` and `/374/head`), so their file lists are exact: !373 has 16 files, !374 has 10, and none of those 26 files changed on `next` since their base, so both rebase cleanly.

**Words used.**
- **HARD** edge: the later MR cannot be merged or proven until the earlier one is in. The reason is a shared contract, a schema, a behaviour, a data step that must run first, or a human decision.
- **SOFT** edge: the plan says "after X" but nothing breaks if the order is reversed. At worst it is a cheap rebase on a shared file.
- **DUP**: the same work is specified twice. Do it once.
- Code can be *written* in parallel against an agreed contract even across a HARD edge. HARD only limits *merge and verify* order.

**Path shorthand used in tables.** `{AR}` = `src/app/api/ppt/auto-generate/route.ts`. `{A}` = `src/app/api/chapters/[chapterId]/`. `{D}` = `src/app/(dashboard)/[chapterSlug]/`. `{P}` = `src/lib/ppt/`. `{S}` = `ppt-service/`. `{L}` = `src/app/layouts/`. `{ML}` = `src/app/api/master-layout/`. `<ts>` = a migration timestamp not yet chosen.

**Ten findings that change the plan** (all verified against `gitlab/next`).

1. **The real serial chain is short once a few contracts are agreed first.** Obeying every dependency the plans state, the longest chain is 11 merges (27.5 plan-days, mostly SOFT edges). HARD edges alone give 6 merges (17.5 plan-days). With the contract-first unblockers in section 7 it drops to 5 merges (12.5 plan-days): `J02.1 -> J02.2 -> J02.3 -> J09.2 -> X1`. Section 6.
2. **Seven pieces of work are planned twice** (section 2.4). Biggest: T9 and J05 are the same feature with two different data models (`settings.maxPerSlide` 1-8 versus `settings.memberSlides {grouping, multiCap 2-8}`), and both create a file called `member-grouping.ts`.
3. **MR !374 (N01-B1) already contains T11's layout guard** (`layout-compat.ts` plus a 422 in the `[slideId]` PUT). K05/K06 MR-1 plans the same guard a third time, with status 400 instead of 422.
4. **Missed edge: J01-A needs the warnings contract.** J01-A emits a `LAYOUT_LINK_BROKEN` warning. The job-status parser (`parseWarnings` in `jobs/types.ts`) demands exactly four keys and one recognised code (`CHAMPION_PAGE_CAP_EXCEEDED`) today, and T6 keeps that strictness, so any new warning makes the whole job status "invalid". L09, K10 and W5-C also plan new warnings.
5. **The plan has J06 after J01-C. It is the other way round.** J01-C's migration writes `memberFields` into layout documents. The renderer and schema (J06-MR1) must be live before that migration runs.
6. **K11 needs T2's code.** K11 reuses `resolveDeckSlideOrder`, which T3 deletes. T2 keeps a frozen copy; K11 must copy from T2's module.
7. **N09 does not fix the Showrunner page.** `showrunner/page.tsx` passes the latest `MeetingBuild` date into `GenerateDeckPanel`, which locks the date (`lockedMeetingDate ?? default`). The plan fixes only the default, so `showrunner/page.tsx` must be edited too.
8. **A third Generate and Download exists that T5 does not mention:** `PptDownloadHeaderButton` mounted in `layout/Header.tsx`, on every page.
9. **F02 edits one status card, not two.** `AutofetchStatusCard.tsx` is exported but rendered nowhere. Only `FetchStatusCard.tsx` shows "Next scheduled fetch".
10. **Merge throughput is the real one-day limit.** `deploy-next` runs in `resource_group: bni-release`: one deploy at a time, about 25-30 minutes each. 86 code MRs cannot each deploy staging in one day. Section 8.

**Top 5 trap files** (ranked by merge-conflict exposure: pairs of MRs, from different tasks, that edit the file with no HARD order between them; the number in brackets is how many tasks edit it): `prisma/schema.prisma` (13 tasks), `{AR}` (11 tasks), `{D}slide-manager/page.tsx` (7 tasks), `{L}LayoutsEditor.tsx` (7 tasks), `src/components/ppt/GenerateDeckPanel.tsx` (6 tasks). Next: `chapter-theme-payload.ts`, `managed-layout-catalog.ts`, `{A}slide-definitions/[slideId]/route.ts`. `rules-based.ts` and `templates_weekly.py` have five tasks each. `slide_templates.py` has only three nodes. Section 3.


---

## 1. Task table (59 tasks)

One row per plan task. **MRs** lists the MR nodes used in sections 2 to 6. **Migration** says whether the task adds a Prisma migration. **Stack**: Node (app, API, browser), Python (`ppt-service`), worker (`worker/`), script. **Data / production step**: anything that touches real data or needs a person with production access. Exact file lists are in 1b.

| # | ID | Ph | Title | Size | MRs | Migration | Stack | Data / production step |
|---|---|---|---|---|---|---|---|---|
| 1 | F02 | 1 | F02 + F01. Meeting-day ramp for every fetch schedule; verify the 21:30 R&T lock | S-M | F02 | YES (data + default) | Node, worker | Migration UPDATEs every BniFetchSchedule row (flag=true, nextScheduledAt=NULL). Owner runs read-only prod SELECTs before and after. Deploy freeze Tue 13 Oct 20:00 IST until the 21:30 lock completes. Watch the lock live. |
| 2 | N01 | 1 | N01. One bad slide must not stop the deck (3 MRs: !374 merge, app accepts new fields, renderer isolates) | L (B1 S, B2 M, B3 L) | N01.1, N01.2, N01.3 | no | Node, Python | - |
| 3 | N02 | 1 | N02. One download, no automatic download | M | N02 | no | Node | - |
| 4 | N09 | 1 | N09. Wednesday-morning date default | S | N09 | no | Node | Must be in production before Wed 14 Oct morning. Owner decides the roll-over time (default 00:00 local). |
| 5 | K01 | 1 | K01. New slides missing from the deck: say which and why | M | K01 | no | Node, Python | Read-only SELECT on PptSequence (prod) to see whether any chapter has a default saved deck. |
| 6 | K03 | 1 | K03. 'No role linked' shown wrongly (merge open MR !373) | S | K03 | no | Node | - |
| 7 | M08 | 1 | M08. Weekly/R&T timers in every slide order (check first) | S (check) | M08 | no | Python | - |
| 8 | L04 | 1 | L04. Display Category in the deck (check first) | S-M | L04 | no | Node | - |
| 9 | L05 | 1 | L05. Joining year from the joining date (blocked on owner) | S | L05 | no | Node | Owner must say which slide and what words. |
| 10 | L06 | 1 | L06. Birthdays from form data | S | L06 | no | Node | - |
| 11 | L11 | 1 | L11. Renewals boxes (check first) | S (check) | L11 | no | Python | - |
| 12 | L12 | 1 | L12. Total Annual Investment title overlaps the cards | S | L12 | no | Python | - |
| 13 | L15 | 1 | L15. Slide-specific visual fixes (one sweep) | M | L15 | no | Python | - |
| 14 | I02 | 1 | I02-basic. Hand-added members are not switched off by the BNI fetch | M | I02 | YES (additive column) | Node | Production UPDATE of Member.waitingForBni = true for Deepak (and any other named person), run by a person with production write access. Same on staging. |
| 15 | H01-H04 | 1 | H01-H04, PPT side. A verification gate, no code | - | H01 | no | none | - |
| 16 | T1 | 2 | T1. Deck comparison tool and baseline routine | S | T1 | no | Python | - |
| 17 | T2 | 2 | T2. Saved decks: backup table, planner, retire script (K09) | M | T2 | YES (new table) | Node, script | Run retire-saved-decks --apply on staging, then on production (writes SlideDefinition displayOrder/isEnabled, backup row first). Prod dry-run SQL (Appendix A) first. Owner decides any NEEDS_DECISION chapter. |
| 18 | T3 | 2 | T3. Generation reads the live Slide Manager order; remove saved decks (K09, K01) | M | T3.C, T3.C2 | YES T3.C2 (DROP) | Node, Prisma | [T3.C] Needs T2 --apply on staging and production first (release order). Plan list of mocks to clean is incomplete: 5 more auto-generate tests mock pptSequence. [T3.C2] Only after SlideOrderMigrationBackup holds a row for every chapter that had a deck. One full release after C. |
| 19 | T4 | 2 | T4. Server-side deck result, ZIP name, retention (N02, W6) | M | T4 | YES (new table) | Node, config | Config change: PPT_JOB_RETENTION_SECONDS=259200, PPT_JOB_MAX_READY=30 (needs a ZIP-size measure on staging). |
| 20 | T5 | 2 | T5. Showrunner: one Generate, one persistent Download | L | T5 | no | Node | - |
| 21 | T6 | 2 | T6. Warnings that stay: omitted slides, skipped media, unseated members | L | T6.F, T6.G | no | Node, Python | - |
| 22 | T7 | 2 | T7. Readiness checks with fix links | L | T7.H, T7.I | no | Node | - |
| 23 | T8 | 2 | T8. Slide Manager errors are never silent | M | T8 | no | Node | - |
| 24 | T9 | 2 | T9. One home: members per slide, chapter-wide (J05) | M | T9 | no | Node | - |
| 25 | T10 | 2 | T10. One home: what shows under member names (J06) | M | T10 | no | Node | - |
| 26 | T11 | 2 | T11. One home: a slide's layout (J01, J04, K09) | M | T11 | no | Node | - |
| 27 | T12 | 2 | T12. One approval gate (C02, H01) | M | T12 | YES (additive column) | Node | Script shared with T13 adds /profile-reviews to existing Showrunner logins (staging, then prod). Needs H01 merged (external MR). |
| 28 | T13 | 2 | T13. Showrunner permission model (C01, C02) | M | T13 | no | Node | Run add-showrunner-pages --apply on staging, then prod. Owner must confirm the Showrunner reading before merge next->main (not before merge to next). About 16 existing tests assert roles.manage and need edits. |
| 29 | T14 | 2 | T14. Central Global and India stats with a chapter override (N03, N04) | L | T14.P, T14.Q | YES T14.P (nullable column) | Node | [T14.P] Super Admin enters the official numbers (human). [T14.Q] Run mark-stats-overrides --apply on prod (sets statsOverride true on every chapter slide with stats). |
| 30 | P3-00 | 3 | P3-00. Baselines, deck-diff and geometry tools | M | P3-00 | no | Python | Staging read-only SQL (8 queries) and 3 baseline decks (Theme A, Theme B, active) generated from the CURRENT next, before other MRs merge. Duplicate of T1. |
| 31 | J01 | 3 | J01. Live layout links, migration, retire Apply (4 MRs) | L | J01.A, J01.B, J01.C, J01.D | YES J01.A (3 new tables) | Node, script, Prisma | [J01.B] migrate-live-layouts --apply per chapter: staging, then each production chapter, smallest first, Kronos last. Rollback rehearsal on staging. Creates MasterLayout rows. [J01.C] Apply member-settings migration per chapter (batch kind MEMBER_SETTINGS); conflicts report to owner. |
| 32 | J04 | 3 | J04. Layout library and naming (2 MRs) | M | J04.1, J04.2 | no | Node, script | [J04.1] rename-legacy-layouts --apply on production (MasterLayout.name, ids kept). Owner glances at the old->new table first. |
| 33 | J01-S | 3 | J01-S. Explicit Save with affected-slide count, persistent Undo, history (2 MRs) | L | J01S.1, J01S.2 | no | Node | - |
| 34 | J05 | 3 | J05. Single vs multi, chapter-wide (2 MRs) | L | J05.1, J05.2 | no | Node | - |
| 35 | J06 | 3 | J06. Fields under photos (2 MRs) | M | J06.1, J06.2 | no | Node, Python | - |
| 36 | L01-L03 | 3 | L01-L03. Fixed positions and sizes for 1-8 members, from theme data (3 MRs) | L | L01.1, L01.2, L01.3 | no | Node, Python | - |
| 37 | W2-PREVIEW | 3 | W2-PREVIEW. Real-data preview in the Layouts page | M | W2P | no | Node, Python | - |
| 38 | J07 | 3 | J07. Video layouts clear of header and footer | S/M | J07 | no | Node, Python | - |
| 39 | L07 | 3 | L07. Champions of the Month (characterisation tests) | S | L07 | no | Node | - |
| 40 | L08 | 3 | L08. Even distribution across slides | S | L08 | no | Node | - |
| 41 | L09 | 3 | L09. Clubs and Recognition slides | M | L09 | no | Node | Cause may be data (F07 sponsor import failing since 4 Oct), not code. |
| 42 | L10 | 3 | L10. Sorting: A-Z, Z-A, custom (backend) | M | L10 | no | Node | - |
| 43 | M01 | 3 | M01. Weekly and R&T layouts and timers | M | M01 | no | Node, Python | - |
| 44 | M02-M04 | 3 | M02-M04. Weekly/R&T media | M | M02 | no | Python | - |
| 45 | J02-J03-J08 | 3 | J02/J03/J08. Theme drafts, Use this theme, Themes screen (4 MRs) | L | J02.1, J02.2, J02.3, J02.4 | YES J02.1 (cols + 1 table) | Node, Prisma | [J02.4] List chapters on a non-CUSTOM pptLayoutOption in the release note. |
| 46 | J09 | 3 | J09. LT20 look rules in theme data, More options (2 MRs) | L | J09.1, J09.2 | no | Node, Python | [J09.1] Script copies the two special title sizes into the LT20 preset's sizeOverrides (production data step). |
| 47 | J13 | 3 | J13. One public logo per theme (2 MRs) | M | J13.1, J13.2 | YES J13.1 (nullable column) | Node, script, Prisma | [J13.2] seed-public-logo --apply on production: creates LayoutAsset for the Kronos logo, sets it on the LT20 and LT19 presets. |
| 48 | M05 | 3 | M05. Status border thickness and optional colours (2 MRs) | M | M05.1, M05.2 | no | Node, Python | - |
| 49 | J10 | 3 | J10. Default slides and layouts for every chapter (2 MRs) | M | J10.1, J10.2 | no | Node, script | [J10.1] Owner approves the inventory sheet (blocker B1). |
| 50 | K04 | 3 | K04. Slide copies follow the original (3 MRs) | L | K04.1, K04.2, K04.3 | YES K04.1 (3 nullable cols + index) | Node, script, Prisma | [K04.2] convert-clones-to-linked --apply per chapter on production (rewrites existing '(Copy)' slides, deletes their mapping rows; batch kept). |
| 51 | K05-K06 | 3 | K05/K06. One editor for every non-copy slide (3 MRs) | L | K05.1, K05.2, K05.3 | YES K05.1 (new table) | Node, Prisma | - |
| 52 | K10 | 3 | K10. Welcome photo | S | K10 | no | Node, Python | - |
| 53 | K11 | 3 | K11. Sections follow the meeting flow (migration) | M | K11 | no | Node, script | Owner names the 'most recent good deck' (B2) and approves the merge map. migrate-sections --apply per production chapter. Reuses resolveDeckSlideOrder logic that T3 deletes (copy it from T2's saved-deck-migration.ts). |
| 54 | W5-A | 3 | W5-A. Effective seating: append unseated, drop departed | M | W5A | no | Node | - |
| 55 | W5-B | 3 | W5-B. Publish separate from Generate: status, Undo, history | M | W5B | YES (nullable column) | Node, Prisma | - |
| 56 | I03 | 3 | I03. Remove the unused Power team marker | S | I03 | no | Node | - |
| 57 | W5-C | 3 | W5-C. Extras on Seating, calculated spacing (M07) (3 MRs) | L | W5C.1, W5C.2, W5C.3 | no | Node, Python | - |
| 58 | W5-D | 3 | W5-D. Numbered Weekly and R&T order list | M | W5D | no | Node | - |
| 59 | X1 | 3 | X1. LT21 rehearsal (exit test) | M | X1 | no | Python, Playwright | Human rehearsal on staging by a Chapter Admin and a Showrunner. No deploy during it. |

### 1b. Exact files per MR node

EDIT = existing file changed (or deleted, marked *del*). CREATE = new file. Existing **test** files that are edited are listed too, because they are a second source of conflicts; brand-new test files are only counted (they cannot collide). Edits marked *cond.* depend on a staging check the plan runs first. **Notes** record plan gaps found in code.

| Node | Task | EDIT | CREATE | Notes |
|---|---|---|---|---|
| F02 | F02 | `prisma/schema.prisma`, `src/lib/bni-automation/commands.ts`, `worker/src/queue/scheduler.ts`, `{A}bni-fetch/status/route.ts`, `src/components/bni-automation/FetchStatusCard.tsx` ; tests: `src/lib/bni-automation/__tests__/commands.test.ts`, `{A}bni-fetch/status/__tests__/route.test.ts`, `worker/src/__tests__/scheduler-rt-lock-tick.test.ts` | `prisma/migrations/20261009120000_meeting_day_scheduling_for_all/migration.sql`, `src/lib/bni-automation/planned-fetches.ts` ; +3 new test files | - |
| N01.1 | N01 | `{S}slide_templates.py`, `{A}slide-definitions/[slideId]/route.ts`, `src/app/api/ppt/preview-slide/[slideKey]/route.ts`, `{P}chapter-layout-injection.ts` ; tests: `{S}tests/test_linked_layout.py`, `{A}slide-definitions/[slideId]/__tests__/authorization.test.ts`, `src/app/api/ppt/preview-slide/[slideKey]/__tests__/route.test.ts`, `{P}__tests__/chapter-layout-injection.test.ts` | `{P}layout-compat.ts` ; +1 new test file | Already built; rebase only. Verified: none of its 10 files changed on next since its base. |
| N01.2 | N01 | `{P}jobs/types.ts`, `src/hooks/usePptGenerationJob.ts`, `src/components/ppt/GenerateDeckPanel.tsx`, `src/components/ppt/PptDownloadHeaderButton.tsx`, `src/components/showrunner/MeetingBuildPanel.tsx` ; tests: `{P}jobs/__tests__/client.test.ts`, `src/components/ppt/GenerateDeckPanel.test.tsx`, `src/components/ppt/__tests__/PptDownloadHeaderButton.test.tsx` | - | - |
| N01.3 | N01 | `{S}slide_templates.py`, `{S}full_generation.py`, `{S}ppt_jobs/models.py`, `{S}ppt_jobs/manager.py`, `{S}ppt_jobs/routes.py`, `{AR}` ; tests: `{S}tests/test_ppt_job_manager.py`, `{S}tests/test_ppt_job_store.py` | +1 new test file | - |
| N02 | N02 | `src/hooks/usePptGenerationJob.ts`, `src/components/ppt/GenerateDeckPanel.tsx`, `src/components/ppt/PptDownloadHeaderButton.tsx` ; tests: `src/hooks/usePptGenerationJob.test.ts`, `src/components/ppt/GenerateDeckPanel.test.tsx`, `src/components/ppt/__tests__/PptDownloadHeaderButton.test.tsx` | - | - |
| N09 | N09 | `src/components/ppt/GenerateDeckPanel.tsx`, `src/components/ppt/PptDownloadHeaderButton.tsx`, `src/lib/showrunner/meeting-data.ts`, `{D}showrunner/page.tsx` ; tests: `{D}showrunner/page.test.tsx`, `src/components/ppt/GenerateDeckPanel.test.tsx`, `src/lib/showrunner/__tests__/meeting-data.test.ts` | `{P}default-meeting-date.ts` ; +1 new test file | PLAN GAP (verified in code): showrunner/page.tsx passes meetingDate={latest MeetingBuild date} into GenerateDeckPanel, which LOCKS the date (lockedMeetingDate ?? default). The plan's fix changes only the default, so the Showrunner page still uses a stale build date when one exists. showrunner/page.tsx must be edited too. |
| K01 | K01 | `{AR}`, `{S}ppt_jobs/manager.py` ; tests: `src/app/api/ppt/auto-generate/__tests__/route-job-submission.test.ts` | - | Part (a) 'ignore default saved deck' is deleted outright by T3. Only part (b) pre_omitted_slides is real new work. |
| K03 | K03 | `{D}assignments/page.tsx`, `{D}slide-manager/page.tsx`, `{D}slide-manager/resolveSlideRangeDisplay.ts`, `{A}role-definitions/route.ts`, `src/app/api/ppt/slide-health/route.ts`, `src/components/slide-manager/AddSlideDialog.tsx`, `src/components/slide-manager/AddSlideStep2Form.tsx`, `src/hooks/useRoleDefinitions.ts` ; tests: `{D}assignments/page.test.tsx`, `{D}slide-manager/__tests__/r10-add-slide-step1-cards.test.tsx`, `src/app/api/ppt/slide-health/route.test.ts`, `src/hooks/__tests__/useRoleDefinitions.test.tsx`, `tests/unit/resolve-slide-range-display.test.mjs` | `{P}slide-role-links.ts` ; +2 new test files | Already built; rebase only. Verified: none of its 16 files changed on next since its base. |
| M08 | M08 | `{S}templates_weekly.py` *cond.* | +1 new test file | Plan found no defect; a regression test only. A fix, if any, lands in templates_weekly.py (unknown until the staging check). |
| L04 | L04 | `{P}types.ts` *cond.* | +1 new test file | Conditional fix in src/lib/ppt/types.ts (champions_auto branch). Real gate is H01 data, not code. |
| L05 | L05 | `{P}types.ts` | +1 new test file | - |
| L06 | L06 | `{P}generators/birthdays.mjs` ; tests: `tests/unit/birthday-generator.test.mjs` | - | - |
| L11 | L11 | `{S}templates_misc.py` *cond.* ; tests: `{S}tests/test_r6_renewal_columns.py` | - | Conditional fix in ppt-service/templates_misc.py. Plan says fix already exists. |
| L12 | L12 | `{S}templates_misc.py` ; tests: `{S}tests/test_investment_card_headers.py` | - | Edit is conditional on the measure. Hypothesis only. |
| L15 | L15 | `{S}templates_misc.py`, `{S}templates_content.py`, `{S}theme.py` *cond.* | - | File list unknown until the sweep; only 'still there' rows are fixed. Welcome (templates_content.py) and the investment/renewal slides (templates_misc.py) are the likely files. |
| I02 | I02 | `prisma/schema.prisma`, `src/app/api/internal/bni-fetch/submit/route.ts`, `{A}members/route.ts` ; tests: `src/app/api/internal/bni-fetch/submit/__tests__/route.test.ts` | `prisma/migrations/<ts>_member_waiting_for_bni/migration.sql`, `src/lib/import/roster-sync.ts` ; +1 new test file | - |
| H01 | H01-H04 | - | - | Gates only verification of L04 and L06. The H01 code is another team's MR and edits A/profile-submissions/[id]/route.ts, which T12 also edits. |
| T1 | T1 | - | `{S}scripts/diff_deck_zips.py` ; +1 new test file | Duplicate of P3-00 deck_diff.py. Build one tool, not two. |
| T2 | T2 | `prisma/schema.prisma` | `prisma/migrations/<ts>_slide_order_migration_backup/migration.sql`, `{P}saved-deck-migration.ts`, `scripts/ppt/retire-saved-decks.ts` ; +2 new test files | - |
| T3.C | T3 | `{AR}`, `src/components/ppt/GenerateDeckPanel.tsx`, `src/hooks/usePptAutoGenerate.ts`, `{D}slide-manager/page.tsx`, `{D}slide-manager/SequencesPanel.tsx` *del*, `src/hooks/usePptSequences.ts` *del*, `{A}ppt-sequences/route.ts` *del*, `{A}ppt-sequences/[sequenceId]/route.ts` *del*, `{P}apply-ppt-sequence.ts` *del* ; tests: `src/hooks/usePptAutoGenerate.test.ts`, `src/components/ppt/GenerateDeckPanel.test.tsx`, `{D}slide-manager/__tests__/sequences-panel.test.tsx` *del*, `src/hooks/usePptSequences.test.tsx` *del*, `{A}ppt-sequences/__tests__/route.test.ts` *del*, `{A}ppt-sequences/[sequenceId]/__tests__/route.test.ts` *del*, `{P}__tests__/apply-ppt-sequence.test.ts` *del*, `src/app/api/ppt/auto-generate/__tests__/route-sequence.test.ts` *del*, `src/app/api/ppt/auto-generate/__tests__/route-chapter-theme.test.ts`, `src/app/api/ppt/auto-generate/__tests__/route-deck-cutoff.test.ts`, `src/app/api/ppt/auto-generate/__tests__/route-deck-type.test.ts`, `src/app/api/ppt/auto-generate/__tests__/route-job-submission.test.ts`, `src/app/api/ppt/auto-generate/__tests__/route-referral-past-month.test.ts` | +1 new test file | - |
| T3.C2 | T3 | `prisma/schema.prisma` | `prisma/migrations/<ts>_drop_ppt_sequence/migration.sql` | - |
| T4 | T4 | `{AR}`, `src/app/api/ppt/auto-generate/cutoff.ts`, `docker-compose.prod.yml`, `docker-compose.yml`, `.env.example`, `prisma/schema.prisma` | `prisma/migrations/<ts>_ppt_deck_result/migration.sql`, `{A}ppt/deck-result/route.ts`, `{P}deck-result.ts` ; +4 new test files | Plan says 'needs T3' only because of route.ts. The table, GET route, file-name builder and compose config touch none of T3's files. |
| T5 | T5 | `{D}showrunner/page.tsx`, `{D}slide-manager/page.tsx`, `src/hooks/useShowrunner.ts`, `src/lib/validations/showrunner.ts`, `src/components/ppt/GenerateDeckPanel.tsx` *del*, `src/components/showrunner/MeetingBuildPanel.tsx` *del*, `{A}meeting-builds/route.ts`, `{A}meeting-builds/[buildId]/route.ts` ; tests: `{D}showrunner/page.test.tsx`, `src/components/ppt/GenerateDeckPanel.test.tsx` *del*, `src/components/showrunner/MeetingBuildPanel.test.tsx` *del*, `{A}meeting-builds/__tests__/routes.test.ts` | `src/components/showrunner/GenerateDeckCard.tsx`, `src/hooks/useDeckResult.ts` ; +1 new test file | Deletes GenerateDeckPanel + MeetingBuildPanel (listed as edits). Plan does not mention the third Generate: src/components/ppt/PptDownloadHeaderButton.tsx in layout/Header.tsx. |
| T6.F | T6 | `{P}jobs/types.ts`, `{S}ppt_jobs/models.py`, `{S}ppt_jobs/store.py`, `{S}ppt_jobs/assets.py`, `{P}build-chapter-generated-slides.ts`, `{AR}` | +4 new test files | - |
| T6.G | T6 | `src/components/showrunner/GenerateDeckCard.tsx` | `src/components/showrunner/OmittedSlidesManifest.tsx` ; +1 new test file | - |
| T7.H | T7 | - | `{P}readiness.ts`, `{A}ppt/readiness/route.ts`, `src/lib/bni-automation/rt-lock-status.ts` ; +2 new test files | - |
| T7.I | T7 | `{D}showrunner/page.tsx` | `src/components/showrunner/ReadinessChecks.tsx` ; +1 new test file | - |
| T8 | T8 | `{D}slide-manager/page.tsx`, `src/components/slide-manager/AddSlideDialog.tsx`, `src/hooks/useSlideDefinitions.ts` | `src/components/ui/status-list.tsx`, `src/lib/ui/pending-saves.ts` ; +4 new test files | - |
| T9 | T9 | `{P}generators/designation-core.mjs`, `{P}designation-slide-count.mjs`, `{P}slide-numbering.ts`, `{P}slide-numbering.mjs`, `{P}draft-role-mapping-preview.ts`, `{P}new-role-template-preview.ts`, `{D}assignments/page.tsx`, `src/components/roles/RoleDefinitionDialog.tsx`, `{D}slide-rules/page.tsx`, `src/components/settings/ChapterPPTDefaultsTab.tsx`, `{A}settings/route.ts`, `src/lib/roles/role-definition-mutations.ts`, `{L}LayoutsEditor.tsx` ; tests: `tests/unit/designation-core.test.mjs`, `tests/unit/designation-slide-count.test.mjs` | `{P}member-grouping.ts`, `scripts/ppt/report-capacity-conflicts.ts` ; +2 new test files | draft-role-mapping-preview.ts and new-role-template-preview.ts also read maxPerSlide (found in code); plan only names numbering and slide-count. Overlaps J05 almost entirely. |
| T10 | T10 | `{D}assignments/page.tsx`, `src/components/roles/RoleDefinitionDialog.tsx`, `{D}slide-rules/page.tsx`, `{A}role-definitions/[roleId]/route.ts`, `src/components/roles/DisplayModeSelect.tsx` *del?*, `{P}generators/designation-core.mjs` ; tests: `src/components/roles/__tests__/RoleDefinitionDialog.test.tsx` | +2 new test files | Overlaps J01.D (same three UI places) and J06. |
| T11 | T11 | `{A}slide-definitions/[slideId]/route.ts`, `{A}slide-definitions/target-layout/route.ts`, `{D}slide-manager/page.tsx`, `src/components/settings/PptLayoutOptionCard.tsx`, `{D}settings/page.tsx`, `{L}LayoutsEditor.tsx` | `{P}assign-layout-to-slides.ts` ; +3 new test files | The 422 guard already exists in MR !374. The shared function is deleted by J01.D (Apply retired). Overlaps K05.1 (forSlide filter) and J02.4 (Settings card). |
| T12 | T12 | `prisma/schema.prisma`, `{A}profile-submissions/[id]/route.ts`, `{A}profile-submissions/route.ts`, `src/components/roles/ProfileReviewPermissionCard.tsx`, `src/components/roles/role-page-options.ts`, `{D}profile-reviews/[id]/SubmissionReview.tsx`, `{D}profile-reviews/page.tsx` | `prisma/migrations/<ts>_profile_submission_reviewed_own/migration.sql`, `src/lib/authorization/profile-review-access.ts` ; +1 new test file | - |
| T13 | T13 | `src/lib/authorization/chapter-action.ts`, `src/lib/authorization/chapter-module-action.ts`, `{A}designations/route.ts`, `{A}role-definitions/route.ts`, `{A}role-definitions/[roleId]/route.ts`, `{A}role-definitions/[roleId]/slide-mappings/route.ts`, `{A}role-definitions/reorder/route.ts`, `{A}role-definitions/seed-missing/route.ts`, `{P}role-slide-links-route.ts`, `{P}role-slide-mapping-service.ts`, `src/lib/roles/role-definition-mutations.ts`, `src/app/api/ppt/preview-slide/[slideKey]/route.ts`, `src/components/roles/role-page-options.ts` | `scripts/ppt/add-showrunner-pages.ts` ; +4 new test files | - |
| T14.P | T14 | `prisma/schema.prisma`, `src/lib/authorization/chapter-action.ts`, `src/app/admin/global-settings/page.tsx` | `prisma/migrations/<ts>_platform_deck_stats/migration.sql`, `src/app/api/admin/deck-stats/route.ts`, `{P}stat-icons.ts` ; +2 new test files | - |
| T14.Q | T14 | `{P}build-chapter-generated-slides.ts`, `{D}slide-manager/fields/StatListField.tsx` | `scripts/ppt/mark-stats-overrides.ts` ; +2 new test files | - |
| P3-00 | P3-00 | - | `{S}scripts/deck_diff.py`, `{S}geometry_checks.py` ; +3 new test files | - |
| J01.A | J01 | `prisma/schema.prisma`, `{P}chapter-layout-injection.ts`, `{AR}`, `src/app/api/ppt/generate-bundle/route.ts`, `src/app/api/ppt/preview-slide/[slideKey]/route.ts`, `{A}slide-definitions/target-layout/route.ts`, `{A}slide-definitions/[slideId]/route.ts`, `{A}slide-definitions/[slideId]/clone/route.ts`, `src/lib/seedRoleDefaults.ts`, `{ML}[id]/route.ts` ; tests: `{P}__tests__/chapter-layout-injection.test.ts` | `prisma/migrations/<ts>_slide_master_live_links/migration.sql` ; +2 new test files | Emits a LAYOUT_LINK_BROKEN warning: the job-warning parser rejects unknown codes today (T6 decision), so the code must be registered in the warnings contract first. |
| J01.B | J01 | `src/lib/seedRoleDefaults.ts`, `{L}LayoutsEditor.tsx` | `{P}live-layout-migration.ts`, `src/lib/json-equal.ts`, `scripts/ppt/migrate-live-layouts.ts`, `{A}layout-migration/route.ts`, `{A}layout-migration/resolve/route.ts` ; +2 new test files | - |
| J01.C | J01 | `{P}master-layout.ts` | `{P}member-slides-settings.ts` ; +1 new test file | Planner is migration-only. The two settings keys are what J05/J06 need; they can be defined by J05/J06 themselves. |
| J01.D | J01 | `{L}LayoutsEditor.tsx`, `{A}slide-definitions/target-layout/route.ts`, `{A}active-layout/route.ts`, `src/components/roles/RoleDefinitionDialog.tsx`, `{D}assignments/page.tsx`, `{D}slide-rules/page.tsx`, `src/components/settings/ChapterPPTDefaultsTab.tsx`, `{L}components/EditorRightRail.tsx`, `{L}components/ApplyLayoutDialog.tsx` *del*, `{L}components/SlideTargetDropdown.tsx` *del*, `{L}hooks/useTargetLayout.ts` *del*, `{L}hooks/useApplyActiveLayout.ts` *del* | +1 new test file | Per-role control removal duplicates T9/T10 ('if Phase 2 already removed them, skip'). |
| J04.1 | J04 | `{P}layout-defaults.ts`, `{P}managed-starter-layouts.ts`, `{ML}route.ts`, `{P}managed-layout-catalog.ts` | `scripts/ppt/rename-legacy-layouts.ts` ; +1 new test file | - |
| J04.2 | J04 | `{L}components/EditorLeftRail.tsx`, `{L}LayoutsEditor.tsx`, `{L}components/NewLayoutDialog.tsx`, `{P}managed-layout-catalog.ts` | +1 new test file | - |
| J01S.1 | J01-S | `{ML}[id]/route.ts`, `{P}managed-layout-publication.ts` | `{ML}[id]/impact/route.ts`, `{ML}[id]/undo/route.ts`, `{ML}[id]/revisions/route.ts`, `{ML}[id]/revisions/restore/route.ts` ; +2 new test files | - |
| J01S.2 | J01-S | `{L}LayoutsEditor.tsx`, `{L}hooks/useLayoutLibrary.ts` ; tests: `{L}__tests__/LayoutSession.save.test.tsx` | +1 new test file | - |
| J05.1 | J05 | `{P}generators/designation-core.mjs`, `{P}designation-slide-count.mjs`, `{P}slide-numbering.ts`, `{P}slide-numbering.mjs`, `src/app/api/ppt/slide-health/route.ts`, `{P}draft-role-mapping-preview.ts`, `{P}new-role-template-preview.ts`, `{A}settings/route.ts`, `{P}champion-pages.mjs` ; tests: `tests/unit/designation-core.test.mjs` | `{P}member-grouping.mjs`, `{P}member-grouping.ts` ; +2 new test files | Same model as T9 in different keys (T9: settings.maxPerSlide 1-8; J05: settings.memberSlides {grouping, multiCap 2-8}). |
| J05.2 | J05 | `{L}LayoutsEditor.tsx` | `{A}member-slides/route.ts`, `{A}member-slides/impact/route.ts`, `{L}components/GroupingControl.tsx` ; +2 new test files | - |
| J06.1 | J06 | `{P}master-layout.ts`, `{S}linked_layout.py`, `{P}types.ts`, `{S}reference_member_cards.py`, `{S}standard_people.py` | +2 new test files | - |
| J06.2 | J06 | `{L}components/EditorRightRail.tsx` | +1 new test file | - |
| L01.1 | L01-L03 | `{S}reference_member_cards.py`, `{S}theme_runtime.py`, `{P}chapter-theme-settings.ts`, `{P}chapter-theme-payload.ts`, `{S}standard_people.py` | +1 new test file | - |
| L01.2 | L01-L03 | `{S}slide_templates.py`, `{S}templates_person.py`, `{S}templates_sponsor_card.py`, `{S}templates_content.py`, `{S}templates_champions.py`, `{S}standard_people.py` | +1 new test file | - |
| L01.3 | L01-L03 | `{S}meeting_config.py`, `{P}slide-style-overrides.ts`, `{S}templates_person.py`, `{S}templates_sponsor_card.py` | - | Each fix only if the staging audit fails; one MR per slide family. |
| W2P | W2-PREVIEW | `{L}components/EditorRightRail.tsx` | `{ML}[id]/preview-set/route.ts`, `{P}layout-preview-set.ts`, `{L}components/PreviewStrip.tsx` ; +3 new test files | - |
| J07 | J07 | `{S}theme_keepout.py`, `{S}linked_layout.py`, `{P}managed-layout-catalog.ts` | +1 new test file | All edits conditional on the staging measurement (hypothesis). |
| L07 | L07 | tests: `tests/unit/champion-pages.test.mjs`, `{S}tests/test_r6_champion_company_case.py` | - | - |
| L08 | L08 | `{P}champion-pages.mjs` ; tests: `tests/unit/champion-pages.test.mjs`, `tests/unit/slide-numbering-champions-auto.test.mjs` | +1 new test file | Plan lists rules-based.ts as a hot file for L08, but the change is entirely in champion-pages.mjs. |
| L09 | L09 | `{P}generators/rules-based.ts`, `{P}rules-based-counts.ts` | +1 new test file | - |
| L10 | L10 | `{P}generators/designation-core.mjs`, `{P}generators/rules-based.ts`, `{P}champion-pages.mjs` ; tests: `tests/unit/designation-core.test.mjs` | `{P}member-sort.mjs` ; +2 new test files | The editor control ships inside K05/K06 MR-2. |
| M01 | M01 | `{P}member-card-layouts.ts`, `{P}managed-layout-catalog.ts`, `{P}chapter-theme-settings.ts`, `{P}chapter-theme-payload.ts`, `{S}theme_runtime.py`, `{S}templates_weekly.py`, `{S}templates_power_slot.py` | +2 new test files | - |
| M02 | M02-M04 | `{S}member_intro_media.py`, `{S}templates_weekly.py`, `{P}managed-layout-catalog.ts` | +3 new test files | - |
| J02.1 | J02-J03-J08 | `prisma/schema.prisma`, `{P}theme-presets.ts`, `{A}theme-presets/[presetId]/route.ts`, `{A}theme-presets/[presetId]/activate/route.ts`, `{A}theme-presets/route.ts`, `{A}theme/route.ts`, `{P}chapter-theme-payload.ts` | `prisma/migrations/<ts>_theme_drafts_versions/migration.sql`, `{A}theme-presets/[presetId]/draft/route.ts`, `{A}theme-presets/[presetId]/publish/route.ts`, `{A}theme-presets/[presetId]/switch-back/route.ts` ; +2 new test files | - |
| J02.2 | J02-J03-J08 | `{AR}`, `src/app/api/ppt/generate-bundle/route.ts`, `src/app/api/ppt/preview-slide/[slideKey]/route.ts`, `src/components/ppt/GenerateDeckPanel.tsx`, `{P}chapter-theme-payload.ts` | `{A}theme-presets/[presetId]/preview-set/route.ts` | Needs geometry_checks.py (P3-00). The picker edit targets GenerateDeckPanel, which T5 deletes; it must land in GenerateDeckCard instead. |
| J02.3 | J02-J03-J08 | `src/constants/routes.ts`, `{L}LayoutsEditor.tsx`, `{L}hooks/useChapterTheme.ts`, `{L}hooks/useThemePresetEditor.ts` | `{L}components/ThemesScreen.tsx`, `{L}components/ThemeCard.tsx`, `{L}components/ThemeStatusLine.tsx` ; +1 new test file | - |
| J02.4 | J02-J03-J08 | `{L}components/ThemeTab.tsx`, `{L}hooks/useChapterTheme.ts`, `{D}settings/page.tsx`, `src/components/settings/PptLayoutOptionCard.tsx` | - | - |
| J09.1 | J09 | `{P}chapter-theme-settings.ts`, `{P}chapter-theme-payload.ts`, `{S}theme_runtime.py`, `{S}theme_titles.py`, `{S}theme.py` | +1 new test file | - |
| J09.2 | J09 | `{L}components/ThemesScreen.tsx` | `{L}components/MoreOptions.tsx` ; +1 new test file | - |
| J13.1 | J13 | `prisma/schema.prisma`, `{P}theme-presets.ts`, `src/lib/chapter-public-logo.ts`, `src/app/meeting/[token]/page.tsx`, `src/app/profile/[token]/page.tsx`, `src/app/profile/[token]/[memberId]/page.tsx`, `src/app/public/[token]/layout.tsx`, `src/app/public/[token]/page.tsx` ; tests: `src/lib/__tests__/chapter-public-logo.test.ts` | `prisma/migrations/<ts>_theme_public_logo/migration.sql` | - |
| J13.2 | J13 | `{L}components/ThemesScreen.tsx` | `scripts/ppt/seed-public-logo.ts` | - |
| M05.1 | M05 | `{P}chapter-theme-settings.ts`, `{P}chapter-theme-payload.ts`, `{S}templates_weekly.py`, `{S}theme.py`, `{P}generators/rules-based.ts`, `{P}build-chapter-generated-slides.ts`, `{AR}` | +2 new test files | - |
| M05.2 | M05 | `{L}components/ThemesScreen.tsx` | - | - |
| J10.1 | J10 | - | `scripts/ppt/starter-inventory.ts` | - |
| J10.2 | J10 | `src/lib/seedRoleDefaults.ts`, `{P}managed-starter-layouts.ts`, `src/lib/ppt-slides.ts` | `{P}starter-inventory.ts` ; +2 new test files | - |
| K04.1 | K04 | `prisma/schema.prisma`, `{A}slide-definitions/[slideId]/clone/route.ts`, `{A}slide-definitions/[slideId]/route.ts`, `{P}chapter-layout-injection.ts`, `{AR}`, `src/app/api/ppt/preview-slide/[slideKey]/route.ts`, `{P}slide-numbering.ts`, `{P}slide-numbering.mjs`, `src/app/api/ppt/slide-health/route.ts` ; tests: `tests/unit/slide-numbering-includes-clones.test.mjs` | `prisma/migrations/<ts>_slide_copy_of/migration.sql`, `{P}copy-follows-original.mjs` ; +1 new test file | - |
| K04.2 | K04 | `{A}slide-definitions/[slideId]/route.ts` | `{A}slide-definitions/[slideId]/delete-all/route.ts`, `{A}slide-definitions/restore/route.ts`, `scripts/ppt/convert-clones-to-linked.ts` ; +1 new test file | - |
| K04.3 | K04 | `{D}slide-manager/page.tsx` | - | - |
| K05.1 | K05-K06 | `prisma/schema.prisma`, `{A}slide-definitions/[slideId]/route.ts`, `{ML}route.ts`, `{P}role-slide-mapping-service.ts` | `prisma/migrations/<ts>_slide_definition_revision/migration.sql`, `{A}slide-definitions/[slideId]/undo/route.ts`, `{A}slide-definitions/[slideId]/role/route.ts` ; +1 new test file | Compatibility guard duplicates MR !374 / T11 (and says 400 where T11 says 422). |
| K05.2 | K05-K06 | `{D}slide-manager/page.tsx`, `src/components/slide-manager/AddSlideDialog.tsx`, `src/hooks/useSlideDefinitions.ts` | `{D}slide-manager/SlideEditor.tsx` ; +1 new test file | Row actions and Add Slide error handling duplicate T8. |
| K05.3 | K05-K06 | `{D}slide-manager/page.tsx`, `{D}slide-manager/SlideContentPanel.tsx`, `{D}slide-manager/SlidePreviewPanel.tsx` | - | - |
| K10 | K10 | `{S}templates_content.py`, `{S}meeting_config.py`, `{P}generators/data-driven.ts`, `{P}welcome-date.ts`, `{AR}`, `{P}managed-layout-catalog.ts`, `{S}linked_layout.py` | +1 new test file | - |
| K11 | K11 | - | `src/lib/slide-manager/section-merge-map.ts`, `scripts/ppt/migrate-sections.ts` ; +3 new test files | - |
| W5A | W5-A | `{P}seating-members.ts`, `{D}seating/page.tsx` ; tests: `tests/unit/slide-numbering-uses-seating.test.mjs`, `{P}__tests__/rules-based-weekly-chapter-scope.test.ts` | `src/lib/seating/effective-order.ts` ; +2 new test files | Makes the 'unseated' warning (T6) and readiness check (T7 check 1) pointless. |
| W5B | W5-B | `prisma/schema.prisma`, `{A}seating/[orderId]/publish/route.ts`, `src/components/seating/HistoryPanel.tsx`, `{D}seating/page.tsx` | `prisma/migrations/<ts>_seating_order_source/migration.sql`, `{A}seating/undo-publish/route.ts`, `src/components/seating/PublishStatus.tsx` ; +1 new test file | - |
| I03 | I03 | `src/components/seating/SeatingChart.tsx`, `src/components/seating/SeatCell.tsx`, `{A}seating/power-team/route.ts`, `{A}seating/power-team/[memberId]/route.ts`, `{D}seating/page.tsx` | - | - |
| W5C.1 | W5-C | `{P}interleave-positions.mjs`, `{P}generators/rules-based.ts`, `{P}slide-numbering.ts`, `{P}slide-numbering.mjs`, `{A}settings/route.ts`, `{S}templates_weekly.py`, `{AR}` ; tests: `tests/unit/interleave-positions.test.mjs`, `tests/unit/rt-generator-fff-interleave.test.mjs` | - | - |
| W5C.2 | W5-C | `{D}seating/page.tsx` | `{D}seating/ExtrasPanel.tsx` ; +1 new test file | - |
| W5C.3 | W5-C | `{S}full_generation.py`, `{A}settings/route.ts` | - | Behind a chapter flag. |
| W5D | W5-D | `{P}generators/rules-based.ts`, `{D}seating/page.tsx` | `{P}member-runs.mjs`, `{A}seating/order-preview/route.ts`, `{D}seating/OrderList.tsx` ; +3 new test files | - |
| X1 | X1 | - | +2 new test files | - |

---

## 2. Dependencies

Edges are per MR node. **In plan?** says whether the plans state the edge themselves (Y) or whether I added it from reading the code (NEW). The plans' own ordering was written for one developer working top to bottom, so most of their "after X" lines are SOFT here.

### 2.1 The HARD graph at a glance

This is the graph agents should obey after the contract-first unblockers in section 7 (four HARD edges that the unblockers remove are listed in 2.2 and left out here). `OWNER` = a human decision. `H01` = an MR outside these plans.

```
N01.3   <- N01.2
K01     <- N01.3
L05     <- OWNER
T3.C    <- T2
T3.C2   <- T3.C
T5      <- N09, T4
T6.G    <- T5
T7.I    <- T5, T7.H
T11     <- N01.1
T12     <- H01
T13     <- OWNER
T14.Q   <- T14.P
J01.B   <- J01.A
J01.C   <- J01.A, J06.1
J01.D   <- J01.B
J04.1   <- J01.A
J04.2   <- J04.1
J01S.1  <- J01.A
J01S.2  <- J01S.1
J05.2   <- J05.1
J06.1   <- P3-00
J06.2   <- J06.1
L01.1   <- P3-00
L01.2   <- L01.1
J07     <- P3-00
J02.2   <- J02.1, P3-00
J02.3   <- J02.2
J02.4   <- J02.3
J09.2   <- J02.3, J09.1
J13.2   <- J02.3, J13.1
M05.2   <- J02.3, M05.1
J10.2   <- J01.A, J04.2, J05.2, J06.2, OWNER
K04.2   <- J01.A, K04.1
K04.3   <- K04.1, K04.2
K05.1   <- N01.1
K05.2   <- K05.1
K05.3   <- K05.2
K11     <- J01.A, OWNER, T2
W5C.1   <- M01
W5C.2   <- W5C.1
W5C.3   <- W5C.1
W5D     <- W5A, W5C.1
X1      <- J02.1, J02.2, J02.3, J09.1, J09.2, J13.1, J13.2, L01.1, L01.2, M05.1, M05.2, P3-00, T5

No HARD prerequisite (can start at once): F02, N01.1, N01.2, N02, N09, K03, M08, L04, L06, L11, L12, L15, I02, T1, T2, T4, T6.F, T7.H, T8, T9, T10, T14.P, P3-00, J01.A, J05.1, L01.3, W2P, L07, L08, L09, L10, M01, M02, J02.1, J09.1, J13.1, M05.1, J10.1, K04.1, K10, W5A, W5B, I03
```

### 2.2 HARD edges and why

| MR node | Must merge first | Type | In plan? | Why |
|---|---|---|---|---|
| N01.3 | N01.2 | contract | Y | App must accept the new status keys before ppt-service emits them, or every job status is rejected as invalid. Merge B2, deploy, then B3. (Code can be written in parallel.) |
| K01 | N01.3 | contract | Y | K01 appends to record.omitted_slides in manager.py, a field B3 creates. |
| L05 | OWNER | human | Y | Owner must name the slide and the wording. Code is blocked until then. |
| T3.C | T2 | data-order | Y | Chapters with a default saved deck must be migrated (--apply on staging, then production) before T3's code reaches them. T3 also deletes apply-ppt-sequence.ts, which T2 first copies. Code can merge to next in either order if staging has no default deck. |
| T3.C2 | T3.C | schema | Y | Cannot DROP a table the code still reads. Plan: one release later. |
| T5 | N09 | contract | Y | T5's card shows 'Meeting: Wed 14 Oct' from defaultMeetingDate(). Tiny helper; merge N09 first. |
| T5 | T4 | contract | Y | The card is driven by T4's GET deck-result (buildStatus, latestGood, canGenerate). |
| T6.F | N01.2 | contract (removable, section 7) | Y | Same parser (parseWarnings in jobs/types.ts). Fix by putting the union of all warning codes into B2/B3 up front (see section 7). |
| T6.F | N01.3 | contract (removable, section 7) | Y | Same Python models (JobWarning, JobRecord.from_dict). |
| T6.G | T5 | file | Y | Manifest sits inside GenerateDeckCard above Download. Becomes S if N01.2 builds the list as a stand-alone component. |
| T7.I | T5 | file | Y | T5 rewrites showrunner/page.tsx; T7.I adds a card to the new page. |
| T7.I | T7.H | contract | Y | Screen consumes the readiness route. |
| T11 | N01.1 | file | NEW | !374 already adds layout-compat.ts and the 422 guard in the same PUT lines T11 would write. |
| T12 | H01 | file | Y | H01's MR (outside these plans) edits profile-submissions/[id]/route.ts, the same file. |
| T13 | OWNER | human | Y | Showrunner reading must be confirmed before next -> main (release gate, not a merge gate for next). |
| T14.Q | T14.P | contract | Y | Q loads PlatformSettings.deckStats and uses the platform action. |
| J01.A | T6.F | contract (removable, section 7) | NEW | J01.A emits a LAYOUT_LINK_BROKEN warning; the job parser rejects unknown codes today. Becomes S if the warnings contract accepts it up front. |
| J01.B | J01.A | schema | Y | Tables and the liveLayouts switch. |
| J01.C | J01.A | schema | Y | LayoutMigrationBatch table. |
| J01.C | J06.1 | data-order | NEW | Plan has this backwards. J01.C's migration writes memberFields into layout documents, so the renderer/schema (J06.1) must be live first. |
| J01.D | J01.B | behaviour | Y | Cannot retire Apply while any chapter is on frozen snapshots; migration must be proven on staging. |
| J04.1 | J01.A | schema | Y | Rename script writes LayoutMigrationBatch. |
| J04.2 | J04.1 | contract | NEW | Library UI shows usedOnSlides from the new API field. |
| J01S.1 | J01.A | schema | Y | MasterLayoutRevision table. |
| J01S.2 | J01S.1 | contract | NEW | UI calls the new routes. |
| J05.2 | J05.1 | contract | NEW | Impact route and control use the same helper. |
| J06.1 | P3-00 | contract | NEW | Same tools (assert_photo_sizes). |
| J06.2 | J06.1 | contract | NEW | Editor controls write the new key. |
| L01.1 | P3-00 | contract | Y | Tests import ppt-service/tests/deck_geometry.py and geometry_checks.py. Merge the tools in the first hour. |
| L01.2 | L01.1 | contract | NEW | Uses derive_fixed_photo_sizes and the memberGrid setting. |
| J07 | P3-00 | contract | Y | Same tools. |
| J02.2 | J02.1 | contract | Y | useDraft option on resolveEffectiveChapterTheme. |
| J02.2 | P3-00 | contract | Y | preview-set checklist uses geometry_checks.py. |
| J02.2 | T5 | file (removable, section 7) | NEW | The theme picker lives in the Generate UI. T5 deletes GenerateDeckPanel; the picker must land in GenerateDeckCard. |
| J02.3 | J02.2 | contract | Y | Screen shows preview-set images and trial generation. |
| J02.4 | J02.3 | behaviour | Y | Old Save/confirm paths are removed only after the new screen exists. |
| J09.2 | J02.3 | contract | Y | 'More options' is a section of the Themes screen. |
| J09.2 | J09.1 | contract | NEW | UI edits the titleStyle setting. |
| J13.2 | J02.3 | contract | Y | Field lives in the Themes screen. |
| J13.2 | J13.1 | contract | NEW | Field + seed script use the column. |
| M05.2 | J02.3 | contract | Y | UI lives in the Themes screen. |
| M05.2 | M05.1 | contract | NEW | UI edits statusBorder. |
| J10.2 | J01.A | behaviour | NEW | New chapters start with liveLayouts true and masterLayoutId only. |
| J10.2 | J04.2 | behaviour | Y | Inventory encodes the layouts/library J04 defines. |
| J10.2 | J05.2 | behaviour | Y | Inventory sets memberSlides on new chapters. |
| J10.2 | J06.2 | behaviour | Y | Inventory field mix = J06's memberFields. |
| J10.2 | OWNER | human | Y | Owner approves the inventory sheet (blocker B1). |
| K04.2 | J01.A | schema | NEW | Writes LayoutMigrationBatch kinds SLIDE_DELETE and CLONES. |
| K04.2 | K04.1 | schema | NEW | copyOfSlideId column. |
| K04.3 | K04.1 | contract | NEW | Row UI needs copyOfSlideId in the API. |
| K04.3 | K04.2 | contract | NEW | Delete dialog uses the 409 list and delete-all route. |
| K05.1 | N01.1 | contract | NEW | Imports isLayoutCompatible from !374's layout-compat.ts. |
| K05.2 | K05.1 | contract | NEW | Editor uses revisions, undo, role and forSlide routes. |
| K05.3 | K05.2 | behaviour | NEW | Old controls are retired after the editor exists. |
| K11 | J01.A | schema | NEW | LayoutMigrationBatch kind SECTIONS. |
| K11 | OWNER | human | Y | Owner names the reference deck and approves the merge map before --apply. |
| K11 | T2 | contract | NEW | Reuse of resolveDeckSlideOrder insert-after-predecessor logic, which T3 deletes; T2's frozen copy is the only home. |
| W5C.1 | M01 | contract | Y | Weekly must draw FFF units and R&T must draw Power Slot units before extras can be 'Both'. |
| W5C.2 | W5C.1 | contract | NEW | Panel edits deckExtras settings. |
| W5C.3 | W5C.1 | contract | NEW | slide_ref unit builds on the extras list. |
| W5D | W5A | contract | Y | Order list calls loadEffectiveSeating. |
| W5D | W5C.1 | contract | Y | assembleMemberRuns includes deckExtras positions. |
| X1 | J02.1, J02.2, J02.3, J09.1*, J09.2, J13.1*, J13.2, L01.1, L01.2, M05.1*, M05.2, T5* | contract | mixed (* = NEW) | The LT21 rehearsal and synthetic-theme test exercise it. |
| X1 | P3-00 | contract | Y | Exit test uses the tools and the baseline decks. |

### 2.3 SOFT edges: what the plans imply, and why they are not needed

| MR node | Plan says after | Verdict | Why |
|---|---|---|---|
| N01.3 | N01.1 | Merge-order only. A cheap rebase; same agent or small MRs. | Both edit slide_templates.py (B1: lines 275-285; B3: wraps 236-324). Rebase only; B1 is an 8-line hunk. |
| N02 | N09 | Merge-order only. A cheap rebase; same agent or small MRs. | Plan says N09 first. Same three files as N01.2; one agent can do all three in any order. |
| K01 | N01.2 | Not needed. Plan-only ordering; nothing breaks if reversed. | Display only; B3 + route are enough to prove it. |
| L04 | H01 | Not needed. Plan-only ordering; nothing breaks if reversed. | H01 is a data gate for the evidence (approved profiles), not for the code or the unit test. |
| L06 | H01 | Not needed. Plan-only ordering; nothing breaks if reversed. | Same as L04. |
| L06 | N09 | Not needed. Plan-only ordering; nothing breaks if reversed. | No shared code. N09 only changes the default meeting date; L06's crop fix does not depend on it. |
| L12 | L11 | Merge-order only. A cheap rebase; same agent or small MRs. | Both may edit templates_misc.py. Same agent. |
| L15 | L12 | Merge-order only. A cheap rebase; same agent or small MRs. | L15 may edit templates_misc.py / templates_content.py. Same agent. |
| I02 | F02 | Not needed. Plan-only ordering; nothing breaks if reversed. | Plan says 'any time after task 1'. Separate migrations; no shared file except schema.prisma. |
| T2 | T1 | Not needed. Plan-only ordering; nothing breaks if reversed. | T1 is only a verification tool. Replace with P3-00's deck_diff.py; build one tool. |
| T4 | N09 | Not needed. Plan-only ordering; nothing breaks if reversed. | Comment only; T4 takes the date from the request. |
| T4 | T3.C | Merge-order only. A cheap rebase; same agent or small MRs. | Only T4's 'insert a row + 409' hunk touches route.ts. The new table, GET route, file-name builder and compose config touch none of T3's files. |
| T5 | N02 | Not needed. Plan-only ordering; nothing breaks if reversed. | T5's card never calls the auto-download path, so it does not need N02's hook change. |
| T5 | T3.C | Merge-order only. A cheap rebase; same agent or small MRs. | T5 deletes GenerateDeckPanel.tsx entirely, so T3's trim of it is thrown away. T3 can skip the panel edit. |
| T5 | T8 | Not needed. Plan-only ordering; nothing breaks if reversed. | Pending-saves guard; the plan itself leaves a TODO if T8 is late. |
| T6.F | T4 | Not needed. Plan-only ordering; nothing breaks if reversed. | Job record already carries warnings; T4 only copies them into its own table. |
| T6.G | T6.F | Not needed once the contract is agreed up front. | Component just renders whatever codes exist. |
| T7.H | K03 | Not needed. Plan-only ordering; nothing breaks if reversed. | Only affects false alarms in slide-health data. No shared code. |
| T7.H | T4 | Not needed. Plan-only ordering; nothing breaks if reversed. | 'Approvals since last build' can read Chapter.lastDeckNumbering.generatedAt; PptDeckResult is nicer, not needed. |
| T7.H | T6.F | Not needed. Plan-only ordering; nothing breaks if reversed. | Shared unseated-members list. Obsolete once W5-A appends unseated members. |
| T7.I | T6.G | Merge-order only. A cheap rebase; same agent or small MRs. | Both add to the result card area; agree the slots. |
| T8 | K03 | Merge-order only. A cheap rebase; same agent or small MRs. | Both edit slide-manager/page.tsx and AddSlideDialog.tsx. !373 is already built; merge it first. |
| T9 | T1 | Not needed. Plan-only ordering; nothing breaks if reversed. | Verification tool only. |
| T10 | T1 | Not needed. Plan-only ordering; nothing breaks if reversed. | Verification tool only. |
| T10 | T9 | Merge-order only. A cheap rebase; same agent or small MRs. | Same three UI files (assignments/page.tsx, RoleDefinitionDialog.tsx, slide-rules/page.tsx). |
| T11 | T1 | Not needed. Plan-only ordering; nothing breaks if reversed. | Verification tool only. |
| T12 | T13 | Merge-order only. A cheap rebase; same agent or small MRs. | Both add pages to role-page-options.ts; give it to T13 only. |
| T13 | K03 | Merge-order only. A cheap rebase; same agent or small MRs. | Both edit role-definitions/route.ts (one line). |
| T14.Q | T7.H | Not needed. Plan-only ordering; nothing breaks if reversed. | Readiness check 4 calls Q's resolver (a one-line wire-up in either order). |
| T14.Q | T8 | Not needed. Plan-only ordering; nothing breaks if reversed. | StatusList component for Saved/Failed; can import later. |
| P3-00 | N01.3 | Not needed. Plan-only ordering; nothing breaks if reversed. | Plan says 'depends on N01'. Baseline decks only need generation to work. |
| J01.A | N01.1 | Merge-order only. A cheap rebase; same agent or small MRs. | Same resolver region and preview-slide route. !374 merges first; rebase. |
| J01.A | T3.C | Not needed. Plan-only ordering; nothing breaks if reversed. | Plan says K09 first. The layout migration does not touch deck order. |
| J01S.2 | J01.D | Merge-order only. A cheap rebase; same agent or small MRs. | Both rewrite the LayoutsEditor.tsx toolbar (lines 1079-1170). |
| J05.1 | J01.C | Not needed. Plan-only ordering; nothing breaks if reversed. | Plan says J05 needs J01.C. J05 can define the memberSlides key itself; the key is inert until J01.C writes it. |
| J05.1 | K03 | Merge-order only. A cheap rebase; same agent or small MRs. | slide-health/route.ts. |
| J05.2 | J01.D | Merge-order only. A cheap rebase; same agent or small MRs. | LayoutsEditor.tsx. |
| J06.1 | L01.1 | Merge-order only. A cheap rebase; same agent or small MRs. | reference_member_cards.py, standard_people.py. |
| J06.2 | J04.2 | Not needed. Plan-only ordering; nothing breaks if reversed. | Plan lists J04, J01-S as prerequisites; editor placement only. |
| L01.2 | N01.3 | Merge-order only. A cheap rebase; same agent or small MRs. | slide_templates.py allow-list (_RECT_STANDARD_PERSON_TEMPLATES). |
| L01.3 | L01.2 | Merge-order only. A cheap rebase; same agent or small MRs. | Per-family fixes, only if the audit fails. |
| W2P | J01S.2 | Not needed. Plan-only ordering; nothing breaks if reversed. | Right rail placement only. |
| W2P | J06.1 | Not needed. Plan-only ordering; nothing breaks if reversed. | Preview works for any layout; the 'fields shown' line needs memberFields. |
| L07 | L08 | Merge-order only. A cheap rebase; same agent or small MRs. | Same test file tests/unit/champion-pages.test.mjs. One MR. |
| L09 | F07 | Not needed. Plan-only ordering; nothing breaks if reversed. | Code is tested with fake data; F07 only matters for staging evidence. |
| L10 | J05.1 | Merge-order only. A cheap rebase; same agent or small MRs. | designation-core.mjs. |
| L10 | L08 | Merge-order only. A cheap rebase; same agent or small MRs. | champion-pages.mjs. |
| L10 | L09 | Merge-order only. A cheap rebase; same agent or small MRs. | rules-based.ts. |
| M01 | J04.2 | Not needed. Plan-only ordering; nothing breaks if reversed. | Library group is catalog data only. |
| M02 | M01 | Merge-order only. A cheap rebase; same agent or small MRs. | templates_weekly.py. |
| M02 | P3-00 | Not needed. Plan-only ordering; nothing breaks if reversed. | Plan lists it; the three tests need no tool. |
| J09.1 | L01.1 | Merge-order only. A cheap rebase; same agent or small MRs. | chapter-theme-settings.ts, chapter-theme-payload.ts, theme_runtime.py. Solve with one contract-first MR. |
| J09.1 | M01 | Merge-order only. A cheap rebase; same agent or small MRs. | Same three files. |
| J09.1 | M05.1 | Merge-order only. A cheap rebase; same agent or small MRs. | Same files plus theme.py. |
| J13.1 | J02.1 | Merge-order only. A cheap rebase; same agent or small MRs. | theme-presets.ts (BRAND_KEYS, assertThemeAssetsOwned). Works with today's activate flow. |
| K04.1 | J01.A | Not needed. Plan-only ordering; nothing breaks if reversed. | Copies resolve their original's layout in both snapshot and live mode; only the resolver file is shared. |
| K04.1 | K03 | Merge-order only. A cheap rebase; same agent or small MRs. | slide-health/route.ts (K03 adds custom-slide rows; K04 adds 'Follows original'). |
| K04.1 | T3.C | Not needed. Plan-only ordering; nothing breaks if reversed. | Plan: needs K09. Copies do not depend on how the deck order is stored. |
| K05.2 | J04.2 | Not needed. Plan-only ordering; nothing breaks if reversed. | Plan: compatible looks come from J04. K05.1's forSlide filter already provides them. |
| K05.2 | J06.2 | Not needed. Plan-only ordering; nothing breaks if reversed. | Plan: member-field display. The editor shows people read-only either way. |
| K05.2 | K04.3 | Merge-order only. A cheap rebase; same agent or small MRs. | Both rework slide-manager/page.tsx rows. One agent. |
| K05.2 | L10 | Not needed. Plan-only ordering; nothing breaks if reversed. | The Order control is inside K05.2; leave it out until L10 lands, or merge L10 first. |
| K10 | K05.2 | Not needed. Plan-only ordering; nothing breaks if reversed. | Existing SlideContentPanel already renders a new upload field. |
| K10 | N09 | Not needed. Plan-only ordering; nothing breaks if reversed. | Plan lists it; no shared code. |
| K11 | T3.C | Not needed. Plan-only ordering; nothing breaks if reversed. | Plan: needs K09. K11 reads slide order from SlideDefinition either way. |
| W5A | I02 | Not needed. Plan-only ordering; nothing breaks if reversed. | Operational: hand-added members stay ACTIVE. The loader code is independent. |
| W5C.1 | K04.1 | Merge-order only. A cheap rebase; same agent or small MRs. | slide-numbering.ts / .mjs. |
| W5C.1 | L08 | Merge-order only. A cheap rebase; same agent or small MRs. | Plan lists L08-L10 first for rules-based.ts. L08 does not touch rules-based.ts (its change is champion-pages.mjs). |
| W5C.1 | L09, L10 | Merge-order only. A cheap rebase; same agent or small MRs. | rules-based.ts. |
| W5C.1 | M05.1 | Merge-order only. A cheap rebase; same agent or small MRs. | rules-based.ts, templates_weekly.py. |
| W5C.1 | W5A | Not needed. Plan-only ordering; nothing breaks if reversed. | Plan: extras use the effective seating count. computeExtraPositions takes a number; no code dependency. |
| W5C.2 | I03, W5A, W5B | Merge-order only. A cheap rebase; same agent or small MRs. | seating/page.tsx. |
| X1 | J01.D, J05.2, J06.2, J10.2 | Not needed. Plan-only ordering; nothing breaks if reversed. | Plan lists milestones M1-M3 as preconditions; the LT21 flow does not use this piece. |

### 2.4 Same work planned twice (DUP)

| Pair | What overlaps | Recommendation |
|---|---|---|
| **T9 and J05** | Both build chapter-wide members-per-slide. T9: `settings.maxPerSlide` 1-8, cap 1 means single. J05: `settings.memberSlides {grouping SINGLE/MULTI, multiCap 2-8}`. Both create `member-grouping.ts`, both edit `designation-core.mjs`, `designation-slide-count.mjs`, `slide-numbering.ts`/`.mjs`, `draft-role-mapping-preview.ts`, `new-role-template-preview.ts`, the settings route and the Layouts page. | Build J05's model once. Keep T9's value: the removal of the per-role and Settings controls, the `max(8)` schema guard and the conflicts report script. One agent owns both. |
| **T10 and J01-D (subtitle part) and J06** | The three UI homes of the per-role subtitle (`assignments/page.tsx`, `RoleDefinitionDialog.tsx`, `slide-rules/page.tsx`) are cleaned in T10 and again in J01-D ("if Phase 2 already removed them, skip"). | T10 does it. J01-D drops that bullet. |
| **T11 and !374 and K05-MR1 and J01-D and J02-MR4** | The 422 compatibility guard is already in !374. K05-MR1 plans it again as a 400. T11's shared `assignLayoutToSlides()` serves only the Apply path, which J01-D retires (410 for live chapters). The Settings "Presentation Layout Theme" card is removed by T11 and replaced by J02-MR4. | Merge !374. Cut T11 to the picker filter (`forSlide`, which K05-MR1 builds). Remove the Settings card once, in J02-MR4. One status code (422). |
| **T8 and K05-MR2 (row actions)** | Persistent error list, Add Slide stays open on failure, double press makes one slide: identical text in both. | T8 builds it. K05-MR2 reuses `status-list.tsx`. |
| **T1 and P3-00 (tools)** | Both unzip two decks and compare slide XML. | One `deck_diff.py` (P3-00's), used by T2, T3, T9, T10, T11 and Phase 3. Drop `diff_deck_zips.py`. |
| **T6 unseated warning, T7 check 1, and W5-A** | T6 warns about unseated members and T7 lists them. W5-A makes them appear in Weekly and R&T, so there is nothing to warn about. | If W5-A ships the same day, build only the "seating published?" check and drop the unseated list. |
| **K01 part (a) and T3** | K01 changes the default-saved-deck lines in `{AR}` (484-504). T3 deletes those lines. | K01 does part (b) only (`pre_omitted_slides`). |

### 2.5 Merge waves (HARD edges only, recommended graph)

A wave is a set of MRs whose HARD prerequisites are all in earlier waves. Everything in one wave can be built and merged in parallel. Five waves is the floor. Human gates are not drawn.

| Wave | MR nodes |
|---|---|
| 0 | F02, N01.1, N01.2, N02, N09, K03, M08, L04, L05, L06, L11, L12, L15, I02, T1, T2, T4, T6.F, T7.H, T8, T9, T10, T12, T13, T14.P, P3-00, J01.A, J05.1, L01.3, W2P, L07, L08, L09, L10, M01, M02, J02.1, J09.1, J13.1, M05.1, J10.1, K04.1, K10, W5A, W5B, I03 |
| 1 | N01.3, T3.C, T5, T11, T14.Q, J01.B, J04.1, J01S.1, J05.2, J06.1, L01.1, J07, J02.2, K04.2, K05.1, K11, W5C.1 |
| 2 | K01, T3.C2, T6.G, T7.I, J01.C, J01.D, J04.2, J01S.2, J06.2, L01.2, J02.3, K04.3, K05.2, W5C.2, W5C.3, W5D |
| 3 | J02.4, J09.2, J13.2, M05.2, J10.2, K05.3 |
| 4 | X1 |

Wave 0 holds 46 of 86 nodes. Of those, L05 waits for a human answer and J10.1 only prints a sheet for the owner.

---

## 3. File-conflict matrix (trap files)

Every non-test file touched by two or more tasks. **Parallel pairs** = pairs of MRs from different tasks that edit the file and have no HARD order between them (recommended graph); that is the number of merge conflicts waiting to happen. `schema.prisma` is handled by section 4.

| File | Tasks | Nodes | Parallel pairs | What to do |
|---|---|---|---|---|
| `prisma/schema.prisma` | 13 | F02, I02, J01.A, J02.1, J13.1, K04.1, K05.1, T12, T14.P, T2, T3.C2, T4, W5B | 77 | Section 4. Pre-allocate timestamps; one 'schema pack' MR for the ten additive migrations. |
| `{AR}` | 11 | J01.A, J02.2, K01, K04.1, K10, M05.1, N01.3, T3.C, T4, T6.F, W5C.1 | 54 | One 800-line POST. One writer for the day, or split it first (section 7, U6). Hunks: N01.3 line 625, K01 598-606, T3 477-504, T4 402-411 and 785-794, T6.F 625-631 and 770, J01.A 711-740, J02.2 theme, K04.1 about 548, M05.1 380-427, K10 558-563, W5C.1 678. |
| `{D}slide-manager/page.tsx` | 7 | K03, K04.3, K05.2, K05.3, T11, T3.C, T5, T8 | 27 | 1,585 lines. One owner; K03 first (already built), then T8, T3's small edit, T11, K04.3, K05.2/K05.3. |
| `{L}LayoutsEditor.tsx` | 7 | J01.B, J01.D, J01S.2, J02.3, J04.2, J05.2, T11, T9 | 27 | 1,275 lines. J01.B, J01.D, J01S.2, J04.2, J05.2, J02.3, T9 and T11 all edit it. Put new UI in new files; keep each edit to a few lines; J01.D first. |
| `src/components/ppt/GenerateDeckPanel.tsx` | 6 | J02.2, N01.2, N02, N09, T3.C, T5 | 14 | N01.2, N02, N09 edit it; T3 trims it; J02.2 adds a picker; T5 deletes it. One agent does N01.2 + N02 + N09. Keep edits minimal: T5 throws them away. |
| `{P}chapter-theme-payload.ts` | 5 | J02.1, J02.2, J09.1, L01.1, M01, M05.1 | 14 | Four tasks each add one optional key. Do all four keys in one contract-first MR (section 7, U3). |
| `{P}managed-layout-catalog.ts` | 5 | J04.1, J04.2, J07, K10, M01, M02 | 14 | Six nodes, mostly small data edits (legacy flag, slot name, timer, welcome photo). Merge in the order J04, M01, M02, K10, J07. |
| `{A}slide-definitions/[slideId]/route.ts` | 5 | J01.A, K04.1, K04.2, K05.1, N01.1, T11 | 11 | !374 first (guard). Then J01.A, K04.1, K04.2, K05.1, T11. Merge small and often. |
| `src/app/api/ppt/preview-slide/[slideKey]/route.ts` | 5 | J01.A, J02.2, K04.1, N01.1, T13 | 10 | !374, then J01.A (live resolver), K04.1, J02.2, T13 (one-line capability swap). |
| `{S}templates_weekly.py` | 5 | M01, M02, M05.1, W5C.1 (+ cond.: M08) | 9 | 1,945 lines. Order: M01, M02, M05.1, W5C.1 (plan's order). M08 may add a fix. |
| `{D}seating/page.tsx` | 5 | I03, W5A, W5B, W5C.2, W5D | 9 | One seating agent owns all of W5-A, W5-B, I03, W5C.2, W5-D. |
| `{P}generators/rules-based.ts` | 5 | L09, L10, M05.1, W5C.1, W5D | 9 | Plan's order: L09, L10, M05.1, W5C.1, W5D. L08 does not touch it (champion-pages.mjs only). |
| `{D}assignments/page.tsx` | 4 | J01.D, K03, T10, T9 | 6 |  |
| `{P}chapter-theme-settings.ts` | 4 | J09.1, L01.1, M01, M05.1 | 6 | Same as the payload file (U3). |
| `{P}generators/designation-core.mjs` | 4 | J05.1, L10, T10, T9 | 6 | T9/J05.1 (same work), then L10. T10 adds a comment only. |
| `{P}slide-numbering.mjs` | 4 | J05.1, K04.1, T9, W5C.1 | 6 | Twin of slide-numbering.ts; both must change together (a test checks they agree). |
| `{P}slide-numbering.ts` | 4 | J05.1, K04.1, T9, W5C.1 | 6 | Counts must agree across five files. J05.1 first, then K04.1, W5C.1. Each change needs the parity test. |
| `{L}components/ThemesScreen.tsx` | 4 | J02.3, J09.2, J13.2, M05.2 | 3 | Created by J02.3; J09.2, J13.2, M05.2 add sections. Create the skeleton with mount points first (U5). |
| `{A}settings/route.ts` | 3 | J05.1, T9, W5C.1, W5C.3 | 5 |  |
| `{S}linked_layout.py` | 3 | J06.1, J07, K10 | 3 |  |
| `{S}templates_content.py` | 3 | K10, L01.2, L15 | 3 |  |
| `{S}templates_misc.py` | 3 | L12, L15 (+ cond.: L11) | 3 |  |
| `{S}theme.py` | 3 | J09.1, M05.1 (+ cond.: L15) | 3 |  |
| `{S}theme_runtime.py` | 3 | J09.1, L01.1, M01 | 3 | Same (U3). |
| `{D}slide-rules/page.tsx` | 3 | J01.D, T10, T9 | 3 |  |
| `src/app/api/ppt/slide-health/route.ts` | 3 | J05.1, K03, K04.1 | 3 |  |
| `{L}components/EditorRightRail.tsx` | 3 | J01.D, J06.2, W2P | 3 |  |
| `src/components/ppt/PptDownloadHeaderButton.tsx` | 3 | N01.2, N02, N09 | 3 |  |
| `src/components/roles/RoleDefinitionDialog.tsx` | 3 | J01.D, T10, T9 | 3 |  |
| `src/components/slide-manager/AddSlideDialog.tsx` | 3 | K03, K05.2, T8 | 3 |  |
| `{P}build-chapter-generated-slides.ts` | 3 | M05.1, T14.Q, T6.F | 3 | T6.F, M05.1, T14.Q. Small hunks in different functions. |
| `{P}champion-pages.mjs` | 3 | J05.1, L08, L10 | 3 |  |
| `{P}chapter-layout-injection.ts` | 3 | J01.A, K04.1, N01.1 | 3 | !374, then J01.A, then K04.1. |
| `{P}types.ts` | 3 | J06.1, L05 (+ cond.: L04) | 3 |  |
| `{D}showrunner/page.tsx` | 3 | N09, T5, T7.I | 0 |  |
| `{S}slide_templates.py` | 2 | L01.2, N01.1, N01.3 | 2 | !374 (8 lines), then N01.3 (wraps the loop), L01.2 (allow-list). Python tests do not run in CI. |
| `{S}standard_people.py` | 2 | J06.1, L01.1, L01.2 | 2 |  |
| `{A}slide-definitions/target-layout/route.ts` | 2 | J01.A, J01.D, T11 | 2 |  |
| `{S}full_generation.py` | 2 | N01.3, W5C.3 | 1 |  |
| `{S}meeting_config.py` | 2 | K10, L01.3 | 1 |  |
| `{S}ppt_jobs/models.py` | 2 | N01.3, T6.F | 1 | N01.3 then T6.F; use the union contract (U1). |
| `{S}reference_member_cards.py` | 2 | J06.1, L01.1 | 1 |  |
| `{D}settings/page.tsx` | 2 | J02.4, T11 | 1 |  |
| `{A}role-definitions/[roleId]/route.ts` | 2 | T10, T13 | 1 |  |
| `{A}role-definitions/route.ts` | 2 | K03, T13 | 1 |  |
| `{A}slide-definitions/[slideId]/clone/route.ts` | 2 | J01.A, K04.1 | 1 |  |
| `{ML}route.ts` | 2 | J04.1, K05.1 | 1 |  |
| `src/app/api/ppt/generate-bundle/route.ts` | 2 | J01.A, J02.2 | 1 |  |
| `src/components/roles/role-page-options.ts` | 2 | T12, T13 | 1 | T12 and T13 add the same two pages. Give it to T13 only. |
| `src/components/settings/ChapterPPTDefaultsTab.tsx` | 2 | J01.D, T9 | 1 |  |
| `src/components/settings/PptLayoutOptionCard.tsx` | 2 | J02.4, T11 | 1 |  |
| `src/components/showrunner/MeetingBuildPanel.tsx` | 2 | N01.2, T5 | 1 |  |
| `src/hooks/usePptGenerationJob.ts` | 2 | N01.2, N02 | 1 |  |
| `src/hooks/useSlideDefinitions.ts` | 2 | K05.2, T8 | 1 |  |
| `src/lib/authorization/chapter-action.ts` | 2 | T13, T14.P | 1 | T13 (capability), T14.P (platform action). Different arrays; trivial. |
| `{P}designation-slide-count.mjs` | 2 | J05.1, T9 | 1 |  |
| `{P}draft-role-mapping-preview.ts` | 2 | J05.1, T9 | 1 |  |
| `{P}jobs/types.ts` | 2 | N01.2, T6.F | 1 | Warnings parser: N01.2 then T6.F. Fix with the union contract (U1). |
| `{P}member-grouping.ts` | 2 | J05.1, T9 | 1 |  |
| `{P}new-role-template-preview.ts` | 2 | J05.1, T9 | 1 |  |
| `{P}role-slide-mapping-service.ts` | 2 | K05.1, T13 | 1 |  |
| `{P}theme-presets.ts` | 2 | J02.1, J13.1 | 1 | J02.1 first, then J13.1. |
| `src/lib/roles/role-definition-mutations.ts` | 2 | T13, T9 | 1 |  |
| `src/lib/seedRoleDefaults.ts` | 2 | J01.A, J01.B, J10.2 | 1 |  |
| `{S}ppt_jobs/manager.py` | 2 | K01, N01.3 | 0 |  |
| `{ML}[id]/route.ts` | 2 | J01.A, J01S.1 | 0 |  |
| `src/components/showrunner/GenerateDeckCard.tsx` | 2 | T5, T6.G | 0 |  |
| `{P}managed-starter-layouts.ts` | 2 | J04.1, J10.2 | 0 |  |
| `{P}master-layout.ts` | 2 | J01.C, J06.1 | 0 |  |

**Shared test files** (second source of conflicts; the plan lists most as 'extend'):

| File | Nodes |
|---|---|
| `src/components/ppt/GenerateDeckPanel.test.tsx` | N01.2, N02, N09, T3.C, T5 |
| `tests/unit/designation-core.test.mjs` | J05.1, L10, T9 |
| `{D}showrunner/page.test.tsx` | N09, T5 |
| `src/app/api/ppt/auto-generate/__tests__/route-job-submission.test.ts` | K01, T3.C |
| `src/components/ppt/__tests__/PptDownloadHeaderButton.test.tsx` | N01.2, N02 |
| `{P}__tests__/chapter-layout-injection.test.ts` | J01.A, N01.1 |
| `tests/unit/champion-pages.test.mjs` | L07, L08 |

Tests the plans do not mention but that must change: T3 also has to clean the `pptSequence` mock out of five more `auto-generate` tests (`route-chapter-theme`, `route-deck-cutoff`, `route-deck-type`, `route-job-submission`, `route-referral-past-month`). T13 renames `roles.manage` in about 16 existing test files (`chapter-action.test.ts`, `chapter-module-action(.pg).test.ts`, `maintenance-routes.test.ts`, `mutations.test.ts`, `seed-missing/route.test.ts`, `slide-link-suggestions/routes.test.ts`, `draft-role-mapping-preview(.pg).test.ts`, `role-slide-mapping-service.pg.test.ts`, `role-consumers.pg.test.ts` and others).

---

## 4. Prisma migration collisions

Thirteen MRs change `prisma/schema.prisma`. Latest migration folder on `next` is `20261006114000_member_profile_marital_status_enum`. Prisma applies folders in name order; `prisma migrate deploy` runs before the app swap (`scripts/deploy-zero-downtime.sh`, line 370 before 381) and writes `backups/pre-migrate-*.sql` first. Every migration here is additive (new table, nullable column, or a default), except two: F02 rewrites data and T3-C2 drops a table.

| MR | Task | Reserved folder (suggested) | What it changes in `schema.prisma` | Extra lines it forces elsewhere |
|---|---|---|---|---|
| F02 | F02 | `20261009120000_meeting_day_scheduling_for_all` (fixed by the plan) | `BniFetchSchedule.useMeetingDayScheduling @default(true)`; `UPDATE` of every row | none. Not additive: clears `nextScheduledAt` on production at deploy time |
| I02 | I02 | `20261010090100_member_waiting_for_bni` | `Member.waitingForBni Boolean @default(false)` | none |
| T2 | T2 | `20261010090200_slide_order_migration_backup` | new `SlideOrderMigrationBackup` | back-relation line in `model Chapter` |
| T4 | T4 | `20261010090300_ppt_deck_result` | new `PptDeckResult` (plus a partial unique index in SQL) | back-relation in `model Chapter` |
| T12 | T12 | `20261010090400_profile_submission_reviewed_own` | `ProfileSubmission.reviewedOwnProfile` | none |
| T14.P | T14 | `20261010090500_platform_deck_stats` | `PlatformSettings.deckStats Json?` | none |
| J01.A | J01 | `20261010090600_slide_master_live_links` | new `MasterLayoutRevision`, `LayoutMigrationBatch`, `LayoutMigrationItem` | back-relations in `model Chapter` (x2) and `model MasterLayout` |
| J02.1 | J02 | `20261010090700_theme_drafts_versions` | 6 nullable columns on `ChapterThemePreset`; new `ChapterThemeVersion` | back-relations in `model Chapter` and `ChapterThemePreset` |
| J13.1 | J13 | `20261010090800_theme_public_logo` | `ChapterTheme.publicLogoAssetId String?` | none |
| K04.1 | K04 | `20261010090900_slide_copy_of` | `SlideDefinition.copyOfSlideId`, `archiveBatchId`, `archivedAt` plus index; self relation | edits `model SlideDefinition` |
| K05.1 | K05-K06 | `20261010091000_slide_definition_revision` | new `SlideDefinitionRevision` | back-relations in `model Chapter` and `model SlideDefinition` |
| W5B | W5-B | `20261010091100_seating_order_source` | `SeatingOrder.sourceOrderId String?` | none |
| T3.C2 | T3 | `20261024090000_drop_ppt_sequence` (later) | `DROP TABLE "PptSequence"` and its `Chapter` back-relation | removes a line from `model Chapter` |

**Where the textual conflicts will be.** The repo convention is that every chapter-scoped table has `chapter Chapter @relation(...)` and a back-relation line in `model Chapter` (schema line 65). If the new tables follow that convention, six of them add such a line (T2, T4, J01.A twice, J02.1, K05.1), all inside the same block. (They could be modelled with a plain indexed `chapterId` and no relation to avoid this, at the cost of cascade-delete; the plans do not say.) `model SlideDefinition` is touched by K04.1 and K05.1. Git will report a conflict whenever two of these insert at the same neighbouring lines.

**How to order and merge them.**
1. **Reserve the folder names now** (table above). Names only need to be unique and increasing; merge order does not matter for correctness because every migration here is independent and additive. F02 keeps its fixed name and goes alone.
2. **Hand-write the SQL.** The plans give it. Do not run `prisma migrate dev` against a local database that lacks the sibling migrations: it would generate a diff that includes or drops other agents' tables.
3. **Preferred: one "schema pack" MR** carrying the ten additive migrations (I02, T2, T4, T12, T14.P, J01.A, J02.1, J13.1, K04.1, K05.1, W5B) and every `schema.prisma` hunk, merged first. Feature MRs then carry no `schema.prisma` hunk, which removes the biggest trap file. Cost: unused tables reach production early (harmless) and a schema change found late needs a follow-up migration. Keep out of the pack: F02 (production data rewrite, deadline), I02 if its production data step needs its own release, and T3.C2 (drop, one release later).
4. **If not packed:** merge one schema MR per wave, each rebased on the last, resolving the `Chapter` block by keeping both lines. After every merge run `npx prisma validate` and `npx prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url <local>`; the diff must be empty.
5. **Never in the same deploy as F02:** anything that needs the worker quiet. F02's migration clears `nextScheduledAt` for every schedule and queues a fetch right after deploy. No production deploy in the freeze (Tue 13 Oct 20:00 IST to the end of the lock).
6. **T3.C2** waits a full release after T3.C and until `SlideOrderMigrationBackup` holds a row for every chapter that had a saved deck (the plan's rule).
7. **Data steps are separate from migrations** and run by a person with access: T2 `--apply`, K04.2 clone converter, J01.B/C apply, J04 rename, J13.2 seed, K11 apply, T13 `add-showrunner-pages`, T14.Q `mark-stats-overrides`, I02 Deepak update. Section 8 lists their order.


---

## 5. Natural clusters (agent lanes)

A cluster is a set of MRs that share files or one contract, so one agent (or one agent plus helpers working in strict order) should own them. Clusters were built by assigning each MR to the lane where it shares most files, then counting the files that cross lanes (matrix below). `prisma/schema.prisma` is excluded from the counts; section 4 covers it.

| Lane | MR nodes | What it owns | Cross-lane contact | Order inside the lane |
|---|---|---|---|---|
| **SCHED** | F02 | Automation schedule. Worker scheduler, `commands.ts`, status route, `FetchStatusCard`. Deadline Tue 13 Oct. | Fully independent. | F02 alone. |
| **ROSTER** | I02 | BNI roster import: `submit/route.ts`, members route, `roster-sync.ts`. Pending F07, F08, Visitor import and F10 gap specs belong here. | Fully independent of the deck lanes. | I02; then the F07, Visitor, F08 and F10 gap specs when they exist. |
| **DECK** | N01.1, N01.2, N01.3, N02, N09, K01, T1, T2, T3.C, T3.C2, T4, T5, T6.F, T6.G, T7.H, T7.I | Deck pipeline: job contract, renderer isolation, Generate route, result record, Showrunner page. Sub-lanes: (a) Python + job contract N01.1/N01.3/K01/T6.F; (b) server route T2/T3/T4/T7.H and the one-writer rule for `{AR}`; (c) browser N09/N02/N01.2/T5/T6.G/T7.I. | Shares `{AR}`, `slide-manager/page.tsx`, `chapter-layout-injection.ts` with SMUI/LAYOUT; `GenerateDeckPanel.tsx` with THEMES. | U1 first. N01.1 (merge). One agent: N09, N02, N01.2. Python agent: N01.3, then K01, T6.F. Server agent: T2, T3.C, T4, T7.H; T3.C2 one release later. Browser agent after T4: T5, then T6.G and T7.I. |
| **SMUI** | K03, T8, K04.1, K04.2, K04.3, K05.1, K05.2, K05.3, K10 | Slide Manager UI and copies: K03 (!373), T8, K04, K05/K06, K10. | Shares `page.tsx` with DECK/LAYOUT, `assignments/page.tsx`, `slide-health`, numbering with ROLES. | K03 (merge) -> T8 -> K04.1 -> K04.2 -> K04.3; K05.1 -> K05.2 -> K05.3; K10 any time. |
| **ROLES** | T9, T10, T13, J05.1, J05.2 | Assignments, Slide Rules, role dialog, permissions, chapter-wide grouping: T9 (=J05), T10, T13, J05. | Shares three UI files with LAYOUT (J01.D), numbering files with SMUI/WEEKLY, `designation-core.mjs` with RULES. | J05.1 with T9's removals -> J05.2; T10; T13 is a separate agent (API routes only). |
| **APPROVAL** | T12 | Profile review gate: T12 (waits for the external H01 MR). | Only `role-page-options.ts` with ROLES (T13). | T12 once H01 is merged. |
| **STATS** | T14.P, T14.Q | Central Global/India stats: T14.P, T14.Q. | `chapter-action.ts` with T13; `build-chapter-generated-slides.ts` with T6.F and M05.1. | T14.P -> T14.Q. |
| **PYFIX** | M08, L11, L12, L15 | Small Python render fixes: M08, L11, L12, L15 (all 'check first'). | `templates_content.py` with CARDS/K10; `theme.py`/`templates_weekly.py` only if a fix is needed. | M08 (tests) first; L11 -> L12 -> L15 in one file set. |
| **NODEFIX** | L04, L05, L06 | Small Node data fixes: L04, L05, L06. | `types.ts` with J06.1 only. | L04, L06; L05 when the owner answers. |
| **LAYOUT** | P3-00, J01.A, J01.B, J01.C, J01.D, J04.1, J04.2, J01S.1, J01S.2, J06.1, J06.2, W2P, J10.1, J10.2, K11, T11 | Layout core: P3-00 tools, J01 A-D, J04, J01-S, J06, W2-PREVIEW, J10, K11, T11 (cut). | Largest lane. Shares the resolver and routes with DECK/SMUI; `LayoutsEditor.tsx` with ROLES/THEMES. | U2 tools; J01.A -> J01.B -> J01.D; J01.A -> J04.1 -> J04.2; J01.A -> J01S.1 -> J01S.2; J06.1 -> J01.C and J06.1 -> J06.2; W2P; J10.1 -> J10.2 (needs J04, J05, J06 and the owner); K11 (needs J01.A, T2, owner). T11 cut down. |
| **CARDS** | L01.1, L01.2, L01.3, J07 | Member-card geometry (Python): L01-L03 MR1-3, J07. | `reference_member_cards.py`, `standard_people.py`, `linked_layout.py` with LAYOUT (J06.1). | L01.1 -> L01.2 -> L01.3; J07 beside them. |
| **WEEKLY** | M01, M02, M05.1, W5C.1, W5C.3 | Weekly and R&T renderer: M01, M02-M04, M05.1, W5C.1, W5C.3. | `templates_weekly.py` internally; theme settings files with THEMES/CARDS. | M01 -> M02 -> M05.1 -> W5C.1 -> W5C.3. |
| **RULES** | L07, L08, L09, L10 | Rule-based slides (Node): L07, L08, L09, L10. | Only `designation-core.mjs`/`champion-pages.mjs` with ROLES and `rules-based.ts` with WEEKLY/SEATING. | L08 (with L07) -> L09 -> L10. |
| **THEMES** | J02.1, J02.2, J02.3, J02.4, J09.1, J09.2, J13.1, J13.2, M05.2, X1 | Themes: J02 MR1-4, J09, J13, M05.2, X1. | Theme settings/payload with CARDS/WEEKLY; `LayoutsEditor.tsx` and the Settings card with LAYOUT. | J02.1 -> J02.2 -> J02.3 -> J02.4; J09.1, J13.1, M05.1 beside J02.1; J09.2, J13.2, M05.2 after J02.3; X1 last. |
| **SEATING** | W5A, W5B, I03, W5C.2, W5D | Seating: W5-A, W5-B, I03, W5C.2, W5-D. | `rules-based.ts` with RULES/WEEKLY; nothing else. | W5A, W5B, I03 in any order -> W5C.2 -> W5D (W5D also needs W5C.1 from WEEKLY). |

**Lanes: 15.** Counts below are non-test source files shared between two lanes, `schema.prisma` excluded (0 = the two lanes can run with no merge conflict between them).

| | SCHED | ROSTER | DECK | SMUI | ROLES | APPROVAL | STATS | PYFIX | NODEFIX | LAYOUT | CARDS | WEEKLY | RULES | THEMES | SEATING |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **SCHED** | - | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| **ROSTER** | 0 | - | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| **DECK** | 0 | 0 | - | 5 | 1 | 0 | 1 | 0 | 0 | 5 | 1 | 3 | 0 | 3 | 0 |
| **SMUI** | 0 | 0 | 5 | - | 7 | 0 | 0 | 1 | 0 | 10 | 4 | 4 | 0 | 2 | 0 |
| **ROLES** | 0 | 0 | 1 | 7 | - | 1 | 1 | 0 | 0 | 6 | 0 | 3 | 2 | 2 | 0 |
| **APPROVAL** | 0 | 0 | 0 | 0 | 1 | - | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| **STATS** | 0 | 0 | 1 | 0 | 1 | 0 | - | 0 | 0 | 0 | 0 | 1 | 0 | 0 | 0 |
| **PYFIX** | 0 | 0 | 0 | 1 | 0 | 0 | 0 | - | 0 | 0 | 1 | 2 | 0 | 1 | 0 |
| **NODEFIX** | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 1 | 0 | 0 | 0 | 0 | 0 |
| **LAYOUT** | 0 | 0 | 5 | 10 | 6 | 0 | 0 | 0 | 1 | - | 4 | 2 | 0 | 6 | 0 |
| **CARDS** | 0 | 0 | 1 | 4 | 0 | 0 | 0 | 1 | 0 | 4 | - | 4 | 0 | 3 | 0 |
| **WEEKLY** | 0 | 0 | 3 | 4 | 3 | 0 | 1 | 2 | 0 | 2 | 4 | - | 1 | 5 | 1 |
| **RULES** | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | - | 0 | 1 |
| **THEMES** | 0 | 0 | 3 | 2 | 2 | 0 | 0 | 1 | 0 | 6 | 3 | 5 | 0 | - | 0 |
| **SEATING** | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 1 | 0 | - |

**Fully independent clusters** (no shared non-test source file with any other lane; only `schema.prisma`): **SCHED** and **ROSTER**.

**Nearly independent** (3 or fewer shared files in total):

- **APPROVAL**: ROLES via `components/roles/role-page-options.ts`.
- **STATS**: DECK via `{P}build-chapter-generated-slides.ts`; ROLES via `lib/authorization/chapter-action.ts`; WEEKLY via `{P}build-chapter-generated-slides.ts`.
- **NODEFIX**: LAYOUT via `{P}types.ts`.
- **SEATING**: WEEKLY via `{P}generators/rules-based.ts`; RULES via `{P}generators/rules-based.ts`.

**Pairs with zero shared files** can run side by side with no coordination. Every pair not listed in the matrix above with a number is 0: the matrix is the full answer. The biggest zero-contact groups are SCHED and ROSTER (with everything), NODEFIX (with all but LAYOUT), RULES (with all but ROLES, WEEKLY, SEATING) and SEATING (with all but RULES and WEEKLY).


**The tangle is DECK + SMUI + LAYOUT + ROLES + THEMES.** They share the resolver, `{AR}`, `slide-manager/page.tsx`, `LayoutsEditor.tsx` and the three Assignments files. Give each shared file one owner (section 7) instead of one lane per task.

**Suggested agents per lane for the day:** SCHED 1, ROSTER 1 (+1 for pending F07/F08/Visitor), DECK 3 (Python contract; server route; browser), SMUI 2 (page.tsx owner; K04/K05 server side), ROLES 2 (grouping+UI; permissions T13), APPROVAL 1, STATS 1, PYFIX 1, NODEFIX 1, LAYOUT 3 (migration engine; Save/revisions/preview; J04/J06/J10/K11), CARDS 1, WEEKLY 1, RULES 1, THEMES 2 (server; screen), SEATING 1. Total 22 agents, 5 merge waves.


---

## 6. The critical path

Plan sizes are used as weights: S = 1, S-M = 1.5, M = 2.5, L = 5 developer-days (the plans' own scale; MR sub-sizes where the plan gives them). Human steps are not weighted.

| View | Longest chain | Plan-days | Merges |
|---|---|---|---|
| **A. Every dependency the plans state**, plus their phase gates (Phase 2 after Phase 1 tasks 1-6; Phase 3 after K09 and N01). HARD and SOFT edges both obeyed. | N01.2 (2.5) -> N01.3 (4) -> K01 (2.5) -> T1 (1) -> T2 (2.5) -> T3.C (2.5) -> J02.1 (2.5) -> J02.2 (2.5) -> J02.3 (2.5) -> J09.2 (2.5) -> X1 (2.5) | 27.5 | 11 |
| **B. HARD edges only**, as the plans' contracts stand today | T4 (2.5) -> T5 (5) -> J02.2 (2.5) -> J02.3 (2.5) -> J09.2 (2.5) -> X1 (2.5) | 17.5 | 6 |
| **C. HARD edges after the contract-first unblockers** (U1 to U4 and the J02.2 picker move, section 7) | J02.1 (2.5) -> J02.2 (2.5) -> J02.3 (2.5) -> J09.2 (2.5) -> X1 (2.5) | 12.5 | 5 |
| **D. As C, plus the Themes skeleton (U5)** | J02.1 (2.5) -> J02.2 (2.5) -> J02.3 (2.5) -> X1 (2.5), tied with P3-00 (2.5) -> L01.1 (2.5) -> L01.2 (2.5) -> X1 (2.5); J09.2, J13.2, M05.2 now land beside J02.3 | 10.0 | 4 |

**Minimum serial work with unlimited agents = row C: 5 merges, 12.5 plan-days** (row D if U5 is done: 4 merges, 10.0 plan-days, and then Themes and member-card geometry tie). It is the Themes chain, ending in the LT21 rehearsal, which also needs a human. `J02.1` and `P3-00` are interchangeable at the start of row C (both are roots and both feed `J02.2`: `J02.1` for the draft API, `P3-00` for `geometry_checks.py`, which is only the small tools part of P3-00). Row A is what one developer working the plans top to bottom would face; row C is 45% of it. Each merge level costs one agent build (an M node is roughly 1 to 3 agent hours, an estimate), about 30 minutes of pipeline, and a staging check, so five levels is roughly 10 to 16 hours of wall clock.

**Other long chains** (row C graph; these are the next bottlenecks):

| Ends at | Chain | Plan-days | Merges |
|---|---|---|---|
| T7.I | T4 (2.5) -> T5 (5) -> T7.I (2.5) | 10.0 | 3 |
| K05.3 | N01.1 (0.5) -> K05.1 (2.5) -> K05.2 (5) -> K05.3 (1) | 9.0 | 4 |
| K01 | N01.2 (2.5) -> N01.3 (4) -> K01 (2.5) | 9.0 | 3 |
| J01.D | J01.A (2.5) -> J01.B (2.5) -> J01.D (2.5) | 7.5 | 3 |
| W5D | M01 (2.5) -> W5C.1 (2.5) -> W5D (2.5) | 7.5 | 3 |
| K04.3 | J01.A (2.5) -> K04.2 (2.5) -> K04.3 (2.5) | 7.5 | 3 |
| J10.2 | P3-00 (2.5) -> J06.1 (2.5) -> J06.2 (1) -> J10.2 (1.5) | 7.5 | 4 |

Notes on these: `T7.I` and `T6.G` wait on T5 (a new Showrunner card); `K05.3` is the slide editor, whose first link is !374 (`N01.1`); `K01` is the job-contract chain, which U1 shortens if B2 and B3 are merged as one MR (safe, because the deploy script rolls the app before ppt-service); `J10.2` also waits for the owner's approval of the starter inventory.

**Human and release gates that are not in the weights** (each can stop a merge to `main`, none stops a merge to `next` unless noted):

| Gate | Blocks | Who |
|---|---|---|
| Production read-only SELECTs (F02 schedule row, F01 lock job, PptSequence, 8 Phase 3 queries) | evidence for F02, K01, T2, P3-00 | Owner or person with DB access |
| Deploy freeze Tue 13 Oct 20:00 IST until the 21:30 lock completes | any production deploy | everyone |
| F02 and N09 must be in production before Tue 20:00 and Wed morning | the whole release train (section 8) | Owner |
| T2 `--apply` on staging, then production | T3 reaching production | person with prod write access |
| L05: which slide, what words | L05 only | Owner |
| T13: Showrunner reading (a), (b), (c) | T13 merge to `main` | Owner |
| H01 merged (outside these plans) | T12 | H01 owner |
| J10 inventory approval (blocker B1) | J10.2 | Owner |
| K11 reference deck and merge map (B2) | K11 `--apply` | Owner |
| LT21 rehearsal by a Chapter Admin and a Showrunner | X1 | Owner's team |


---

## 7. Unblockers to do in the first two hours (contract-first)

Each one removes a HARD edge or a trap file by agreeing the shared piece once, before the lanes start. All are small and none changes behaviour.

| ID | Unblocker | Removes | Size |
|---|---|---|---|
| **U1** | **Warnings union contract.** One MR that makes `parseWarnings` (`{P}jobs/types.ts`) and `JobWarning`/`JobRecord.from_dict` (`{S}ppt_jobs/models.py`) accept every code planned in the three phases (`SLIDE_OMITTED`, `MEDIA_SKIPPED`, `MEMBERS_NOT_SEATED`, `LAYOUT_LINK_BROKEN`, plus clubs-from-earlier-month, welcome-photo-missing, incomplete-extra), and tolerate unknown codes instead of failing the whole status. Includes N01's `omittedSlides` and `reportCutoff` fields. | `N01.2 -> T6.F`, `N01.3 -> T6.F`, `T6.F -> J01.A`; also lets L09, K10, W5C, W5D warn without a contract edit | M (merge B2 content into it) |
| **U2** | **Tools.** P3-00's `deck_diff.py`, `geometry_checks.py`, `tests/deck_geometry.py` only, merged first. Drop T1's duplicate. Take the three baseline decks from `next` **before** any other MR merges. | `P3-00 -> L01.1, J07, J06.1, J02.2, X1`; `T1` | S |
| **U3** | **Theme settings keys.** One MR adds the four optional keys (`memberGrid`, `timerBox`, `titleStyle`, `statusBorder`) to `chapter-theme-settings.ts`, `chapter-theme-payload.ts` and `theme_runtime.py`, with parse/default rules and no behaviour. Later MRs only read them. | 14 parallel pairs on `chapter-theme-payload.ts` and 6 on `chapter-theme-settings.ts` across L01.1, M01, J09.1, M05.1 | S-M |
| **U4** | **Schema pack** (section 4, point 3). | 77 parallel pairs on `schema.prisma` | M |
| **U5** | **Themes skeleton.** `ThemesScreen.tsx` with mount points for More options, Public logo and Status border, a nav entry, and stub API shapes agreed with J02.2. J09.2, J13.2 and M05.2 then run in parallel with J02.2/J02.3. | Takes J09.2, J13.2 and M05.2 off the chain: `J02.1 -> J02.2 -> J02.3 -> X1` (4 merges, 10 plan-days) | S |
| **U6** | **`{AR}` single writer.** Either one agent owns every hunk for the day (N01.3, K01, T3, T4, T6.F, J01.A, J02.2, K04.1, M05.1, K10, W5C.1) or a no-behaviour extraction MR first splits the 800-line POST into `deck-order`, `payload-assembly` and `submit` helper files so each task edits its own file. | 54 parallel pairs on `{AR}` | M (extraction) |
| **U7** | **Slide Manager `page.tsx` single writer.** K03 first (it is built), then one agent for T8, T3's small edit, K04.3, K05.2/K05.3. | 27 parallel pairs | - |
| **U8** | **Release-train split** (section 8): cut the deadline-critical MRs (F02, N09, !374, !373, I02) to production before the big lanes land on `next`, or hold the big lanes. | the clash between the 13/14 Oct deadlines and a one-day mass merge | decision |
| **U9** | **Theme picker lives in T5.** J02.2 ships only the server side (draft option, preview-set route). The "Active theme, draft changes" choice goes into the Options panel of T5's new card, which already keeps the theme picker. | `T5 -> J02.2` (so J02.2 no longer waits on the largest Phase 2 node) | - |


---

## 8. What limits a one-day build (beyond dependencies)

1. **One staging deploy at a time.** `.gitlab-ci.yml` puts `deploy-next` in `resource_group: bni-release`, and a `next` pipeline (build, tests, deploy) takes about 25-30 minutes (CI speed work is still pending). That allows roughly 16 to 20 staging deploys in a working day. 86 code MRs need batching: merge by wave, or merge several lane branches into `next` in one push, or use a merge train. Check whether GitLab is set to skip outdated deployment jobs.
2. **Python tests are not in CI** (`npm run test:unit` and `npm run test:node` only). 26 of the 86 code nodes touch `ppt-service/`. A one-day push that merges that many Python MRs on agent-pasted pytest output needs one integration run of `cd ppt-service && python -m pytest tests/` after each wave, by one person.
3. **`next` is released as a whole.** `main` is fast-forwarded to `next`. F02 must be in production before Tue 13 Oct 20:00 IST and N09 before Wed 14 Oct morning. If the big lanes (T3, J01, T5, T13 and the rest) have already merged to `next` by then, a release would carry them too. **Building in one day is not releasing in one day.** Either release the safe set first (F02, N09, !374, !373, I02) and hold the big merges until the 13 Oct lock has finished, or accept that the 11/12 Oct release carries everything that merged.
4. **Staging cannot run BNI fetches** (scrubbed copy). Anything needing a real BNI login (F02 live schedule, F07 sponsor import, I02 fetch behaviour, F01 lock) is proven by tests on staging and by evidence in production only.
5. **Production data steps must run in this order** (each writes a backup first):
   1. F02 migration (automatic at deploy, not in the freeze).
   2. T2 `retire-saved-decks --apply`: staging, then production, **before** T3 reaches production.
   3. I02 Deepak update (after the I02 column exists).
   4. T13 `add-showrunner-pages`, T14.Q `mark-stats-overrides` (with their MRs).
   5. J01.B `migrate-live-layouts --apply`, per chapter, Kronos last; **J06.1 must be live first** (finding 5), then J01.C apply.
   6. J04.1 rename, J13.2 seed, K04.2 clone converter, K11 `--apply` (needs the owner's reference deck).
   7. T3.C2 table drop, one release after T3.C.
6. **Three-part verification per task** (evidence, a real-role tester, the developer's own PowerPoint walkthrough) is not parallelisable by agents. The role testers (Chapter Admin, Showrunner, VP, Super Admin, member) and a PowerPoint licence are shared resources; 59 tasks need a verification schedule of their own.
7. **Owner decisions with defaults** (work continues): N09 roll-over time, I02 who is "waiting for BNI", T13 reading, T9/T11/T3 mismatch cases, J10 inventory, K11 reference deck, J13 logo fallback, M05 border range, J09 title warnings, W5-A seating order, J06 combined detail row, J05 scope.


---

## 9. Pending gap specs

`docs/plans/2026-10-09-ppt-gap-specs.md` did not exist when this map was finished, so F07, F08, F10, K04-EARLY and the 1A MIN variants are **not** in the 59 tasks, the file lists, the matrix or the critical path. Predicted placement, from reading the code (predictions, not from a spec):

| Pending | Predicted files | Collides with | Lane |
|---|---|---|---|
| **F07** sponsor import fails daily since 4 Oct; fetch path never stores sponsors | `src/app/api/internal/bni-fetch/submit/route.ts` (SPONSOR branch lines 149-183 and 758-768, zod enum line 41), worker fetch code, `src/lib/import/retained-lifetime-sponsorships.ts` | **I02** (same file, roster loops 553-575 and 900-935). Gates L09's evidence. | ROSTER |
| **Visitor import** (not in the list but in the roadmap) | `submit/route.ts` zod enum (line 41 rejects VISITOR), worker | I02, F07 (same file) | ROSTER |
| **F08** PALMS Excel upload misread (header off by one, medical leave counted absent) | `src/lib/import/excel-parser.ts`, `processor.ts`, `validator.ts`, `{D}upload/page.tsx` | none of the 59 tasks. Gates L07's evidence. | ROSTER |
| **F10** Green Smiley calculation | `{P}generators/rules-based.ts` (line 689), `{P}rules-based-counts.ts`, `{P}slide-health.mjs` | L09, L10, M05.1, W5C.1, W5D (same file) | RULES |
| **K04-EARLY** an early cut of K04 | same files as K04.1: `schema.prisma`, clone route, `[slideId]` route, resolver, `{AR}`, numbering files; one migration | K04.1 (would shrink it), J01.A (resolver), T3 | SMUI |
| **1A MIN variants** | unknown without the spec. If 1A is the first Phase 1 batch, a MIN variant touches the same files as its full task | the full task | - |

When the spec file appears: add each as a node with its file list, add `F07 -> L09` as SOFT (evidence only), and re-run the matrix; the only new HARD edge expected is K04-EARLY -> K04.1 (contract).


---

## Appendix. How the checks were done

- Plans read in full: Phase 1 (786 lines), Phase 2 (789), Phase 3 (1,335), start-here (104).
- Code read through `git show gitlab/next:<path>` / `git grep ... gitlab/next` only; the main checkout is stale and was not used. Branch tip checked with `git fetch gitlab`: `8f6669b7`.
- Existence check: every EDIT path is in `git ls-tree -r gitlab/next` (exceptions are four files created by earlier nodes in the same list: `GenerateDeckCard.tsx`, `ThemesScreen.tsx` x3 consumers); no CREATE path exists yet.
- Open MRs: file lists from `git diff --name-status <merge-base> FETCH_HEAD` for `refs/merge-requests/373/head` and `/374/head`; rebase claim checked with `git diff --name-only <base> gitlab/next -- <those files>` (empty).
- Matrix, waves and critical path were computed from the data in sections 1b and 2 with a script, so the three always agree. Edge weights in section 6 are the plans' size letters.
- `deploy-next` / `resource_group` read from `.gitlab-ci.yml`; deploy order (migrate, app, ppt-service, worker) from `scripts/deploy-zero-downtime.sh`.
