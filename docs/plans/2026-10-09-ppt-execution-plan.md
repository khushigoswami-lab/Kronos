# PPT one-day build: execution plan for Fri 9 Oct 2026

> **Written:** 8 Oct 2026. **Status:** planning only. No code, no branch, no MR, no server was touched to write this.
> **Goal (owner, 8 Oct):** build all PPT changes on Fri 9 Oct with as many parallel AI coding agents as possible. Agents build. **Khushi** checks, verifies and guides. The **owner** releases to production.
> **Inputs read:** [Phase 1](2026-10-09-ppt-phase1-change-plan.md), [Phase 2](2026-10-09-ppt-phase2-change-plan.md), [Phase 3](2026-10-09-ppt-phase3-change-plan.md) (59 tasks), [gap specs](2026-10-09-ppt-gap-specs.md) (22 tasks), [dependency and file map](2026-10-09-ppt-dependency-file-map.md) (87 MR nodes), [Khushi start-here](2026-10-09-khushi-start-here.md), [CI speed plan](2026-10-07-ci-speed-plan.md), `CLAUDE.md`, `docs/AGENT_EXECUTION_GUIDE.md`, `docs/DEPLOYMENT.md` (safe migrations), and `.gitlab-ci.yml` at `gitlab/next`.
> **Code reference:** `gitlab/next` `8f6669b7` (the map's read). Drift gate in section 9 (P-C8).
> **Where older docs disagree, this plan wins for 9 Oct.** (`AGENT_EXECUTION_GUIDE.md` still says MRs target `main` and names an older model in the trailer; lane MRs here target a wave branch and the trailer is the one in section 6.0.)

Path shorthand used everywhere below (same as the map): `{AR}` = `src/app/api/ppt/auto-generate/route.ts`. `{A}` = `src/app/api/chapters/[chapterId]/`. `{D}` = `src/app/(dashboard)/[chapterSlug]/`. `{P}` = `src/lib/ppt/`. `{S}` = `ppt-service/`. `{L}` = `src/app/layouts/`. `{ML}` = `src/app/api/master-layout/`. `{C}` = `src/components/`.

---

## 0. The plan in one page

| Number | Value |
|---|---|
| Agent lanes | **27** (L00 to L25, L17 split in two) |
| Build waves | **4**: Wave 0 (contracts and the urgent release), Wave A, Wave B, Wave C. Pushes to `next` at 07:45, 09:05, 09:12, 12:20, 15:05, 18:45, 21:20 IST |
| Tasks built | **70 of 76** distinct tasks (59 plan tasks + 17 gap-only tasks). 6 are not built on day 1 (section 1.3) and 4 more are built only in part |
| MRs opened | **about 77**: 69 lane MRs, 4 wave MRs, 2 urgent MRs, 2 existing MRs (!373, !374), plus the existing !376. The plans list 87 MR nodes |
| Full CI pipelines | **6** (the two urgent MRs and four wave MRs). Lane MRs run a cheap pipeline (lint, type check, pytest) |
| Staging deploys | **7** (one per push to `next`, including !376) |
| Production releases on Fri | **R1** at about 10:45 (F02 and N09) and **R2** at about 15:10 (the Wednesday-safe set), if the go decision holds |
| `main` at end of day | R2 tip (or R1 tip if R2 is deferred). Everything else waits on `next` until verified |
| Critical path | Contracts (09:00) -> Themes chain J02.1 -> J02.2 -> J02.3 (merged 18:45) -> staging apply of the layout migration -> **LT21 rehearsal** (human). Second chain: T4 -> T5 -> T6.G and T7.I (merged 21:20). Deadline chain: !376 -> F02 and N09 -> staging -> owner release |

**Roles.** *Coordinator* = the main session: decides, runs the merge train, pushes to `next`, runs staging data steps. *Integrator* = one or two agents that merge lane work into wave branches and run the full local gate. *Lane agents* = 27 builders. *Khushi* = verifier and guide. *Owner* = releases, answers, production reads.

**Five rules that hold the plan together.**

1. `main` is only ever fast-forwarded to a commit that `next` built (the production `build` job promotes images by short sha and refuses to rebuild). So a release can only be a **prefix** of `next` history. Release order is decided by **merge order**: safe work first, risky work after.
2. Agents never merge. They stop at "MR green". The coordinator merges.
3. Each trap file has **one owner lane per wave** (section 4.2). A lane that needs a trap file it does not own hands over a small commit (section 4.3).
4. **Local gate first, CI confirms.** The HP Z840 runs the full gate on every lane and every wave branch. CI is the confirmation, not the bottleneck.
5. Staging deploy is per **push**, not per merge. Pushes are at least 30 minutes apart.

---

## 1. Scope decisions

### 1.1 Work planned twice: one home each (map section 2.4, plus more found)

| # | Overlap | Decision | Home and effect |
|---|---|---|---|
| 1 | **T9 and J05** (members per slide, two data models: `settings.maxPerSlide` 1 to 8 versus `settings.memberSlides {grouping, multiCap 2 to 8}`; both create `member-grouping.ts`) | **J05's model wins.** T9's value stays: removal of the per-role and Settings controls, the `max(8)` guard, the conflicts report script. | Lane **L14**. J05.1 core and the report land in Wave A. The UI removals (T9) ship **in the same release as the chapter-wide control** (J05.2, Wave B), so an admin never loses a control without a replacement. |
| 2 | **T10, J01.D (subtitle bullet), J06** (the per-role subtitle control in three UI files) | **T10 does it.** J01.D drops that bullet. The stored value keeps feeding the deck read-only until J06 (Phase 2 decision 4). | L14, Wave B, with the T9 removals (same three files). |
| 3 | **T11, !374, K05.1, J01.D, J02.4** (layout guard, status code 400 or 422, Settings card) | **T11 is not built.** !374 is merged (422). The picker filter `forSlide` is built once, in K05.1. The Settings "Presentation Layout Theme" card is removed once, in J02.4. One status code: **422**. | !374 in S1. K05.1 in L12. J02.4 in L08 (Wave C, cut-first). `assign-layout-to-slides.ts` is never built (J01.D would delete it). |
| 4 | **T8 and K05.2** (row actions, persistent errors, Add Slide stays open) | **T8 builds it**, K05.2 reuses `status-list.tsx`. | One lane, **L12**, in that order. |
| 5 | **T1 and P3-00** (deck comparison tool) | **One tool: P3-00's `deck_diff.py`.** T1's `diff_deck_zips.py` is dropped. The "baseline routine" becomes the P3-00 README. | L04, Wave 0. T1 is not built. |
| 6 | **T6 unseated warning, T7 check 1, W5-A** | **W5-A is built the same day**, so the unseated list is pointless. T7.H builds only the "seating published?" check. T6.F registers the code `MEMBERS_NOT_SEATED` in the contract (U1) but builds no producer. | Fallback: if W5-A is cut, add the producer back in L05 (S). |
| 7 | **K01 part (a) and T3** (default saved deck lines in `{AR}`) | **K01 does part (b) only** (`pre_omitted_slides`). | L05, Wave C, with the `{AR}` hunk handed to L10. |
| 8 | **N01.2 (app side of the warning list) and T5, T6.G** | N01.2's panel edits are thrown away when T5 deletes both panels. **Only its contract survives**, as U1. | L05 (U1). No UI work for N01.2. |
| 9 | **N01.3 and N01-MIN** | **N01-MIN first** (renderer isolation behind `isolate_slides`, no schema change, no new field). N01.3's job part follows, reusing N01-MIN's flag and names. | N01-MIN in L09 (S1). N01.3-job in L05 (Wave A). |
| 10 | **F02 (Phase 1 Task 1) and F02-MIN** (the same migration folder name) | **F02-MIN ships first.** The rest of Task 1 (`schedule.mode`, `schedule.upcoming`, `planned-fetches.ts`, the status route and card) follows as **F02-REST with no migration**. | L01. |
| 11 | **N02 and N02-MIN; N09 (plan) and N09 (gap)** | N02-MIN (no server result). N09 as in the gap spec **plus** `showrunner/page.tsx` (the map's finding 7: that page passes the latest build date and locks the picker). | L02. Their panel edits are thrown away by T5, but they are needed for R1 and R2 first. |
| 12 | **K04 (Phase 3) and K04-EARLY** | **K04-EARLY wins**: same column names, no dependency on J01, `archiveBatchId` instead of `LayoutMigrationBatch`, numbering fixed in Python `slide_keys` (the real defect). MR-2 does not wait for J01.A. Migration folder: the map's reserved name. | L13 (3 MRs). Phase 3 K04's `fetchSlideNumbering` line is dropped. |
| 13 | **J02.2 theme picker and T5** | The picker lives in T5's card (map U9). J02.2 ships only the server side. | L06 and L02. |
| 14 | **T12 and T13** both add pages to `role-page-options.ts` | T13 owns the file. | L15. |
| 15 | **L07 and L08** share one test file | One MR. | L21. |
| 16 | **W5C.2, W5A, W5B, I03** all edit `seating/page.tsx` | One lane. | L22. |
| 17 | **M06** (Phase 3 section 12 calls it "Phase 1"; Phase 1 has no M06) and **M01 re-checks M06/M08** | The gap spec's M06 (a test) is the home. M01 does not repeat it. | L04. |

### 1.2 Contradictions and findings in the gap specs (section 7 of the gap specs), and others found while reading

| # | Finding | Resolution |
|---|---|---|
| G1 | Phase 1 leaves out F07, F08, F10, Visitor import; Phase 3 relies on F07 and F08. | F07 (MR 1), F08, F10 are built (L23, L24, L21). The Visitor import and F09, G01 to G05, F12 are not deck work (gap 6.14). |
| G2 | Phase 3 K04 fixes numbering in the wrong place (`fetchSlideNumbering` has no caller; the defect is Python `full_generation.py:225-228` cutting keys at the first `__`). | Fixed in K04-EARLY MR-1 (hunk in L09's file, handed over). |
| G3 | Repeated President slide already follows its role; only Welcome Visitors has hand-typed copies. | Default: convert **Welcome Visitors only** (owner answer, gap section 8). |
| G4 | M06 is probably already built (commit `9ee94300`). | A test, no code unless a path is wrong. |
| G5 | Phase 1 B3 isolates errors everywhere; other callers must still raise. | N01-MIN's `isolate_slides=False` default. N01.3-job must use it. |
| G6 | "The fetch never stores sponsors" is wrong; scores are never recalculated after a sponsor import. | F07 MR 1 fixes this. MR 2 (parser) waits for evidence. |
| G7 | F08 also loses data (a PALMS upload overwrites `rawRowData` and `sponsorships`). | Fixed inside F08 (item 5). |
| G8 | F09 (Evolution) is not in the deck. | Out of scope. |
| G9 | N02 needs the header button to carry its own link, and the header button is hidden for a Showrunner-only login. | N02-MIN does the link. T5 must also handle `PptDownloadHeaderButton` (map finding 8). The Showrunner-only question goes to T13. |
| G10 | `xlsx` is `^0.18.5` (unpinned). | **Not touched.** Ask the owner; pin later. SheetJS upgrades are not an ordinary `npm` change. |
| G11 | J05 needs one more exclusion (`names_list`). | In L13 and L14 briefs. |
| X1 | **Warning parser: T6 says "reject unknown codes"; the map's U1 says "tolerate unknown codes".** | **U1 wins (tolerate).** The app deploys before ppt-service. A new Python code must never make every job status "invalid". T6's test changes to: an unknown code shows as a generic warning and the status stays valid. |
| X2 | **N09 file list in the gap spec omits `showrunner/page.tsx`**; the map says it is a plan gap. | Included. |
| X3 | **F02-MIN and Phase 1 F02 both create `20261009120000_meeting_day_scheduling_for_all`.** | F02-MIN owns it. F02-REST has no migration. |
| X4 | **J01.C and J06.1 order is backwards in Phase 3.** J01.C's migration writes `memberFields`, so J06.1 must be live first. | J06.1 (L19, Wave A) before J01.C (L17a, Wave B). |
| X5 | **K11 reuses `resolveDeckSlideOrder`, which T3 deletes.** | K11 copies from T2's `saved-deck-migration.ts` (L11 does T2 first). |
| X6 | **K04.2 depends on J01.A in the map, on nothing in the gap spec.** | Gap spec wins (no `LayoutMigrationBatch`). |
| X7 | **400 versus 422** for the layout compatibility guard. | 422 (as !374). |
| X8 | **Python tests are not in CI.** Every plan says "paste pytest output". | Lane L00 adds a pytest job first (section 3.3). Until it is green, the coordinator runs pytest on every wave branch. |
| X9 | **Existing doc says MRs target `main`; start-here says `next`.** | Lane MRs target a wave branch. The wave MR targets `next`. |

### 1.3 Not on day 1

| Item | Decision | Why | When / next step |
|---|---|---|---|
| **T1** | Not built | Duplicate of P3-00. | - |
| **T11** | Not built | Absorbed by !374, K05.1 and J02.4 (row 3 above). | - |
| **N01.2 UI part** | Not built | Thrown away when T5 deletes both panels. Contract kept (U1). | - |
| **T3.C2** (DROP TABLE `PptSequence`) | Not built | Must be a full release after T3.C and after every chapter's backup row exists. | After R3, with a later date in the migration name. |
| **L05** (joining year) | Not built | Blocked: the owner must name the slide and the words. | If the owner answers before 07:00, add it to L25 (S, 30 min). |
| **M10** (public R&T page, three MRs) | Not built | Needs the owner's real sample deck, and B11 (server PIN check) first. M10-0 alone has no user. | Owner sends the sample. Phase 4. |
| **K08** (bulk slide linking) | Not built | Depends on K07, T13 and Phase 4 C04; the gap spec marks it "Tight"; the roadmap puts it in Phase 4. | After K07 is verified. |
| **T12** (one approval gate) | Not built unless H01 is already on `next` at 07:00 | Hard dependency on another team's MR that edits the same route. | Coordinator checks `git log gitlab/next -- {A}profile-submissions/[id]/route.ts` at 06:30. If H01 is there, add T12 to L15 (M, Wave B) and reserve the migration folder `20261010090400`. |
| **J10.2** (starter slides for new chapters) | Not built | The owner must approve the inventory sheet (blocker B1). **J10.1 (the sheet) is built** so the owner can approve it today. | After the owner approves. |
| **K11 `--apply`** and **F07 MR 2** (parser fix) | Built in part only | K11 apply needs the owner's reference deck. F07 MR 2 needs production reads and a real report sample. K11's planner and dry run are built. | Owner supplies the inputs. |
| **J01.D, J02.4, K05.3, W5C.3** | Built last, merged last, **released last** | They remove working paths. They cannot be released until the production data steps are done (J01.D) or are not needed for the rehearsal. They are the first cut if the day slips. | Section 10.2. |
| Conditional fixes: **M08, L04, L11, L12, L15, L01.3, J07, N06** | Built **only if the check shows the defect** | The plans say "check first". Each lane writes the characterisation test; a fix follows only if the test fails or the check shows it. | Khushi's staging check can send a correction. |
| `xlsx` pin, data steps on production (`--apply` scripts), production `UPDATE` for Deepak | Not code | Owner or a person with production access. | Section 2. |

**Counting.** 59 plan tasks + 17 gap-only tasks (F07, F08, F10, F11-A, F11-B, M06, M09, L13, L14, K02, N05, N06, N07-N08, J11, K07, K08, M10) = 76 distinct. Not built: T1, T11, T12, L05, K08, M10 = 6. Built: **70** (69 code tasks and the H01 verification gate). The gap tasks F02-MIN, N02-MIN, N01-MIN, N09 and K04-EARLY are variants of plan tasks and are not counted twice.

### 1.4 Owner answers: accepted defaults (nothing waits)

The coordinator asks the owner to say "accept all" or change a row by 08:00 on 8 Oct evening or 06:30 on 9 Oct. Work starts on the defaults.

| Question | Default |
|---|---|
| N09: date moves to next week at 00:00 chapter time | Yes |
| I02: who is "waiting for BNI" | Owner names them. Until named, no production update. The code ships |
| T13: Showrunner may (a) edit role definitions, (b) give any role to anyone (stamped), (c) "Give login" stays admin-only | Yes, yes, yes. Gate is on the release to `main`, not the merge |
| T3 / T9 / T11 mismatch cases | The saved deck; accept regroup with a before-and-after count; leave the Settings card for J02.4 |
| L13: Success Story "names only" means no photos | Yes |
| K04-EARLY: convert which groups | Welcome Visitors only |
| N05: items dropped above 4 slots or 4 stats | Keep, and log |
| K11 reference deck | `Chapter.lastDeckNumbering` (dry run only) |
| J13 (no public logo), M05 (border range), J09 (title rules), W5-A (seating order), J06 (combined row), J05 (scope) | The proposals in Phase 3 section 3 (B3 to B10) |
| F08 / F11: `xlsx` | Pin only, later |
| Lane model | Owner confirms (the memory note says Sonnet lanes; the trailer in this plan says Opus 5.5 as instructed) |

---

## 2. Release strategy

### 2.1 The rule that shapes everything

The production `build` job (`.gitlab-ci.yml`, job `build`) promotes the three images that `build-next` made for the **same short sha** and refuses to rebuild. The project merge method is `merge`, so a merge commit made on `main` would have no images. So `main` can only be **fast-forwarded to a commit that was the tip of a `next` pipeline**. Two consequences:

- A release is a **prefix** of `next` history. Whatever merged before the cut rides along. Whatever merged after does not.
- A commit in the middle of a merged MR was never a pipeline tip, so it cannot be a release cut. Cuts happen at **pushes**.

So the answer to "the day's mass merges must not ride along unverified" is **push order**: the urgent and Wednesday-safe work is pushed to `next` first, then released, and only after the cut decision are the risky waves pushed.

Prerequisite for any release: swap Phase 4 **step B** (the first `main` fast-forward) is done, the mechanism for fast-forwarding to a chosen sha is agreed with the owner (default: the owner temporarily allows a maintainer push of one sha, or merges a fast-forward-only release branch), and one dry run of the `main` pipeline has shown `build` promotes cleanly. See section 9, P-O1 and P-O2.

### 2.2 Releases

| Release | Cut (a `next` pipeline tip) | Contents | Go gate | By whom, when | Rollback |
|---|---|---|---|---|---|
| **R1** | **X1** = `next` after F02-MIN and N09 are merged, deployed to staging and smoke-checked. Includes !376 (CI only) | F02-MIN, N09 (and !376) | Khushi's R1 rows in the matrix (section 8.4) pass. Owner has pasted F02 SELECTs 1 and 2 (Phase 1 section 3.1.1) and Kronos is **not** already on the ramp. `backups/pre-migrate-*.sql` exists on the staging VM after the staging deploy | Owner fast-forwards `main` to X1 at about **10:45**. Production deploys itself (guard armed, section 9 P-O2) or the owner plays the manual `deploy` job | `rollback` job on the `main` pipeline. F02's migration is data-only; the old code understands `true` (the worker already supports the ramp), so a code rollback is safe |
| **R2** | **X2** = `next` after the **S1 push** (and any S2 hotfix push), before any R wave is pushed | The Wednesday-safe set (section 2.3) | Go/no-go at **15:00** (rule 2.4). Khushi's S1 checklist: every item has evidence (a), a real-role test (b), a walkthrough (c), or an owner-accepted waiver in the MR | Owner at about **15:10** (fallback: Mon 12 Oct, 08:30 redeploy of X2 to staging, smoke, release by 10:30; absolute latest Mon 12 Oct 18:00) | `rollback` job. I02's migration is additive |
| **R3** | Tip of the **R-A push** | Contracts, schema pack (additive), T2/T3.C/T4, T8, T13, T14, J01.A (dark), J02.1 (dark), K04-EARLY MR 1, T9 core (no UI removal), W5-A/B, I03 and the rest of Wave A | Khushi's R-A checklist. **Data order:** T2 `--apply` done on staging, then production, **before** this reaches production. Owner confirms the T13 reading. T14 official numbers entered by a Super Admin | Owner, **Thu 15 Oct or later** (after the Wed meeting). No production release between Tue 13 Oct 12:00 and the end of the Wed meeting except an emergency | Revert the wave merge commit through an MR, or `rollback` job. T3.C removes saved decks: the backup table from T2 is the way back |
| **R4** | Tip of the **R-B push** | T5/T6.F (new Showrunner card), J02.2/.3, J01.B/.C (dark until migration runs), J05.2 and the UI removals, K04 MR 2/3, K05.1/.2, M01/M02, L01.2, J09.2, J13.x, M05.x | R-B checklist. Layout migration dry run reviewed by the owner. `migrate-live-layouts --apply` is **not** part of the release; it is run per chapter afterwards | Owner, after R3 has been in production at least one working day | As R3 |
| **R5** | Tip of the **R-C push** | T6.G/T7.I, K01, K05.3, J01.D, J02.4, seating extras, X1 tests | R-C checklist + LT21 rehearsal passed (X1). Production migration of all chapters done before J01.D | Owner | As R3 |

Each of R3, R4, R5 is a valid cut because each is a pipeline tip. They are consistent: T3.C includes the small follow-through edit that removes the saved-deck select from `GenerateDeckPanel.tsx`, so R3 does not leave a button that calls a removed API.

### 2.3 What is in the Wednesday-safe set (S1)

These are bug fixes with tests and no dependency on the contracts or the schema pack. They are pushed first.

!373 (K03), !374 (N01.1), N01-MIN, M09 (only if its check names the red object in time), N02-MIN, I02 (own migration), F07 MR 1, F11-A, F08 (PALMS), F10, K02, L06, L11 and L12 (if the check shows the defect), F02-REST, M08 and M06 tests, J11 test, L14 blank-slide report script (script only), and the CI change (pytest job and the wave rule). Everything else is the R set.

### 2.4 R2 go/no-go and the hotfix path

- **15:00 (G2).** The coordinator, Khushi and the owner read the S1 table. GO if every S1 item is PASS or has an owner-accepted waiver. Then: the owner records the cut sha, the coordinator merges the waiting R-A MR (15:05), the owner releases R2.
- **A defect in an S item before 15:00:** the lane fixes it, the fix goes in an **S2 push** (before R-A). R2 is then cut at S2.
- **NO-GO at 15:00:** R-A stays unmerged (its MR is green and waits). One retry at **17:00**.
- **If the only reason for NO-GO was unfinished verification** (no defect found), X2 stays a valid cut even after R-A is pushed: the owner can release X2 on Monday after a smoke test of X2 redeployed to staging.
- **After 17:30 (hard):** R-A is pushed anyway. R2 becomes "R2-full": the owner decides on Monday 12 Oct, by 18:00 at the latest, whether to release the whole `next` head after the weekend verification, or to stay on R1 for the Wednesday meeting. Staying on R1 is safe: the Wednesday deck is then what it is today, plus the F02 ramp and the N09 date.
- **A defect in an R item** after R-A is pushed: fixed forward in the next wave. It never blocks R2.

### 2.5 Dark switches (the second line of defence)

| Work | How it stays dark | Who turns it on, when |
|---|---|---|
| J01 live layouts (J01.A to .D) | `Chapter.settings.liveLayouts` is off unless the migration script sets it. The resolver keeps today's order when off. Writers keep writing snapshots for non-live chapters | `migrate-live-layouts --apply`, chapter by chapter, smallest first, Kronos last. Coordinator on staging; owner and DB person on production |
| J05 chapter-wide grouping | The generator reads `memberSlides` only when the key exists | The J05.2 control or the J01.C migration writes the key |
| J06 fields under photos | `memberFields` is an optional layout key | An admin sets it in the Layouts editor |
| J02 theme drafts | New columns are nullable. Live behaviour changes only through "Use this theme". The old paths stay until J02.4 (R5) | Chapter Admin or Showrunner |
| W5C.3 | A chapter flag | Chapter Admin |
| K04-EARLY | New copies follow the original. Existing "(Copy)" slides change only when `convert-clones-to-linked --apply` runs | Owner, per chapter, after the dry run |
| T3.C | Not a flag: an ordering rule. Reaches production only after T2 `--apply` | Release order |
| T13 | Not a flag: the owner's reading gates the release to `main` | Owner |
| T14 | Platform numbers apply only where a chapter has no override; `mark-stats-overrides` makes existing stats the override on day one | Super Admin enters numbers; script run with the release |

### 2.6 Production data steps (order, from the map section 8.5)

1. F02 migration: automatic at the R1 deploy. Never inside the freeze (Tue 13 Oct 20:00 IST to the end of the 21:30 lock).
2. I02 `waitingForBni` update for the named members (after R2).
3. T2 `retire-saved-decks --apply`: staging, then production, **before R3**.
4. T13 `add-showrunner-pages --apply` and T14.Q `mark-stats-overrides --apply`, with R3.
5. J06.1 live (R3), then J01.B `migrate-live-layouts --apply` per chapter, then J01.C apply.
6. J04.1 rename, J13.2 seed, K04.2 conversion, K11 apply (needs the owner's reference deck).
7. T3.C2 table drop, one release after R3 (not built today).

### 2.7 End-of-day state of `main`

`main` = X2 (R2) if G2 was GO, otherwise X1 (R1). `next` = all merged work. Staging = `next` head. Nothing from the R waves is in production on Friday night. The freeze holds as before.

---

## 3. CI throughput plan

### 3.1 Capacity and the numbers behind it

- One runner VM: 16 vCPU, 16 GB static RAM, **4 concurrent job slots**. A working window of 07:00 to 22:00 is 15 h x 4 slots = **3,600 slot-minutes**.
- MR pipeline today: unit-tests 18 + lint-and-typecheck 7 + build-verify 7 = **32 slot-min**, wall about 18 min. With !376: unit-tests 10.5, so **24.5 slot-min**, wall about 11 min.
- `next` pipeline today: semgrep 5 + build-next 7 + unit-tests 18 + deploy 1.5 = **31.5 slot-min**, wall about 19.5 min. With !376: **24 slot-min**, wall about 12 min.
- `deploy-next` is in `resource_group: bni-release`: one deploy at a time. That never binds if pushes are 30 minutes apart.
- Python tests are not in CI. 26 of the 86 code nodes touch `ppt-service/`.

### 3.2 Options compared (87 MR nodes, +30 percent for re-runs)

| Option | Full MR pipelines | `next` pipelines | Slot-min | Share of day | Verdict |
|---|---|---|---|---|---|
| A. One MR per task, deploy per merge, today's CI | 87 x 32 = 2,784 | 87 x 31.5 = 2,741 | 5,525 (7,180 with re-runs) | 199 percent | Impossible (two days) |
| B. Same, !376 merged | 87 x 24.5 = 2,132 | 87 x 24 = 2,088 | 4,220 (5,490) | 152 percent | Impossible |
| C. One MR per lane per wave (69 MRs, full CI each), one push per wave (7 pushes) | 69 x 24.5 = 1,691 | 7 x 24 = 168 | 1,859 (2,420) | 67 percent | Feasible, but at each deadline 15 MRs x 24.5 / 4 slots = **92 minutes** of queue |
| **D. Recommended: lane MRs get a cheap pipeline; one full pipeline per wave and per urgent MR; 7 pushes** | 6 x 24.5 = 147 + lane MRs 69 x about 9 = 625 | 7 x 24 = 168 | **940 (1,222)** | **34 percent** | Feasible. A deadline burst of 15 lane MRs costs 15 x 9 / 4 = 34 minutes at worst, about 10 typical |

"About 9" = lint-and-typecheck 7 plus the pytest job (about 6) on the 35 percent of lane MRs that touch Python. Pipelines on lane MRs run once when the lane opens its MR and again after a fix.

### 3.3 The design (option D)

**Branches.** `wave/s1` takes the Wednesday-safe lanes. `wave/r` takes everything else, as a rolling trunk. The two urgent MRs (F02-MIN, N09) go straight to `next`. At each wave deadline the integrator cuts a snapshot (`wave/r-a`, `wave/r-b`, `wave/r-c`) and opens **one MR from the snapshot to `next`** with the full pipeline.

**Lane MRs** target the wave trunk, never `next`. Title format in section 6.0. They must be green on the cheap pipeline. The coordinator (or integrator) merges them into the trunk in the order in section 7.1. A lane MR is a review surface for Khushi (one diff per lane) and an early type-check signal; it is not a deploy.

**Deploy per push, not per merge.** Merging a lane MR into `wave/*` deploys nothing. Only the seven pushes to `next` deploy: !376 (07:45), F02-MIN (09:05), N09 (09:12), S1 (12:20), R-A (15:05), R-B (18:45), R-C (21:20). Pushes are at least 30 minutes apart, except F02-MIN and N09, which are 7 minutes apart on purpose (the second deploy waits for the first in the resource group). Check that "skip outdated deployment jobs" is on, so a push never queues behind an older one that is no longer useful.

**Lane 0 (L00) changes, in this order** (all in `.gitlab-ci.yml` unless stated):

1. **Merge !376 first** (07:15 decision, 07:45 merge). It cuts unit-tests from about 18 to about 10.5 minutes with an identical test list. Gate: its MR pipeline is green and its pass-list identity evidence (CVP-3 in the CI speed plan) is attached. Rollback: revert the merge.
2. **Add a pytest job** `ppt-service-pytest`: image `python:3.12-slim` (the Dockerfile's base), `apt-get install ffmpeg`, `pip install -r ppt-service/requirements.txt -r ppt-service/requirements-dev.txt` (pytest 8.3.4 is already pinned there), `cd ppt-service && python -m pytest tests/ -q`, `timeout: 20m`. Rules: MRs that change `ppt-service/**` or `.gitlab-ci.yml`, and every `next` push. `allow_failure: true` **until** L00 has run the same command on `gitlab/next` and the baseline is clean (fix or `--deselect` the known failures into a committed list, for example tests that need LibreOffice, which the slim image lacks). Then flip to `allow_failure: false`. If the baseline is not clean by 09:30 it stays a warning and the coordinator's local pytest run is the gate.
3. **Wave rule:** for MRs whose target branch matches `^wave/`, `unit-tests` and `build-verify` get `when: never`. `lint-and-typecheck`, `deploy-helpers-test` and the pytest job still run. Validate with a throwaway draft MR (CVP-7: a dry-run lint of the CI file).
4. **SignupWizard:** add a 30 s timeout to the slow cases in `src/components/signup/SignupWizard.test.tsx` only. This is an exception to the CI speed plan's "no timeouts" rule, scoped to one file, to be removed by the plan's S1.

Because MR pipelines read the CI file from the **source branch**, a lane branch only gets the cheap pipeline after it has merged the trunk that contains L00's commit (the integrator merges L00's branch into both trunks at 09:45; lanes pull at 10:00). Before that, a lane MR just costs a full pipeline. It is harmless.

**Fallback if L00 slips past 09:30:** lanes open no MRs; they push branches; the integrator merges branches into the trunk and opens only the wave MRs. The local gate and the wave MR's full pipeline are the controls. Nothing else changes.

**Plan B if the owner insists on lane MRs straight to `next`:** option C. It works at 67 percent of capacity but each wave deadline queues 90 minutes, which pushes every merge point about 90 minutes later. Not recommended.

**Flaky-test policy.** Section 7.4.

### 3.4 Local gates on this host (HP Z840, 80 cores, 160 GB RAM)

CI is the confirmation, so the same checks run here first. Numbers marked (E) are estimates; L00 records the real figures at 07:00 and the coordinator updates this table.

| Check | Command (CI-identical) | Cores | Time (E) |
|---|---|---|---|
| Lint | `npx eslint` (Node 20) | 1 | 1.5 to 2 min |
| Types | `npx tsc --noEmit` (Node 20) | 1 | 2 min |
| Unit | `npm run test:unit -- --maxWorkers=10` (Node 24, as CI) | 10 | 3 to 4 min (CI's 1,818 worker-seconds / 10) |
| Node tests | `npm run test:node` | 1 | under 1 min |
| Build (only if routes, server or client boundary changed) | `npm run build` | 4 | 3 min |
| Python | `cd ppt-service && python -m pytest tests/ -q` | 1 | 3 to 6 min, measure at 07:00 |
| Prisma (only if schema or migrations changed) | `npx prisma validate && npx prisma format`, plus a scratch Postgres (`docker run --rm`) for `migrate deploy` | 2 | 2 min |
| **Whole gate, run in parallel** | `gate-local.sh` | about 10 | **8 to 12 min** |

- Full gates run through a semaphore (`flock`): **8 at once** (8 x 10 cores = 80). A ninth waits. At 8 GB each that is 64 GB of RAM, well inside 160 GB.
- A lane's fast loop (the changed test files only, `vitest related`) is not limited and takes under 30 seconds.
- Gate demand: 27 lanes x about 2.2 waves x 1.5 runs = about 90 full runs x 10 min / 8 slots = **about 115 minutes of gate time spread over 13 hours**. No lane waits long except at deadlines.
- Node 20 and Node 24 are installed side by side (CI uses 24 for unit tests and 20 for lint, types and build).
- `*.pg.test.ts` tests run against a scratch Postgres container (`--rm`, same image tag as `docker-compose.yml`). They are skipped in CI, so the local run is the only run.
- The integrator runs the full gate on the **merged wave snapshot** before opening the wave MR, so the CI run is expected to pass first time (target: 5 of 6 full MR pipelines pass first time).
- The three tools (`gate-local.sh`, `bootstrap-lanes.sh`, `pg-scratch.sh`) are prepared on Thu 8 Oct and kept untracked in `artifacts/day1/tools/` (the repo's convention for evidence folders). They are not committed, so they cannot ride into R1.

### 3.5 Slot demand by block (option D, with !376)

| Block (IST) | What runs | Slot-min | Capacity | Load |
|---|---|---|---|---|
| 07:00 to 09:30 | !376, F02-MIN and N09 MR pipelines (49), three `next` pipelines (72), L00's own pipelines (30) | about 155 | 600 | 26 percent |
| 09:30 to 12:20 | 19 lane MRs: 10 for S1 and 9 contracts (171), S1 wave MR (24.5), S1 `next` (24) | about 220 | 680 | 32 percent |
| 12:20 to 15:05 | 15 lane MRs (135), R-A wave MR (24.5), R-A `next` (24) | about 185 | 660 | 28 percent |
| 15:05 to 18:45 | 21 lane MRs (189), R-B wave (24.5), R-B `next` (24) | about 240 | 880 | 27 percent |
| 18:45 to 21:20 | 14 lane MRs (126), R-C wave (24.5), R-C `next` (24) | about 175 | 620 | 28 percent |
| Re-runs, flakes, fix pushes | +30 percent | about 290 | | |

The runner has headroom everywhere. The risk is the **disk**, not the slots: the runner hit 100 percent on 6 Oct. Seven pushes add about 1.8 GB of images. Pre-flight P-C6 checks runner and staging VM disk before launch (the deploy refuses above 80 percent; `cleanup-next-disk` is the manual job).

---

## 4. Lanes

### 4.1 The 27 lanes

Waves: **W0** = 07:00 to 09:45 (contracts and the urgent release). **S1** = due 11:30 (Wednesday-safe set, trunk `wave/s1`). **A** = due 12:30, **B** = due 17:00, **C** = due 20:00 (all to trunk `wave/r`). Sizes are the plans' (S under 1 day, M 1 to 3 days, L longer); in agent-hours (E) S about 1, M about 2.5, L about 5. "Needs" lists the contract or lane work this lane must pull into its branch before it can finish. Dependencies only limit **merge and proof** order; every lane can start writing at 07:00 against the contracts in section 4.4.

| Lane | Name | Tasks in order (size, where it lands) | Needs |
|---|---|---|---|
| **L00** | CI | !376 merge (S, W0); pytest job (M, W0); wave rule (S, W0); SignupWizard timeout (S, W0). Lands with S1. Afterwards: runs integrator gates | - |
| **L01** | SCHED | F02-MIN (S, W0, **direct to `next`**); F02-REST (S-M, S1, no migration) | Owner's F02 SELECTs for the release, not the merge |
| **L02** | DECK-FRONT | N09 (S, W0, **direct to `next`**); N02-MIN (S, S1); T5 (L, B); T6.G (S-M, C); T7.I (M, C) | T5 needs Y1 (T4 shape), N09, N02-MIN. T6.G needs T5, T6.F. T7.I needs T5, T7.H |
| **L03** | SCHEMA | Schema pack: 9 migrations (M, W0); late-change migrations (S, A to C); scratch-DB receipts for every wave | - |
| **L04** | TOOLS | P3-00 (M, W0); M06 test, J11 fixture test, L14 blank-slide script (S each, S1); L14 empty-roster test (S, B, hunk to L10); N07-N08 inspector and e2e test (M, B); X1 synthetic-theme test and Playwright spec (M, C) | X1 needs J02, J09, J13, L01, M05 data paths |
| **L05** | JOBS | U1 contract (M, W0); N01.3-job (M, A); T6.F (L, B); K01 part (b) (M, C) | N01.3-job needs N01-MIN (S1). T6.F needs U1 and the T4 table. K01 needs N01.3-job |
| **L06** | THEME-SRV | U3 theme keys and Y3 theme API types (M, W0); J02.1 (M, A); J02.2 (M, B) | J02.2 needs P3-00 (U2) and J02.1 |
| **L07** | LOOK | J09.1 (M, A); J13.1 (M, B); N05 MR 3 title case (S, B); theme.py hunks for M05.1 and N07 (S, B/C) | J09.1 needs U3. J13.1 needs J02.1 merged (same file) |
| **L08** | THEME-UI | U5 Themes skeleton (S, W0); J02.3 (M, B); J09.2 (M, B); J13.2 (S, B); M05.2 (S, B); J02.4 (M, C, cut-first) | Y3. J09.2 needs J09.1. J13.2 needs J13.1. M05.2 needs M05.1 |
| **L09** | RENDER-CORE | N01-MIN (M, S1); M09 (S-M, S1); K04 `slide_keys` hunk (S, A); L13 names_list template (M, B); L01.2 allow-list hunk (S, B) | N01-MIN needs !374 merged into `wave/s1` first |
| **L10** | AR-WRITER | Y1 DeckResult shape (S, W0); T4 (M, A); T3.C (M, A); `{AR}` hunks for N01.3-job, T6.F, J01.A, K04, J02.2, L14, F11-B (B) and K01, M05.1, K10, W5C.1 (C) | T3.C needs T2's `saved-deck-migration.ts` (L11) |
| **L11** | SAVED-DECKS | Y4 readiness types (S, W0); T2 (M, A); T7.H (M, A); K11 planner and dry run (M, B) | K11 needs T2 and the J01.A tables |
| **L12** | SLIDE-EDITOR | T8 (M, A); K05.1 (M, B); K05.2 with K04.3 mount (L, B/C); K05.3 (S, C, cut-first) | K05.1 needs !374. K05.2 needs K05.1 and Y5 |
| **L13** | COPIES | Y5 copy API types (S, W0); K04-EARLY MR 1 (L, A); MR 2 conversion script (S-M, B); MR 3 components (M, B) | N01-MIN merged first (same Python files) |
| **L14** | GROUPING | T9 plus J05.1 core (M+M, A); T10, UI removals and J05.2 server and component (M+M, B); L13-node and L10-sort hunks (S, B) | J05.2 needs J05.1 |
| **L15** | PERMS | T13 (M, A); K07 (S-M, C) | K07 needs T13 |
| **L16** | STATS | T14.P (M, A); T14.Q (M, A) | Q needs P |
| **L17a** | LIVE-LINKS | J01.A (L, A); J01.B engine, scripts, routes, panel (M, B); J01.C (M, B); J01.D server (S, C) | J01.B needs J01.A. J01.C needs **J06.1 (L19) merged first**. J01.D needs J01.B proven on staging |
| **L17b** | LIBRARY | Y2 layout API types (S, W0); J04.1 (M, A); J01S.1 (M, B); W2P server (S, B); J10.1 inventory sheet (S, B) | J04.1 and J01S.1 need the J01.A tables (in the pack) |
| **L18** | LAYOUT-UI | J04.2 (M, B); J01S.2 (M, B); W2P UI (M, B); mounts for J06.2, J05.2, J01.B, J02.3 (S, B); J01.D UI (M, C, cut-first) | Y2. J04.2 needs J04.1. J01S.2 needs J01S.1. J06.2 needs J06.1 |
| **L19** | CARDS | J06.1 (M, A); L01.1 (M, A); L01.2 (M, B); N05 MR 1 and 2 (M, B); K10 (S, C); L01.3 and J07 (conditional, C) | J06.1 and L01.1 need P3-00 tools. L01.2 needs L01.1 |
| **L20** | WEEKLY | M08 test (S, S1); M01 (M, A); M02-M04 (M, B); M05.1 (M, B); N06 (conditional, B); W5C.1 Python (M, C); N07 poster hunk (S, C) | M01 and M05.1 need U3. W5C.1 needs M01 |
| **L21** | RULES | F10 (S, S1); L07 plus L08 (S, B); L09 (M, B); L10 backend (M, B); M05.1 rules hunk (S, B) | - |
| **L22** | SEATING | W5-A (M, A); W5-B (M, A); I03 (S, A); W5C.1 Node (M, C); W5C.2 (M, C); W5-D (M, C); W5C.3 (M, C, cut-first) | W5C.1 needs M01. W5-D needs W5-A and W5C.1 |
| **L23** | ROSTER | I02 (M, S1); F07 MR 1 (M, S1); F11-B (M, B); F07 MR 2 (conditional, B) | F11-B needs F11-A and F07 MR 1 |
| **L24** | IMPORT | F11-A (S, S1); F08 PALMS (M, S1); F08 Sponsor Excel (S, B) | F08 Sponsor Excel needs F11-A |
| **L25** | FIXES | K02 (M, S1); L11, L12, L06 (S each, S1, only if the check shows the defect); L04 (S-M, C); L15 sweep (M, C) | - |

Agent-hours per lane stay between about 5 and 13 across the 13-hour day, so no lane is the day's bottleneck on its own. The longest lane chains are L02 (T5 is L), L13 (K04 MR 1 is L), L17a (J01.A is L) and L12 (K05.2 is L).

### 4.2 Trap files: one owner lane per wave

Each file below is edited in a given wave by **exactly one** lane (the ones named). All other files are exclusive to one lane for the whole day (the `OWNS` line in each brief). The pre-built !373 and !374 are exempt: they merge first, into `wave/s1`, at 07:30, so every lane starts from them.

| Trap file or group | A (and S1) | B | C |
|---|---|---|---|
| `prisma/schema.prisma`, `prisma/migrations/**` | L03 | L03 | L03 |
| `{AR}`, `auto-generate/cutoff.ts`, `auto-generate/__tests__/**` | L10 | L10 | L10 |
| `{D}slide-manager/page.tsx`, `{C}slide-manager/**`, `useSlideDefinitions.ts` | L12 | L12 | L12 |
| `{A}slide-definitions/[slideId]/route.ts`, `clone/route.ts`, `slide-definitions/route.ts` | L13 | L12 | L12 |
| `chapter-layout-injection.ts`, `preview-slide/**`, `generate-bundle/route.ts`, `target-layout/route.ts`, `active-layout/route.ts`, `seedRoleDefaults.ts` | L17a | L17a | L17a |
| `{ML}[id]/route.ts` | L17a | L17b | L17b |
| `{ML}route.ts` | L17b | L12 | - |
| `managed-layout-catalog.ts`, `managed-starter-layouts.ts`, `layout-defaults.ts` | L17b | L17b | L17b |
| `{L}LayoutsEditor.tsx`, `{L}components/Editor*`, `useLayoutLibrary.ts` | L18 | L18 | L18 |
| `GenerateDeckPanel.tsx`, `PptDownloadHeaderButton.tsx`, `usePptGenerationJob.ts`, `{D}showrunner/page.tsx`, `{C}ppt/**`, `{C}showrunner/**` | L02 | L02 | L02 |
| `chapter-theme-payload.ts`, `chapter-theme-settings.ts`, `theme_runtime.py` | L06 | L06 | L06 |
| `{P}theme-presets.ts` | L06 | L07 | - |
| `theme.py`, `theme_titles.py` | L07 | L07 | L07 |
| `templates_weekly.py`, `templates_power_slot.py`, `member_intro_media.py` | L20 | L20 | L20 |
| `slide_templates.py`, `full_generation.py`, `master_layout.py`, `app.py` | L09 | L09 | L09 |
| `templates_misc.py` | L25 | L09 | L25 |
| `templates_content.py` | - | L19 | L19 |
| `linked_layout.py`, `reference_member_cards.py`, `standard_people.py`, `templates_person.py`, `templates_sponsor_card.py`, `meeting_config.py` | L19 | L19 | L19 |
| `{P}generators/rules-based.ts`, `rules-based-counts.ts` | L21 | L21 | L22 |
| `{P}champion-pages.mjs` | L14 | L21 | - |
| `designation-core.mjs`, `designation-slide-count.mjs`, `slide-numbering.ts` and `.mjs`, the two role previews, `slide-health/route.ts`, `{A}settings/route.ts` | L14 | L14 | L22 |
| `assignments/page.tsx`, `RoleDefinitionDialog.tsx`, `slide-rules/page.tsx`, `ChapterPPTDefaultsTab.tsx` | L14 | L14 | L15 |
| `authorization/**`, `role-definitions/**`, `role-definition-mutations.ts`, `role-page-options.ts` | L15 | - | L15 |
| `{P}role-slide-mapping-service.ts` | L15 | L12 | - |
| `{P}build-chapter-generated-slides.ts` | L16 | L05 | - |
| `{P}jobs/types.ts`, `ppt_jobs/**` | L05 | L05 | L05 |
| `{P}types.ts` | L19 | L09 | L25 |
| `{P}master-layout.ts` | L19 | L17a | - |
| `bni-fetch/submit/route.ts` | L23 | L23 | - |
| `import/report-types.ts`, `import/validator.ts` | L24 | L23 | - |
| `{D}seating/page.tsx` and the seating files | L22 | L22 | L22 |
| `src/lib/role-defaults.*` | - | L09 | - |

**Follow-through exception.** A lane that **deletes or renames** a file may remove the import and usage lines of that file in any other file (pure removal, up to 30 lines per file, listed in its brief). Used by L10 (saved-deck removal in `slide-manager/page.tsx` and `GenerateDeckPanel.tsx`) and L02 (T5 removes the panel mount in `slide-manager/page.tsx`). The integrator expects these hunks to merge on their own.

### 4.3 Hand-overs (small commits for a file you do not own this wave)

The requesting lane keeps **two refs**: `lane/<id>-<name>` (everything, used for its own gate, so the code compiles and the tests pass) and `lane/<id>-<name>-mr` (the same history **without** the HANDOVER commits; this is the MR source). A hunk is its own commit titled `HANDOVER(<owner lane>): <task> <file>`, made **last** in the wave. The lane also pushes that one commit as `handover/<from>-to-<to>-<task>`. The integrator cherry-picks it into the trunk right after the owner lane's MR (section 7.1). The owner lane pulls the trunk and sees it. The owner never writes the requester's hunk; it only keeps its own edits clear of those lines.

| # | From -> To | Wave | File and hunk |
|---|---|---|---|
| H1 | L05 -> L10 | B (K01: C) | `{AR}`: N01.3-job `reportCutoff` pass-through (near line 625); T6.F warnings hunks (625 to 631, 770); K01 `pre_omitted_slides` (598 to 606) |
| H2 | L17a -> L10 | B | `{AR}`: J01.A `liveLayouts` and warnings merge (711 to 740) |
| H3 | L13 -> L10 | B | `{AR}`: K04 select (458), custom defs (512 to 547), copy step (after 551) |
| H4 | L13 -> L17a | A | Resolver call `withOriginalLayouts` in `chapter-layout-injection.ts`; preview-slide copy answers its original; `target-layout` leaves copies out |
| H5 | L13 -> L09 | A | `full_generation.py` `slide_keys` (225 to 228) and `build_slides_config` |
| H6 | L13 -> L14, L12 | B | `slide-health/route.ts` "Follows original" (L14); `slide-manager/page.tsx` rows and `DeleteWithCopiesDialog` mount and hook edits (L12) |
| H7 | L06 -> L10, L17a | B | `{AR}` `themePresetId`/`useDraft` (L10); `preview-slide` and `generate-bundle` `useDraft` (L17a) |
| H8 | L04 -> L10 | B | `{AR}` `enabled` flags off when the roster is empty (L14 MR 2) |
| H9 | L23 -> L10 | B | `cutoff.ts`: F11-B strict `meetingDate` (400 on 31 Feb) |
| H10 | L20, L19, L22 -> L10 | C | `{AR}`: M05.1, K10, W5C.1 hunks |
| H11 | L20 -> L21, L05, L07 | B | M05.1: `rules-based.ts` status-border pass-through (L21); `build-chapter-generated-slides.ts` (L05); `theme.py` border draw (L07) |
| H12 | L19, L20 -> L17b | A to C | Catalog data edits: M01 timer slot name, M02, J07, K10 welcome photo slot |
| H13 | L16 -> L15 | A | `chapter-action.ts`: the platform action line (T14.P). L14 -> L15: `role-definition-mutations.ts` initial `maxPerSlide` (T9) |
| H14 | L15 -> L17a | A | `preview-slide` one-line capability swap (T13) |
| H15 | L08 -> L18 | B | `LayoutsEditor.tsx`: Themes view mount (J02.3). Also L17a -> L18: Needs-your-decision panel mount (J01.B). L14 -> L18: `GroupingControl` mount (J05.2) |
| H16 | L09 -> L14 | B | `designation-slide-count.mjs`, `designation-core.mjs`, numbering and slide-health parity for `names_list` (L13). L21 -> L14: sort hook in `designation-core.mjs` (L10 backend) |
| H17 | L19 -> L09 | B | `slide_templates.py`: `_RECT_STANDARD_PERSON_TEMPLATES` allow-list (L01.2) |
| H18 | L25 -> L19 | C | `templates_content.py`: L15 conditional fix |
| H19 | L04 -> L20, L07 | C | N07-N08 fallbacks: `templates_weekly.py` line 820 (L20); `theme.py` lines 731 to 733 (L07) |
| H20 | L02 -> L12 | B | `slide-manager/page.tsx`: T5's one-line link to the Showrunner page (follow-through) |

### 4.4 Contracts, built first (map section 7, adjusted)

The full contract is in each owning lane's brief. Type-only contracts (Y1 to Y5) are tiny new files merged straight into the trunk by the integrator at 08:15, so consumers can import them.

| ID | Owner lane | Due | What it fixes | Removes |
|---|---|---|---|---|
| **U1** | L05 | 08:45 | **Warnings union.** `parseWarnings` (`{P}jobs/types.ts`) and `JobWarning`/`JobRecord.from_dict` (`{S}ppt_jobs/models.py`) accept every planned code (`SLIDE_OMITTED`, `MEDIA_SKIPPED`, `MEMBERS_NOT_SEATED`, `LAYOUT_LINK_BROKEN`, clubs-from-earlier-month, welcome-photo-missing, incomplete-extra) and **tolerate unknown codes**. Optional `omittedSlides` and `reportCutoff` on both sides. Old job files still load | `N01.2 -> T6.F -> J01.A`; lets L09, K10, W5C warn without a contract edit |
| **U2** | L04 | 09:15 | P3-00 tools only: `deck_diff.py`, `geometry_checks.py`, `tests/deck_geometry.py`, README (baseline routine). Baseline decks are made by the coordinator on staging at 06:30, before any merge | `P3-00 -> L01.1, J07, J06.1, J02.2, X1`; T1 |
| **U3** | L06 | 09:00 | Four optional theme keys (`memberGrid`, `timerBox`, `titleStyle`, `statusBorder`) with parse, defaults and accessors in `chapter-theme-settings.ts`, `chapter-theme-payload.ts` and `theme_runtime.py`, **plus every edit that L01.1, M01, J09.1 and M05.1 would make to those three files**. Consumers then only read | 14 + 6 parallel pairs |
| **U4** | L03 | 08:45 | Schema pack (4.5) | 77 parallel pairs on `schema.prisma` |
| **U5** | L08 | 08:15 | `ThemesScreen.tsx` with mount points for More options, Public logo and Status border, a nav entry, stub shapes (with Y3) | Takes J09.2, J13.2, M05.2 off the chain |
| **U6** | L10 | all day | **Decision: one lane owns `{AR}`** (no extraction MR). Other lanes hand over hunks (H1 to H10) | 54 parallel pairs on `{AR}` |
| **U7** | L12 | all day | **Decision: one lane owns `slide-manager/page.tsx`**; !373 first | 27 pairs |
| **U8** | Coordinator | - | Release-train split: section 2 | The clash between the 13/14 Oct deadlines and a one-day mass merge |
| **U9** | L02 | - | **Decision:** the theme picker (including "Active theme, draft changes") lives in T5's card options | `T5 -> J02.2` |
| **Y1** | L10 | 08:00 | `{P}deck-result-types.ts`: T4's GET shape `{ meetingDate, current, latestGood, buildStatus, canGenerate }` and `buildStatus` values `NOT_BUILT, BUILDING, READY, FAILED_EARLIER_KEPT, FAILED, EXPIRED` | T5 waiting on T4 |
| **Y2** | L17b | 08:00 | `{P}layout-api-types.ts`: impact, undo, revisions, preview-set, layout-migration, member-slides routes | L18 waiting on L17a/b |
| **Y3** | L06 | 08:00 | `{P}theme-api-types.ts`: draft, publish, switch-back, preview-set | L08 waiting on L06 |
| **Y4** | L11 | 08:00 | `{P}readiness-types.ts`: the readiness route answer | T7.I waiting on T7.H |
| **Y5** | L13 | 08:00 | `{P}copy-api-types.ts`: clone ("use again"), delete-all 409 list, restore, `copyOfSlideId` fields | L12 waiting on L13 |

### 4.5 Prisma migrations: schema pack plus two exemptions

Prisma applies folders in name order. Every migration here is additive and independent, so merge order does not matter for correctness. **L03 hand-writes all of them** (never `prisma migrate dev` against a database that lacks the siblings: it would generate a diff that drops other lanes' tables) and proves them on a scratch Postgres (`docker run --rm`): `migrate deploy` from empty; `migrate diff --from-migrations --to-schema-datamodel` is empty; `prisma validate`. Feature lanes carry **no** `schema.prisma` hunk.

| Folder (reserved) | Owner | Content | Ships in |
|---|---|---|---|
| `20261009120000_meeting_day_scheduling_for_all` | L01 (**exempt**, own MR, first) | Default `true`, UPDATE every row, clear `nextScheduledAt` | R1 |
| `20261010090100_member_waiting_for_bni` | L23 (**exempt**, inside I02's MR, S1) | `Member.waitingForBni Boolean @default(false)` | R2 |
| `20261010090200_slide_order_migration_backup` | L03 | T2 table | R3 |
| `20261010090300_ppt_deck_result` | L03 | T4 table and partial unique index | R3 |
| `20261010090400_profile_submission_reviewed_own` | reserved, **unused** (T12 not built) | - | - |
| `20261010090500_platform_deck_stats` | L03 | `PlatformSettings.deckStats Json?` | R3 |
| `20261010090600_slide_master_live_links` | L03 | `MasterLayoutRevision`, `LayoutMigrationBatch`, `LayoutMigrationItem` | R3 |
| `20261010090700_theme_drafts_versions` | L03 | 6 nullable columns on `ChapterThemePreset`, `ChapterThemeVersion` | R3 |
| `20261010090800_theme_public_logo` | L03 | `ChapterTheme.publicLogoAssetId String?` | R3 |
| `20261010090900_slide_copy_of` | L03 | `SlideDefinition.copyOfSlideId`, `archiveBatchId`, `archivedAt`, index (the gap spec calls the folder `slide_copy_links`; this name wins) | R3 |
| `20261010091000_slide_definition_revision` | L03 | K05.1 table | R3 |
| `20261010091100_seating_order_source` | L03 | `SeatingOrder.sourceOrderId String?` | R3 |
| `20261010091200` to `20261010099999` | L03 late changes | Anything a lane discovers it needs; request through the coordinator | R3 to R5 |
| `20261024090000_drop_ppt_sequence` | **not built today** | T3.C2 | later |

Textual conflicts will be in `model Chapter` (back-relation lines for the new tables). L03 keeps all of them in one block; the integrator keeps both sides on any conflict and re-runs `prisma validate`. The pack goes in `wave/r` with the contracts, **after** the S1 push, so I02 is the only extra migration in R2. Production applies migrations before the app swap and writes `backups/pre-migrate-*.sql` first; the coordinator confirms the file exists on the staging VM after every deploy that carries a migration.

---

## 5. Waves and timeline (Fri 9 Oct 2026, IST)

### 5.1 The waves

| Wave | Window | Lanes active | What must exist at the deadline | Push to `next` | Staging deploy (E) |
|---|---|---|---|---|---|
| **W0** | 07:00 to 09:45 | L00, L01, L02 (N09), L03, L04 (P3-00), L05 (U1), L06 (U3), L08 (U5), type contracts from L10, L11, L13, L17b | !376 merged; F02-MIN and N09 green; pack, U1, U3, U2, U5, Y1 to Y5 ready | 07:45 !376. 09:05 F02-MIN. 09:12 N09 | 09:35 |
| **S1** | to 11:30 | L01, L02, L04, L09, L20, L21, L23, L24, L25, plus !373 and !374 | Every S1 task green, wave MR green | 12:20 | 12:35 |
| **A** | to 12:30 | All R lanes, first deliverables | Section 4.1 "A" items; contracts merged in `wave/r` | 15:05 (after G2) | 15:20 |
| **B** | to 17:00 | All R lanes, second deliverables | Section 4.1 "B" items | 18:45 | 19:00 |
| **C** | to 20:00 | Remaining lanes | Section 4.1 "C" items; X1 tests | 21:20 (after the rehearsal) | 21:35 |

A lane that is not green by its deadline plus 45 minutes slides to the next wave. What slides past C becomes **Wave D** on Sat 10 Oct (Khushi's corrections go in the same wave).

### 5.2 Hour by hour

| Time | Event | Who |
|---|---|---|
| **Thu 8 Oct, evening** | Prerequisites (section 9): step B, owner answers, staging logins, tools on the Z840, owner SELECTs requested | Owner, coordinator |
| 06:00 to 07:00 | Pre-flight: drift gate (P-C8), disk checks (P-C6), H01 check (T12), baseline decks Theme A, Theme B and the active theme from staging, `slidesCount` recorded, `wave/s1` and `wave/r` created from `BASE0`, worktrees made, `npm ci` warmed | Coordinator |
| **07:00** | **Launch all 27 lanes.** Briefs pasted (section 6) | Coordinator |
| 07:15 | !376 go/no-go (green MR pipeline, pass-list evidence) | Coordinator, Khushi |
| 07:30 | Integrator merges !373 and !374 into `wave/s1` (retargeted); announces "trunk updated" | Integrator |
| 07:45 | !376 merged to `next` (push 1). From now pipelines are faster | Coordinator |
| 08:00 | Type contracts Y1 to Y5 and U8 due; merged into `wave/r` | L10, L11, L13, L17b, L06 |
| 08:15 | U5 (Themes skeleton) due | L08 |
| 08:30 | F02-MIN and N09 MRs ready. Khushi reads both diffs (15 min each, checklist 8.2) | L01, L02, Khushi |
| 08:45 | U1 and the schema pack (U4) due | L05, L03 |
| 09:00 | U3 due. Owner's F02 SELECT results due | L06, owner |
| **09:05** | F02-MIN merged to `next` (push 2). **09:12** N09 merged (push 3) | Coordinator |
| 09:15 | P3-00 tools (U2) due | L04 |
| 09:30 | L00 pytest job and wave rule due. Baseline pytest result known | L00 |
| 09:35 | Both R1 pipelines deployed to staging. Coordinator records **X1** (the tip) | Coordinator |
| 09:45 | Integrator merges L00's branch into both trunks; lanes pull at 10:00 | Integrator |
| **09:45 to 10:45** | **V1: verify R1 on staging** (matrix 8.4, rows V1): F02 SQL on staging; N09 with a device clock set to Tue, Wed 07:00 and Thu | Khushi, one owner-team tester |
| **10:45** | **G1: R1 go/no-go.** Owner fast-forwards `main` to X1 | Owner |
| 11:00 to 11:15 | Production deploy of X1 (auto-rollback if the health check fails) | Pipeline |
| 11:15 to 12:00 | Production check: DB person runs the F02 SELECTs again (`nextScheduledAt` for Kronos within about 13 h; `BniFetchJob` rows with `triggerType = 'SCHEDULED'` appear within 12 h); Chapter Admin reads "Next scheduled fetch: in about N hours" | Owner, DB person |
| **11:30** | **S1 lane deadline** | S1 lanes |
| 11:30 to 12:00 | Integrator merges S1 lane MRs into `wave/s1` (order 7.1), runs the full local gate on the snapshot, opens the wave MR to `next` | Integrator |
| 12:00 to 12:15 | Wave MR pipeline (about 11 min). Khushi skims the diff and the evidence blocks | CI, Khushi |
| **12:20** | S1 merged to `next` (push 4) | Coordinator |
| 12:35 | S1 on staging. Coordinator records **X2 candidate** | Coordinator |
| **12:35 to 15:00** | **V2: verify S1 on staging** (matrix 8.4, rows V2), three seats in parallel | Khushi, two owner-team testers |
| **12:30** | **Wave A deadline.** Integrator merges R lane MRs into `wave/r` in the order in 7.1 (until about 13:30) | R lanes, integrator |
| 13:35 to 13:55 | Snapshot `wave/r-a`, full local gate (12 min), MR to `next`, full pipeline. The MR then **waits** (green) | Integrator, CI |
| **15:00** | **G2: R2 go/no-go** (rule 2.4) | Coordinator, Khushi, owner |
| 15:05 | R-A merged to `next` (push 5). 15:10 owner releases **R2** (FF `main` to X2). Production deploy about 15:30 | Coordinator, owner |
| 15:20 | R-A on staging | Pipeline |
| 15:20 to 15:50 | **Coordinator staging data steps** (log receipts): T2 dry run then `--apply`; T13 `add-showrunner-pages` dry run then apply; T14.Q dry run; confirm `backups/pre-migrate-*.sql` | Coordinator |
| **15:20 to 18:30** | **V3: verify R-A on staging** (matrix 8.4, rows V3): T2/T3, T4, T13 roles, T14, J01.A dark behaviour, K04 MR 1, T9 core, W5-A/B | Khushi, two testers |
| 15:30 to 16:00 | R2 on production: smoke by Khushi (Generate, Download, Slide Manager open) and I02/F07 evidence plan agreed with the DB person | Khushi, owner |
| **17:00** | **Wave B deadline.** Integration 17:00 to 18:00 | B lanes, integrator |
| 18:05 to 18:25 | Snapshot `wave/r-b`, gate, MR, full pipeline | Integrator, CI |
| 18:30 | **Stop-the-line check:** any S1 severity in V3 blocks the push. If clear: | Coordinator, Khushi |
| **18:45** | R-B merged to `next` (push 6). On staging at 19:00 | Coordinator |
| 19:00 to 19:45 | Coordinator staging data steps: `migrate-live-layouts` dry run, then `--apply` on the smallest staging chapter first, Kronos-staging last; `deck_diff` against the baseline decks must show **zero** differing slides; rollback rehearsal; K04.2, K11, J04.1 dry runs | Coordinator |
| **19:45 to 21:15** | **V5: LT21 rehearsal** (Plan A; X1, Phase 3 section X1). **No deploy and no push during it.** Plan B: Sat 10 Oct 10:00 | Chapter Admin, Showrunner, Khushi |
| **20:00** | **Wave C deadline.** Integration 20:00 to 20:50 (merged into `wave/r`, not pushed) | C lanes, integrator |
| 20:55 to 21:15 | Snapshot `wave/r-c`, gate, MR, full pipeline | Integrator, CI |
| **21:20** | R-C merged to `next` (push 7) once the rehearsal has ended. On staging at 21:35 | Coordinator |
| 21:35 to 22:30 | **V6: smoke of the final head** (critical paths only): Generate, Download, Slide Manager, Layouts, Themes, Seating, Assignments | Khushi |
| **22:00** | All lanes stop and report. Anything unfinished is listed for Wave D | Coordinator |
| 22:30 | End-of-day record: `main` sha, `next` sha, staging sha, MR table, verification tracker | Coordinator |
| Sat 10 Oct | **Wave D**: Khushi's corrections go back to lanes (section 8.5); LT21 rehearsal if not done; V7 verification of R-A and R-B items | Khushi, lanes |
| Mon 12 Oct | R2 fallback release (08:30 smoke, 10:30 release, absolute latest 18:00); last day for any production release before the Wednesday meeting | Owner |
| **Tue 13 Oct 20:00** | **Deploy freeze** until the 21:30 R&T lock has finished. Owner and coordinator watch the lock (Phase 1 section 3.1.6 d) | Owner |
| Wed 14 Oct | Before 09:00: Generate panel date reads 14 Oct. Meeting | Owner |

With the seven pushes, the 30-minute spacing rule holds: 07:45, 09:05, 09:12 (deliberate pair), 12:20, 15:05, 18:45, 21:20.

### 5.3 Critical path

**Deadline chain (clock):** !376 (07:45) -> F02-MIN and N09 green (08:30) -> merge (09:05) -> staging (09:35) -> V1 (10:45) -> owner release (10:45) -> production (11:15). Blocked by: step B, the owner's SELECTs, Khushi's V1.

**Build chain (longest):** U3 theme keys (09:00) -> J02.1 (A) -> J02.2 (B) -> J02.3 (B) -> R-B push (18:45) -> staging layout migration and diff (19:45) -> **LT21 rehearsal** (21:15). With the Themes skeleton (U5), J09.2, J13.2 and M05.2 run beside J02.3, so the chain is 4 merges deep: J02.1, J02.2, J02.3, X1 (map section 6, row D). **Second chain:** Y1 -> T4 (A) -> T5 (B, L) -> T6.G and T7.I (C) -> R-C push (21:20). **Third:** J06.1 (A) -> J01.C (B) and J01.A (A) -> J01.B (B) -> J01.D (C).

The day cannot finish earlier than the R-C push (21:20) plus V6. The earliest the **whole** result is verified is Sat/Mon.

### 5.4 What needs a human

| Item | Who | When |
|---|---|---|
| Step B, release mechanism, arm `PRODUCTION_DEPLOY_ARMED` decision | Owner | Before 09:00 |
| F02 SELECTs 1 and 2 (before R1). F07 SELECTs and a saved Sponsor Report page (for F07 MR 2). `PptSequence` default query (T2 Appendix A) | Owner or DB person | 09:00 (F02); 12:00 (others) |
| R1 and R2 releases (FF `main`) | Owner | 10:45, 15:10 |
| Real-role tests: Super Admin, Chapter Admin (Kronos), Showrunner, VP, leadership login without a designation, Chapter Admin of the second test chapter, plain member | Owner's team (accounts: P-O5) | V1 to V6 |
| PowerPoint walkthrough of every changed slide (PowerPoint on her own PC; the dev host has no licence) | Khushi | V1 to V7 |
| Staging data steps (`--apply` scripts) | Coordinator | 15:20, 19:00 |
| T14: official Global and India numbers entered on staging | Super Admin | V3 |
| **LT21 rehearsal** (Chapter Admin and Showrunner) | Owner's team and Khushi | 19:45 (Plan B: Sat 10:00) |
| Owner answers with no default: L05 slide and wording, J10 inventory approval, K11 reference deck, M10 sample deck | Owner | Any time; none blocks today |

---

## 6. Launch briefs (paste-ready)

How to launch a lane: paste **6.0** with the lane's four placeholders filled in (`ID`, `NAME`, `TRUNK`, `WAVES`), then paste the lane's block from **6.1**. Nothing else is needed.

### 6.0 Common header (every lane)

```text
You are lane {ID} {NAME} in the one-day PPT build of Fri 9 Oct 2026 for the Kronos BNI app.
Repo: G:\Projects\GoGreen. Shell: git-bash (not PowerShell) for anything scripted.
Plan: docs/plans/2026-10-09-ppt-execution-plan.md. Read sections 1, 4 and 6.0 now, then your block in 6.1,
then ONLY the spec sections your block names. Project rules: CLAUDE.md. Do not read other lanes' specs.

SCOPE AND LIMITS
- Paths under artifacts/day1/ live in the MAIN checkout (G:/Projects/GoGreen/artifacts/day1), not in your worktree. They are untracked: never commit them.
- Build only the tasks in your block, in the order given. Edit only files in your OWNS line.
  If a task needs a file you do not own, make a HANDOVER commit (plan section 4.3) and say so in the MR. Never edit it in your MR.
- You never touch staging, production, GitLab settings or any server. No production data. No real member names or real files in the repo.
- No new dependency unless your block says so; if one is unavoidable pin the exact version (no ^ or ~) and use npm ci.
- House rules: never truncate PPT text (shrink the font); title case; Weekly and R&T follow seating order; exact-match member names only;
  no fuzzy matching.

SET UP (once per delivery; names use the lane id and the wave letter w in {w0, s1, a, b, c})
  git fetch gitlab
  git worktree add .worktrees/{ID}-{NAME} -b lane/{ID}-{NAME}-{w} gitlab/{TRUNK}
  cd .worktrees/{ID}-{NAME} && npm ci && npx prisma generate
  Python lanes also: python -m venv .venv && . .venv/Scripts/activate && pip install -r ppt-service/requirements.txt -r ppt-service/requirements-dev.txt
SYNC: at every hour mark (:00) and whenever the coordinator posts "trunk updated", run
  git fetch gitlab && git merge gitlab/{TRUNK}
Resolve conflicts only in files you own. A conflict in a file you do not own: STOP and report it.

PER TASK (test-driven)
1. Check before building. You have no staging access: write the characterisation test locally and record what it shows.
   Where the block says "conditional", build the fix only if the test or the check shows the defect.
2. Write the failing test first. Run it. Confirm it fails for the stated reason. Quote the failure message in the commit body.
3. Make the smallest change that passes. Fast loop: run only the changed tests.
4. Gate: LANE_OWNS="<your OWNS globs>" G:/Projects/GoGreen/artifacts/day1/tools/gate-local.sh
   (lint, tsc --noEmit, test:unit, test:node, build if you touched routes or the server/client boundary,
   prisma validate if you touched schema, python -m pytest tests/ for ppt-service, plus a list of changed files outside OWNS).
   Never use --no-verify. A failing hook means fix the cause.
5. One commit per task. Conventional message. Body: failure quote, what changed. Last line exactly:
   Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

MR
  git push -u gitlab HEAD:lane/{ID}-{NAME}-{w}
  glab mr create --target-branch {TRUNK} --source-branch lane/{ID}-{NAME}-{w}
  Title: <type>(<scope>): <TASK-IDS> <summary under 60 chars> [{ID} {NAME}]
  Description sections: Why / What / Check-before-building result / (a) Technical evidence (the last 40 lines of the gate output and the
  names of the tests that failed first) / Staging checks for Khushi (role, exact steps, slides to open) / Hand-overs / Risks.
  The very last line of the description is exactly:
  🤖 Generated with [Claude Code](https://claude.com/claude-code)

STOP
- Stop when the MR pipeline is green. Do not merge, approve, or push to wave branches, next or main. The coordinator merges.
- Deadline: your block gives one per delivery. If you are not green by deadline + 45 min, report what is done and what is not.
- Heartbeat: every 30 minutes append one line to G:/Projects/GoGreen/artifacts/day1/status/{ID}.md: time, task, state, blocker.
- If a spec contradicts the code, follow the code, write the difference in the MR, and tell the coordinator in the heartbeat.

REPORT (your final message, exactly these headings)
Lane / Deliveries (task -> commit sha -> MR url) / Tests added or changed (names) / Gate result (pass, with timings) /
Differences from the spec / Hand-overs created / Staging checks for Khushi / Open questions / Risks.
```

### 6.0a Launch table (fill the placeholders from here)

`{ID}-{NAME}` is the slug in the branch (`lane/<slug>-<w>`) and the worktree (`.worktrees/<slug>`). `{w}` is the delivery letter: `w0`, `s1`, `a`, `b`, `c`. `TRUNK` is where the MR goes. Launch all 27 at 07:00.

| Lane | Slug | TRUNK for the first delivery | First branch |
|---|---|---|---|
| L00 | `l00-ci` | `wave/s1` | `lane/l00-ci-w0` |
| L01 | `l01-sched` | `next` (F02-MIN), then `wave/s1` | `lane/l01-sched-w0` |
| L02 | `l02-deck-front` | `next` (N09), then `wave/s1`, then `wave/r` | `lane/l02-deck-front-w0` |
| L03 | `l03-schema` | `wave/r` | `lane/l03-schema-w0` |
| L04 | `l04-tools` | `wave/r` (P3-00), `wave/s1` (S1 tests) | `lane/l04-tools-w0` |
| L05 | `l05-jobs` | `wave/r` | `lane/l05-jobs-w0` |
| L06 | `l06-theme-srv` | `wave/r` | `lane/l06-theme-srv-w0` |
| L07 | `l07-look` | `wave/r` | `lane/l07-look-a` |
| L08 | `l08-theme-ui` | `wave/r` | `lane/l08-theme-ui-w0` |
| L09 | `l09-render-core` | `wave/s1` | `lane/l09-render-core-s1` |
| L10 | `l10-ar-writer` | `wave/r` | `lane/l10-ar-writer-w0` |
| L11 | `l11-saved-decks` | `wave/r` | `lane/l11-saved-decks-w0` |
| L12 | `l12-slide-editor` | `wave/r` | `lane/l12-slide-editor-a` |
| L13 | `l13-copies` | `wave/r` | `lane/l13-copies-w0` |
| L14 | `l14-grouping` | `wave/r` | `lane/l14-grouping-a` |
| L15 | `l15-perms` | `wave/r` | `lane/l15-perms-a` |
| L16 | `l16-stats` | `wave/r` | `lane/l16-stats-a` |
| L17a | `l17a-live-links` | `wave/r` | `lane/l17a-live-links-a` |
| L17b | `l17b-library` | `wave/r` | `lane/l17b-library-w0` |
| L18 | `l18-layout-ui` | `wave/r` | `lane/l18-layout-ui-b` |
| L19 | `l19-cards` | `wave/r` | `lane/l19-cards-a` |
| L20 | `l20-weekly` | `wave/s1` (M08), then `wave/r` | `lane/l20-weekly-s1` |
| L21 | `l21-rules` | `wave/s1` (F10), then `wave/r` | `lane/l21-rules-s1` |
| L22 | `l22-seating` | `wave/r` | `lane/l22-seating-a` |
| L23 | `l23-roster` | `wave/s1` | `lane/l23-roster-s1` |
| L24 | `l24-import` | `wave/s1` | `lane/l24-import-s1` |
| L25 | `l25-fixes` | `wave/s1` | `lane/l25-fixes-s1` |

The coordinator creates `wave/s1` and `wave/r` from `BASE0` at 06:30 (P-C8), so every `git worktree add ... gitlab/{TRUNK}` works at 07:00. Lanes whose first delivery is a contract (`w0`) open a **second** branch for their next delivery from the then-current trunk.

### 6.1 Lane blocks

Path shorthand as at the top. `OWNS` lists are globs; anything not listed is not yours.

**L00 CI** (`TRUNK=wave/s1`, waves w0; also validate on a throwaway draft MR to `next` that is never merged)
- **Tasks:** (1) Review !376 and send the coordinator a one-paragraph go/no-go by 07:15 (is its pipeline green, is the pass-list evidence attached). The coordinator merges it. (2) Baseline: run `cd ppt-service && python -m pytest tests/ -q` on `gitlab/next`; write pass, fail, skip and duration to `artifacts/day1/baseline-pytest.txt`. (3) Add job `ppt-service-pytest` (plan 3.3 item 2). Known failures go in `ppt-service/ci-deselect.txt` as `--deselect` lines. `allow_failure: true` until the baseline is clean. (4) Add the wave rule (3.3 item 3). (5) SignupWizard 30 s timeout on the slow cases only (3.3 item 4).
- **Read:** plan section 3.3 and 3.4; `.gitlab-ci.yml` at `gitlab/next` (`unit-tests`, `lint-and-typecheck`, `build-verify`, `deploy-helpers-test`, `workflow:rules`); `docs/plans/2026-10-07-ci-speed-plan.md` (S1, S2, CVP-7); `ppt-service/requirements-dev.txt`.
- **OWNS:** `.gitlab-ci.yml`, `vitest.config.ts`, `vitest.setup*.ts`, `scripts/ci/**`, `ppt-service/ci-deselect.txt`, `src/components/signup/SignupWizard.test.tsx`.
- **Extra gates:** `bash scripts/tests/test-deploy-helpers.sh` and `bash scripts/tests/test-release-failure-paths.sh`. Prove with a CI lint dry run (token from the environment, never echoed) that an MR to `next` still has the full job set and an MR to `wave/*` has lint-and-typecheck (and pytest when `ppt-service/**` changed) only. Pin the image by tag and say in the MR how it can be pinned by digest later.
- **Deadline:** 09:30. After that: help the integrator run gates.

**L01 SCHED** (`F02-MIN` MR targets `next`; `F02-REST` targets `wave/s1`)
- **Tasks:** F02-MIN (S, deadline 08:30), then F02-REST (S-M, 11:30).
- **Read:** `docs/plans/2026-10-09-ppt-gap-specs.md` section 4, Task F02-MIN (lines 289 to 341); Phase 1 plan section 3, Task 1 (lines 118 to 243), especially 3.1.1, 3.1.4, 3.1.5, 3.1.6; map section 1b row F02.
- **OWNS:** `src/lib/bni-automation/**`, `worker/**`, `{A}bni-fetch/**`, `{C}bni-automation/**`, `prisma/migrations/20261009120000_*`, and in `prisma/schema.prisma` the single line `useMeetingDayScheduling @default(true)` (F02-MIN only).
- **Special:** F02-MIN is the **R1 release**: keep it exactly to the spec (two `commands.ts` edits, the migration with a `-- DOWN` block and `@default(true)`, one comment in `scheduler.ts`, four tests). No refactors, no extras. If the coordinator relays that Kronos is already on the ramp, do not ship the migration. Never enable a schedule on staging. F02-REST is Phase 1 Task 1 minus what F02-MIN did (`schedule.mode`, `schedule.upcoming`, `planned-fetches.ts`, the status route, `FetchStatusCard`), **with no migration**.
- **Extra gates:** `npm run test:unit` (includes `worker/src/**`); `npx prisma validate`.

**L02 DECK-FRONT** (N09 targets `next`; the rest `wave/s1` or `wave/r`)
- **Tasks:** N09 (S, 08:30, direct). N02-MIN (S, S1). T5 (L, B). T6.G (S-M, C). T7.I (M, C).
- **Read:** gap specs section 4 N09 (445 to 484) and N02-MIN (343 to 385); map section 0 findings 7 and 8; Phase 2 plan T4 (251 to 288, only to know the shape), T5 (291 to 335), T6 MR-G (338 to 376), T7 MR-I (380 to 422); plan 4.4 (U9, Y1, Y4).
- **OWNS:** `{C}ppt/**`, `{C}showrunner/**`, `src/hooks/usePptGenerationJob*`, `src/hooks/useShowrunner*`, `src/hooks/useDeckResult*`, `src/lib/showrunner/**`, `{P}default-meeting-date.ts`, `{D}showrunner/**`, `{A}meeting-builds/**`, `src/lib/validations/showrunner.ts`.
- **Special:** N09 includes `{D}showrunner/page.tsx` and its test (the page passes the latest build date and locks the picker), `meeting-data.ts`, both panels, the "Deck for ..." line, and the six-case time table. Nothing else (this is R1). N02-MIN: the header button must carry its own single download link. T5: code against the Y1 type file with a mock until T4 is in the trunk; new `GenerateDeckCard` and `useDeckResult`; delete `GenerateDeckPanel`, `MeetingBuildPanel` and their tests; deal with `PptDownloadHeaderButton` (a third Generate); keep the theme picker in Options, with "Active theme, draft changes" when the `useDraft` option exists (U9). Your hunk in `slide-manager/page.tsx` (a one-line link to the Showrunner page) is hand-over H20. T6.G: the manifest sits above Download. T7.I: uses Y4; no unseated list.

**L03 SCHEMA** (`TRUNK=wave/r`, w0 then late changes)
- **Tasks:** the schema pack (M, 08:45), then late-change migrations and a scratch-DB receipt after every wave snapshot.
- **Read:** map section 4 (lines 524 to 553); Phase 3 section 4.4; `docs/DEPLOYMENT.md` "Safe Database Migrations"; the migration paragraph of each task: Phase 2 T2 (167 to 212), T4 (251 to 288), T14 MR-P (672 to 713); Phase 3 J01 MR-A (297 to 309), J02 MR-1 (769 to 775), J13 (853 to 885), K05/K06 MR-1 (1002 to 1055), W5-B (1148 to 1178); gap specs 5.4 (527 to 576).
- **OWNS:** `prisma/schema.prisma` (after F02-MIN and I02), `prisma/migrations/2026101009*`.
- **Special:** exactly the nine folders in plan 4.5, each hand-written with a `-- DOWN` comment. Do **not** include F02 or I02 (exempt), T12 or T3.C2. Follow the repo convention for the `Chapter` back-relations and keep them in one block. Receipts in the MR: `prisma migrate deploy` from an empty scratch Postgres (`docker run --rm`) and from the `gitlab/next` migrations; `prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url <scratch>` is empty; `prisma validate`; `prisma format`.

**L04 TOOLS** (`wave/s1` for S1 items, `wave/r` for the rest)
- **Tasks:** P3-00 (M, 09:15, wave/r). M06 test, J11 fixture test, L14 blank-slide report script (S each, S1). L14 empty-roster rule test (S, B, as hand-over H8 to L10). N07-N08 inspector and e2e test (M, B). X1 synthetic-theme test and Playwright spec (M, C).
- **Read:** Phase 3 P3-00 (222 to 273) and X1 (1279 to 1301); gap specs 6.1 M06 (636 to 653), 6.9 J11 (826 to 844), 6.4 L14 (704 to 729), 6.8 N07-N08 (800 to 824).
- **OWNS:** `{S}scripts/**`, `{S}geometry_checks.py`, `{S}tests/deck_geometry.py`, `{S}tests/deck_media_check.py`, `{S}tests/test_deck_tools.py`, `{S}tests/test_deck_blank_report.py`, `{S}tests/test_media_deck_e2e.py`, `{S}tests/test_lt21_synthetic_theme.py`, `{S}tests/test_selected_member_masters.py`, `{S}tests/test_rnt_card_unchanged.py`, `{S}tests/test_p11_keepout.py`, `{S}tests/fixtures/**`, `tests/theme-lt21-rehearsal.spec.ts`, `tests/fixtures/baseline/**`.
- **Special:** P3-00 first and alone: **tools only, no app code**; the README holds the baseline routine (the coordinator makes the baseline decks). M06: if the check shows a wrong path, report it (L20 fixes). J11: fixture and test only; the keep-out value is a data edit for the owner. N07-N08 fallbacks are hand-over H19. X1 spec skips unless `STAGING_ADMIN_*` is set.

**L05 JOBS** (`wave/r`)
- **Tasks:** U1 contract (M, 08:45). N01.3-job (M, A). T6.F (L, B). K01 part (b) (M, C).
- **Read:** map section 7 U1 (line 670); Phase 1 plan Task 2 (244 to 307) B2 and B3; gap specs N01-MIN "Job-status schema hazard" (399 to 402); Phase 2 T6 MR-F (338 to 376); Phase 1 plan Task 5 (401 to 438); plan 1.2 row X1.
- **OWNS:** `{P}jobs/**`, `{S}ppt_jobs/**`, `src/app/api/ppt/jobs/**`, and `{P}build-chapter-generated-slides.ts` (wave B only).
- **Special:** U1 tests: `src/lib/ppt/jobs/__tests__/types-warnings.test.ts` (all codes accepted; an unknown code becomes a generic warning and the status stays valid; an old job file still parses) and `{S}tests/test_job_warnings.py` (round trip; unknown tolerated). The app deploys before ppt-service, so every new field is optional on both sides. N01.3-job: build on N01-MIN's `GenerationResult.omitted` and `isolate_slides`; add `omitted_slides` and `report_cutoff` to the job record and `_public_job`. T6.F: producers for `MEDIA_SKIPPED` only (route hunk is H1 to L10; `assets.py` is yours); register `MEMBERS_NOT_SEATED` but **build no producer** (W5-A). K01: `pre_omitted_slides` only (route hunk H1).

**L06 THEME-SRV** (`wave/r`)
- **Tasks:** U3 and Y3 (M, 09:00). J02.1 (M, A). J02.2 (M, B).
- **Read:** map section 7 U3 (line 672); Phase 3 L01 to L03 (516 to 551), M01 (693 to 722), J09 (818 to 852), M05 (886 to 920), only the theme-settings and payload parts; J02 MR-1 and MR-2 (769 to 779).
- **OWNS:** `{P}chapter-theme-settings.ts`, `{P}chapter-theme-payload.ts`, `{S}theme_runtime.py`, `{P}theme-presets.ts` (A), `{A}theme-presets/**`, `{A}theme/route.ts`, `{P}theme-api-types.ts`.
- **Special:** U3 must contain **every** edit that L01.1, M01, J09.1 and M05.1 would otherwise make to your three contract files, so those lanes only read. Behaviour does not change. J02.1: the migration is in the pack; routes `draft`, `publish`, `switch-back`; `PATCH` accepts `name` only; `resolveEffectiveChapterTheme(..., { useDraft })`. J02.2: `preview-set` route uses `geometry_checks.py` (U2). Your `{AR}` and `preview-slide`/`generate-bundle` hunks are H7.

**L07 LOOK** (`wave/r`)
- **Tasks:** J09.1 (M, A). J13.1 (M, B, after J02.1 is in the trunk). N05 MR 3 title case (S, B). `theme.py` hunks for M05.1 and N07 (S, B and C).
- **Read:** Phase 3 J09 (818 to 852), J13 (853 to 885); gap specs 6.6 N05 (755 to 781).
- **OWNS:** `{S}theme.py`, `{S}theme_titles.py`, `{P}theme-presets.ts` (B), `src/lib/chapter-public-logo.ts`, `src/app/meeting/[token]/page.tsx`, `src/app/profile/[token]/**`, `src/app/public/[token]/layout.tsx`, `src/app/public/[token]/page.tsx`.
- **Special:** The Theme A golden test (`test_theme_runtime.py::test_legacy_mode_is_byte_identical_to_no_chapter_theme`) must stay green. J13.1 falls back to the chapter name as text plus a warning (default B3).

**L08 THEME-UI** (`wave/r`)
- **Tasks:** U5 (S, 08:15). J02.3 (M, B). J09.2, J13.2, M05.2 (B). J02.4 (M, C, cut-first).
- **Read:** Phase 3 J02 MR-3 and MR-4 (781 to 795), the UI parts of J09, J13, M05; `docs/ux/workflows/W1-theme-setup.md`; Y3 in plan 4.4.
- **OWNS:** `{L}components/ThemesScreen.tsx`, `ThemeCard.tsx`, `ThemeStatusLine.tsx`, `ThemeTab.tsx`, `MoreOptions.tsx`, `{L}hooks/useChapterTheme.ts`, `{L}hooks/useThemePresetEditor.ts`, `src/constants/routes.ts`, `{D}settings/page.tsx`, `{C}settings/PptLayoutOptionCard.tsx`.
- **Special:** new UI goes in new files. Your `LayoutsEditor.tsx` mount is hand-over H15. Accessibility is part of the spec (polite live region, no `window.confirm`, text badges, read-only users see disabled controls with a sentence). J02.4 removes working paths: build it last and keep it small.

**L09 RENDER-CORE** (`wave/s1` for N01-MIN and M09, `wave/r` after)
- **Tasks:** N01-MIN (M, S1). M09 (S-M, S1). K04 `slide_keys` hunk (S, A, from H5). L13 `names_list` template and Node data (M, B). L01.2 allow-list hunk (S, B, from H17).
- **Read:** gap specs N01-MIN (388 to 442), 6.2 M09 (655 to 678), 6.3 L13 (680 to 702), 5.4 Python parts (527 to 576).
- **OWNS:** `{S}slide_templates.py`, `{S}full_generation.py`, `{S}master_layout.py`, `{S}app.py`, `{S}templates_misc.py` (B), `{P}types.ts` (B), `src/lib/role-defaults.*` (B), `scripts/ppt/success-story-names-list.ts`.
- **Special:** wait until !374 is in `wave/s1` (07:30) before editing the entry loop; review your diff with `git diff -w`. `isolate_slides=False` is the default and only `generate_full_deck` passes `True`. All seven tests in the spec. M09: list the red objects first and fix only what the check names. L13: coordinate the counting hunks with L14 through H16; add `names_list` to the J05 exclusion list.

**L10 AR-WRITER** (`wave/r`)
- **Tasks:** Y1 (S, 08:00). T4 (M, A). T3.C (M, A). Hunks from other lanes (H1 to H10) in wave order, B and C.
- **Read:** Phase 2 T3 (213 to 250), T4 (251 to 288), Appendix A (745 to 778); map section 3 `{AR}` row (hunk lines); gap specs 6.4 L14 MR 2 (704 to 729), 6.12 F11-B cutoff (893 to 913).
- **OWNS:** `{AR}`, `src/app/api/ppt/auto-generate/**`, `docker-compose*.yml`, `.env.example`, `{P}deck-result.ts`, `{P}deck-result-types.ts`, `{A}ppt/deck-result/**`, `src/hooks/usePptAutoGenerate*`, `{A}ppt-sequences/**`, `{P}apply-ppt-sequence.ts`, `src/hooks/usePptSequences*`, `{D}slide-manager/SequencesPanel.tsx`.
- **Special:** T4 first (Y1 file at 08:00). T3.C waits for L11's `saved-deck-migration.ts` (09:30). T3.C deletes the saved-deck code and cleans the `pptSequence` mock in **five more** `auto-generate` tests (`route-chapter-theme`, `route-deck-cutoff`, `route-deck-type`, `route-job-submission`, `route-referral-past-month`); it includes the follow-through removal in `slide-manager/page.tsx` and `GenerateDeckPanel.tsx` (pure removal, up to 30 lines each). Config: `PPT_JOB_RETENTION_SECONDS=259200`, `PPT_JOB_MAX_READY=30`. Keep `artifacts/day1/ar-ledger.md` with one line per hunk (source lane, region, commit).

**L11 SAVED-DECKS** (`wave/r`)
- **Tasks:** Y4 (S, 08:00). T2 (M, first part due 09:30). T7.H (M, A). K11 planner and dry run (M, B).
- **Read:** Phase 2 T2 (167 to 212), Appendix A (745 to 778), T7 MR-H (380 to 422); Phase 3 K11 (1082 to 1109).
- **OWNS:** `{P}saved-deck-migration.ts`, `scripts/ppt/retire-saved-decks.ts`, `{P}readiness.ts`, `{P}readiness-types.ts`, `{A}ppt/readiness/**`, `src/lib/bni-automation/rt-lock-status.ts`, `src/lib/slide-manager/section-merge-map.ts`, `scripts/ppt/migrate-sections.ts`.
- **Special:** T2's `saved-deck-migration.ts` keeps the frozen copy of `resolveDeckSlideOrder`; K11 copies from it. The script has `--dry-run`, `--apply`, `--rollback`. T7.H builds only the "seating published?" check, not an unseated list. K11 `--apply` is implemented but must say "do not run until the owner names the reference deck".

**L12 SLIDE-EDITOR** (`wave/r`)
- **Tasks:** T8 (M, A). K05.1 (M, B). K05.2 with the K04.3 mount (L, B/C). K05.3 (S, C, cut-first).
- **Read:** Phase 2 T8 (423 to 455); Phase 3 K05/K06 (1002 to 1055); gap specs 5.4 UI part (527 to 576); plan 4.3 H6, H20; Y5.
- **OWNS:** `{D}slide-manager/**`, `{C}slide-manager/**`, `src/hooks/useSlideDefinitions.ts`, `{C}ui/status-list.tsx`, `src/lib/ui/pending-saves.ts`, `{A}slide-definitions/[slideId]/undo/**`, `{A}slide-definitions/[slideId]/role/**`, and in wave B/C `{A}slide-definitions/[slideId]/route.ts`, `{P}role-slide-mapping-service.ts`, `{ML}route.ts`.
- **Special:** !373 (K03) is already in `wave/s1`. T8 builds `status-list.tsx` and `pending-saves.ts`; K05.2 reuses them. K05.1 imports `isLayoutCompatible` from !374 and answers **422**. You own `slide-manager/page.tsx` for the whole day; other lanes only hand you hunks.

**L13 COPIES** (`wave/r`)
- **Tasks:** Y5 (S, 08:00). K04-EARLY MR 1 (L, A). MR 2 conversion script (S-M, B). MR 3 components (M, B).
- **Read:** gap specs section 5 K04-EARLY, all of it (486 to 630); Phase 3 K04 (947 to 1001) only for what it adds; plan 4.3 H3 to H6.
- **OWNS:** `{P}copy-follows-original.mjs`, `{P}copy-api-types.ts`, `{A}slide-definitions/[slideId]/route.ts` and `clone/route.ts` and `slide-definitions/route.ts` (wave A), `{A}slide-definitions/[slideId]/delete-all/**`, `{A}slide-definitions/restore/**`, `{D}slide-manager/DeleteWithCopiesDialog.tsx`, `scripts/ppt/convert-clones-to-linked.ts`.
- **Special:** N01-MIN must be in the trunk before you touch Python (same files; your hunk goes to L09 as H5). No new table: `archiveBatchId`. The migration is in the pack. Default conversion scope: Welcome Visitors only. Hunks for `{AR}`, the resolver, `preview-slide`, `slide-health`, `slide-manager/page.tsx` are H3, H4, H6. Status code for the layout guard: 422.

**L14 GROUPING** (`wave/r`)
- **Tasks:** T9 plus J05.1 core (M+M, A). T10, the UI removals and J05.2 server and component (M+M, B). Hunks H16 (B).
- **Read:** Phase 2 T9 (456 to 494), T10 (495 to 530); Phase 3 J05 (438 to 476); gap specs 6.3 (the `names_list` exclusion); plan 1.1 rows 1 and 2.
- **OWNS:** `{P}generators/designation-core.mjs`, `{P}designation-slide-count.mjs`, `{P}slide-numbering.ts`, `{P}slide-numbering.mjs`, `{P}member-grouping.*`, `{P}draft-role-mapping-preview.ts`, `{P}new-role-template-preview.ts`, `src/app/api/ppt/slide-health/route.ts`, `{A}settings/route.ts`, `{A}member-slides/**`, `{P}champion-pages.mjs` (A), `scripts/ppt/report-capacity-conflicts.ts`, `{D}assignments/page.tsx`, `{C}roles/RoleDefinitionDialog.tsx`, `{C}roles/DisplayModeSelect.tsx`, `{D}slide-rules/page.tsx`, `{C}settings/ChapterPPTDefaultsTab.tsx`, `{L}components/GroupingControl.tsx`.
- **Special:** the model is J05's `settings.memberSlides { grouping, multiCap 2..8 }` (absent key means legacy). The four places that count slides change together with a parity test. The exclusion list is sponsor, presenter, champions and `names_list`. T9's UI removals ship in B **with** the chapter-wide control. T10 makes no change to `designation-core.mjs` (a comment only in the plan: skip it). Your `LayoutsEditor` mount is H15.

**L15 PERMS** (`wave/r`)
- **Tasks:** T13 (M, A). K07 (S-M, C).
- **Read:** Phase 2 T13 (615 to 671); gap specs 6.10 K07 (846 to 868); map section 3 last paragraph (the 16 test files that assert `roles.manage`).
- **OWNS:** `src/lib/authorization/**`, `{A}designations/route.ts`, `{A}role-definitions/**`, `{P}role-slide-links-route.ts`, `{P}role-slide-mapping-service.ts` (A), `src/lib/roles/role-definition-mutations.ts`, `{C}roles/role-page-options.ts`, `scripts/ppt/add-showrunner-pages.ts`, `src/hooks/useRoleSlideLinks.ts`, and (C) the Assignments files for K07.
- **Special:** Showrunner reading defaults: yes, yes, yes (every change stamped with who made it). Include the Showrunner-only header-button question in the MR for the owner. The script has `--dry-run` and `--apply`. You receive H13 (the `chapter-action.ts` line from L16 and the `role-definition-mutations.ts` hunk from L14) and you send H14 (the `preview-slide` one-liner to L17a).

**L16 STATS** (`wave/r`)
- **Tasks:** T14.P (M, A). T14.Q (M, A).
- **Read:** Phase 2 T14 (672 to 713).
- **OWNS:** `src/app/admin/global-settings/page.tsx`, `src/app/api/admin/deck-stats/**`, `{P}stat-icons.ts`, `scripts/ppt/mark-stats-overrides.ts`, `{D}slide-manager/fields/StatListField.tsx` (this one file only), `{P}build-chapter-generated-slides.ts` (wave A only).
- **Special:** your `chapter-action.ts` line is H13. Existing chapter stats become the chapter override on day one, so no deck changes.

**L17a LIVE-LINKS** (`wave/r`)
- **Tasks:** J01.A (L, A). J01.B engine, scripts, routes and panel component (M, B). J01.C (M, B, only after J06.1 is in the trunk). J01.D server part (S, C).
- **Read:** Phase 3 J01 (277 to 356), all four MRs; plan 4.3 H2 to H4, H15; Y2.
- **OWNS:** `{P}chapter-layout-injection.ts`, `src/app/api/ppt/preview-slide/**`, `src/app/api/ppt/generate-bundle/route.ts`, `{A}slide-definitions/target-layout/route.ts`, `{A}active-layout/route.ts`, `src/lib/seedRoleDefaults.ts`, `{ML}[id]/route.ts` (wave A), `{P}live-layout-migration.ts`, `src/lib/json-equal.ts`, `scripts/ppt/migrate-live-layouts.ts`, `{A}layout-migration/**`, `{P}master-layout.ts` (B), `{P}member-slides-settings.ts`, `{L}components/NeedsDecisionPanel.tsx`.
- **Special:** the switch is `Chapter.settings.liveLayouts` and is **off** for every existing chapter; the migration script is the only thing that turns it on. The `LAYOUT_LINK_BROKEN` code is already in U1. J01.D: skip the per-role subtitle bullet (T10 did it). The panel is a new component; its mount is H15.

**L17b LIBRARY** (`wave/r`)
- **Tasks:** Y2 (S, 08:00). J04.1 (M, A). J01S.1 (M, B). W2-PREVIEW server part (S, B). J10.1 inventory sheet (S, B).
- **Read:** Phase 3 J04 (360 to 397), J01-S (398 to 437), W2-PREVIEW (552 to 579), J10 (921 to 944, J10.1 only).
- **OWNS:** `{P}layout-defaults.ts`, `{P}managed-starter-layouts.ts`, `{P}managed-layout-catalog.ts`, `{P}layout-api-types.ts`, `{ML}route.ts` (A), `{ML}[id]/**` (B), `{P}managed-layout-publication.ts`, `{P}layout-preview-set.ts`, `scripts/ppt/rename-legacy-layouts.ts`, `scripts/ppt/starter-inventory.ts`.
- **Special:** J10.1 prints the inventory sheet so the owner can approve it; **J10.2 is not built**. You apply the catalog data edits other lanes hand over (H12).

**L18 LAYOUT-UI** (`wave/r`)
- **Tasks:** J04.2 (M, B). J01S.2 (M, B). W2-PREVIEW UI (M, B). Mounts for J06.2, J05.2, J01.B, J02.3 (S, B). J01.D UI (M, C, cut-first).
- **Read:** Phase 3 J04 UI part, J01-S UI part (398 to 437), W2-PREVIEW UI part (552 to 579), J06 MR 2 (477 to 515), J01 MR-D (332 to 337); `docs/ux/workflows/W2-layouts.md`; Y2.
- **OWNS:** `{L}LayoutsEditor.tsx`, `{L}components/Editor*`, `{L}components/NewLayoutDialog.tsx`, `{L}components/PreviewStrip.tsx`, `{L}components/ApplyLayoutDialog.tsx` (delete), `{L}components/SlideTargetDropdown.tsx` (delete), `{L}hooks/useTargetLayout.ts` (delete), `{L}hooks/useApplyActiveLayout.ts` (delete), `{L}hooks/useLayoutLibrary.ts`.
- **Special:** put new UI in new files; keep each edit in `LayoutsEditor.tsx` small. J01.D UI removes Apply: build it last and mark it for release only after the production migration.

**L19 CARDS** (`wave/r`)
- **Tasks:** J06.1 (M, A). L01.1 (M, A). L01.2 (M, B). N05 MR 1 and 2 (M, B). K10 (S, C). L01.3 and J07 (conditional, C).
- **Read:** Phase 3 J06 (477 to 515), L01 to L03 (516 to 551), J07 (580 to 603), K10 (1056 to 1081); gap specs 6.6 N05 (755 to 781).
- **OWNS:** `{S}reference_member_cards.py`, `{S}standard_people.py`, `{S}linked_layout.py`, `{S}templates_person.py`, `{S}templates_sponsor_card.py`, `{S}templates_champions.py`, `{S}templates_content.py` (B, C), `{S}meeting_config.py`, `{S}theme_keepout.py`, `{P}master-layout.ts` (A), `{P}types.ts` (A), `{P}generators/data-driven.ts`, `{P}welcome-date.ts`, `{P}slide-style-overrides.ts`.
- **Special:** use the P3-00 tools (U2) in every test. The Theme A golden test stays green. J06.1 must reach the trunk **before** L17a's J01.C. J06.1 `memberFields` is optional. N05 MR 1 removes the "..." cut in `_fitted_card_text` (shrink to 8 pt, then wrap). L01.3 and J07 only if the audit or measurement fails. Hand-overs you send: H12 (catalog data), H10 (K10 `{AR}` hunk), H17 (`slide_templates.py` allow-list).

**L20 WEEKLY** (`S1` for M08, `wave/r` after)
- **Tasks:** M08 test (S, S1). M01 (M, A). M02-M04 (M, B). M05.1 (M, B). N06 (conditional, B). W5C.1 Python (M, C). N07 poster hunk (S, C).
- **Read:** Phase 1 Task 7 (471 to 502); Phase 3 M01 (693 to 722), M02-M04 (723 to 746), M05 (886 to 920), W5-C (1197 to 1249, Python parts); gap specs 6.7 N06 (783 to 798).
- **OWNS:** `{S}templates_weekly.py`, `{S}templates_power_slot.py`, `{S}member_intro_media.py`, `{P}member-card-layouts.ts`.
- **Special:** M08 is a regression test; fix only if it fails. M01 reads U3; the catalog edits are H12. M05.1 is shared: your files plus hand-overs H11. N06: build the fix only if the check shows a red line.

**L21 RULES** (`wave/s1` for F10, `wave/r` after)
- **Tasks:** F10 (S, S1). L07 plus L08 (S, B, one MR). L09 (M, B). L10 backend (M, B).
- **Read:** gap specs F10 (215 to 267); Phase 3 L07 (604 to 623), L08 (624 to 648), L09 (649 to 669), L10 (670 to 692).
- **OWNS:** `{P}generators/rules-based.ts` (A, B), `{P}rules-based-counts.ts`, `{P}champion-pages.mjs` (B), `{P}member-sort.mjs`, `{P}rules/**`, `{P}slide-health.mjs`.
- **Special:** F10 merges first; keep the existing `prisma.monthlyScore.findMany` calls in place (ten tests mock them). L10's `designation-core.mjs` hook is H16. M05.1's `rules-based.ts` pass-through arrives as H11.

**L22 SEATING** (`wave/r`)
- **Tasks:** W5-A (M, A). W5-B (M, A). I03 (S, A). W5C.1 Node (M, C). W5C.2 (M, C). W5-D (M, C). W5C.3 (M, C, cut-first).
- **Read:** Phase 3 W5-A (1114 to 1147), W5-B (1148 to 1178), I03 (1179 to 1196), W5-C (1197 to 1249), W5-D (1250 to 1276).
- **OWNS:** `{D}seating/**`, `{C}seating/**`, `{A}seating/**`, `{P}seating-members.ts`, `src/lib/seating/**`, `{P}interleave-positions.mjs`, `{P}member-runs.mjs`, and in wave C `{P}generators/rules-based.ts`, `{P}slide-numbering.ts` and `.mjs`, `{A}settings/route.ts`.
- **Special:** W5-A ships today, so the T6/T7 unseated warning is not built. First-run order default: fixed seats, then joining date, then A to Z by exact name. W5C.3 is behind a chapter flag. Your `{AR}` hunk is H10.

**L23 ROSTER** (`wave/s1` for I02 and F07 MR 1, `wave/r` after)
- **Tasks:** I02 (M, S1). F07 MR 1 (M, S1). F11-B (M, B). F07 MR 2 (conditional, B).
- **Read:** Phase 1 Task 14 (703 to 747); gap specs F07 (73 to 163), F11-B (893 to 913); map section 9 (F07 and I02 share `submit/route.ts`).
- **OWNS:** `src/app/api/internal/bni-fetch/submit/**`, `src/lib/import/roster-sync.ts`, `src/lib/import/html-parser.ts`, `{A}members/route.ts`, `src/lib/scoring/meeting-days.ts`, `{P}rules/photo-ring-color.mjs`, `src/lib/import/report-types.ts` (B), `src/lib/import/validator.ts` (B), `prisma/migrations/20261010090100_*` (inside I02's MR).
- **Special:** I02's migration is yours (exempt from the pack) and the first thing in your MR. F07 MR 1 only: recalculate after a good sponsor import, the `diagnostics` object (counts only, never names), the doubtful-parse guard. MR 2 only if the coordinator hands you a sanitised fixture. No fuzzy matching. The production `UPDATE` for named members is not yours. F11-B's `cutoff.ts` hunk is H9.

**L24 IMPORT** (`wave/s1` for F11-A and F08 PALMS, `wave/r` after)
- **Tasks:** F11-A (S, 08:00). F08 PALMS (M, S1). F08 Sponsor Excel (S, B).
- **Read:** gap specs F11-A (269 to 283), F08 (165 to 212).
- **OWNS:** `src/lib/dates/**`, `src/lib/import/excel-parser.ts`, `src/lib/import/processor.ts`, `src/lib/import/report-types.ts` (A), `{A}import/preview/route.ts`.
- **Special:** build test workbooks **in memory** from made-up data (header on row 7, gaps at columns 2, 7, 10, 13, 17, a Total row, one member with M above zero). Never commit real names or the real files. Do not change the `xlsx` version. Medical leave counts as attended (parity test with `aggregate.ts`).

**L25 FIXES** (`wave/s1` for K02 and the S1 checks, `wave/r` after)
- **Tasks:** K02 (M, S1). L06, L11, L12 (S each, S1, conditional). L04 (S-M, C, conditional). L15 sweep (M, C, conditional).
- **Read:** Phase 1 Tasks 8, 10, 11, 12, 13 (lines 503 to 540, 573 to 702); gap specs 6.5 K02 (731 to 753).
- **OWNS:** `{P}generators/birthdays.mjs`, `{S}templates_misc.py` (A and C), `src/lib/uploads/slide-content-upload.mjs`, `{P}bundle.ts`, `{P}types.ts` (C), `tests/unit/birthday-generator.test.mjs`, `{S}tests/test_r6_renewal_columns.py`, `{S}tests/test_investment_card_headers.py`.
- **Special:** L06, L11, L12, L04, L15 are "check first": write the test locally; build only if it fails. K02: force the stored extension to `.pptx` for `pptx_path` uploads and bake no link for a missing source (no silent button). The L15 conditional fix in `templates_content.py` is H18. `H01` gates the evidence for L04 and L06 on staging, not the code.

---

## 7. Coordinator runbook

### 7.1 The merge train

**What the coordinator and integrator do, in order, at every merge point.**

1. **Lane MR into the trunk.** Merge only when all hold: the cheap pipeline is green; the lane's report has arrived; the MR description has the evidence block; `git diff --name-only <trunk>...<lane branch>` lists nothing outside the lane's `OWNS` (the gate script prints this) except documented HANDOVER commits; Khushi has not put the label `hold` on it. Merge method: **merge commit, no squash** (one commit per task is Khushi's review unit and the hand-over cherry-picks need real commits).
2. **Order inside a trunk.** (a) Contracts: Y1 to Y5 and U8 (08:15), U5, U1, the schema pack, U3, U2 (09:15). (b) Lanes that delete or rename files: L10, L02, L18. (c) Trap-file owners: L12, L13, L17a, L14, L15. (d) Everything else by lane number. (e) Each hand-over branch goes **right after** the MR of the lane that owns the target file.
   **S1 order:** !373, !374, L00, L24, L23, L09, L21, L20, L25, L01, L02, L04.
   **Wave A order:** pack, P3-00, U1, U3, U5; then L15, L16, L11, L10, L14, L12, L13 (then H4, H5 straight after), L17a (then H14), L17b, L06, L07, L19, L20, L22, L05.
   **Wave B order:** L05 (T6.F) before L10 (so the `{AR}` hunks H1 to H9 follow their sources), L06 before L07, L17a before L17b before L18, L14 before L21, then the rest by number.
   **Wave C order:** L10 hunks first, then by lane number; L22 last (it owns `rules-based.ts` and the numbering files in C).
3. **After every merge:** write "trunk updated <sha>" in `artifacts/day1/coordination-log.md`. Lanes pull within 30 minutes. After every third merge the integrator runs `npx tsc --noEmit` and `npx prisma validate` on the trunk. If either is red, revert the last merge at once (`git revert -m 1`) and tell the lane.
4. **Snapshot.** At the wave deadline plus integration time the integrator cuts `wave/r-a` (or `-b`, `-c`; S1 uses `wave/s1` itself), runs the **full local gate** on it (12 minutes), and opens the wave MR to `next`. No commit is added after the gate unless it is a fix, and a fix re-runs the gate.
5. **Push rules.** The coordinator merges the wave MR only when: its pipeline is green; the previous `deploy-next` finished green; staging `/api/health` is OK and the VM disk is under 70 percent; the previous push is at least 30 minutes ago (not for the F02-MIN and N09 pair); no verification slot or the LT21 rehearsal is running; and, for R-A and later, the R2 decision has been made (section 2.4). After the merge: watch `glab ci view` until `deploy-next` shows its success line, then record the tip sha in the log as `P<n>`.
6. **Nobody else pushes to `next`.** Not Khushi, not the owner, not an agent. Agents cannot push to the wave branches either; the integrator does.

### 7.2 Conflicts

| Kind | What to do |
|---|---|
| A lane edited a file it does not own | Revert that hunk in the merge. Ask the lane for a HANDOVER commit. Do not merge the lane until it is clean |
| Two hunks in a trap file overlap | The integrator keeps both, runs the tests of both lanes' touched modules, and commits the resolution with a message naming both lanes. Time box: 15 minutes. After that, drop the later lane from this wave; it re-applies after the earlier one lands |
| `schema.prisma` back-relation lines | Keep both. `npx prisma validate`, then `migrate diff` against a scratch DB must be empty |
| `package.json` or lockfile changed | Reject. No lane adds dependencies today |
| Tests fail after a clean merge (semantic conflict) | The lane whose tests broke fixes it on its own branch; the integrator re-merges. The other lane is not blamed |
| `{AR}` hunk does not apply | L10 re-derives it from the sender's test (the sender's test is the specification) and tells the sender |

### 7.3 Failure handling

| Failure | Response |
|---|---|
| Lane cheap pipeline red | Lane fixes. If the cause is a flake (7.4) the coordinator presses retry once |
| Local gate red on the wave snapshot | Integrator bisects by lane (revert-and-run, most recently merged first) with the failing test only, drops the guilty lane from this wave, and notifies it. Re-gate |
| Wave MR full pipeline red | Read the failing job. A real failure: same as above, new snapshot, new MR. A flake: retry once. Never merge on red |
| `deploy-next` red on migration or health check (it auto-rolls back) | Stop all pushes. Read the deploy log. Fix forward in a new MR if the cause is clear within 20 minutes; otherwise revert the wave merge commit through an MR to `next` (never rewrite `next`) |
| Staging smoke fails after a good deploy | Same as above. Tell Khushi the slot is cancelled |
| Production deploy rolls back by itself | The owner and coordinator read the log. Stop all releases. No further push until the cause is known. Production stays on the previous tag |
| A lane agent dies or loops | Relaunch with its block plus "your branch is X; continue". After 45 minutes late, apply the slide rule (5.1) |

### 7.4 Flaky tests

- Known: `SignupWizard.test.tsx` (13 to 21 s per case against a 5 s default). L00 gives that file a 30 s case timeout. Other timeouts seen on 3 Oct: seating page, vouchers, DemoViewer.
- **Rule 1.** A pipeline that fails with only SignupWizard (or one of those four) failing: the coordinator presses **retry once** and logs it in `artifacts/day1/flake-log.md`.
- **Rule 2.** A second failure of the same test in the same day, or any failure of another test: it is a **real failure** until a local run of that file passes five times in a row.
- **Rule 3.** Nobody raises a global timeout, adds a global retry, or skips a test to get green. A quarantine (a `skip` with a TODO and the owner's name) needs the coordinator's written approval and is listed in the end-of-day record.
- **Rule 4.** The pytest job is advisory (`allow_failure: true`) until L00 shows a clean baseline. Until then the local pytest run on the snapshot is the gate. A Python test that fails locally never merges, whatever CI says.

### 7.5 When to pause lanes

Post "PAUSE" in the log. Lanes finish the current commit, push their branch, and stop.

- `next` pipeline red or `deploy-next` failing.
- Staging or runner disk above 80 percent, or the Z840 load above 90 percent for 10 minutes (the gate semaphore is in use; consider 6 instead of 8).
- More than three ledger violations in an hour, or a trap-file conflict storm.
- A production incident, or a production release in progress (pause pushes, not lanes).
- A spec contradiction that affects more than one lane: the coordinator decides, writes the decision in the log, and every affected lane restarts from that line.
- 22:00 (end of day).

### 7.6 Coordinator's other duties

- Keep four records in `artifacts/day1/`: `coordination-log.md` (every merge, push, pause, decision), `status/<lane>.md` (lane heartbeats), `ar-ledger.md` (L10), `verification.md` (one row per task: a, b, c, tester, date, link). `flake-log.md`.
- Run the **staging data steps** at the times in 5.2, each with a dry run first, a backup check, and a receipt in `artifacts/day1/receipts/`. No scratch containers or volumes are left on staging.
- Answer owner questions with a default; log the decision.
- Relay: the owner's SELECT results to L01 and L23; Khushi's corrections to lanes (8.5); "trunk updated" to everyone.

---

## 8. Khushi: verification checklists and guide role

### 8.1 What Khushi does and does not do

She **checks, verifies and guides**. She reads diffs, runs the three-part verification on staging, and sends corrections. She does **not** merge, push, edit a lane's files, or run `--apply` scripts. A task is PASS only when all three parts are recorded: **(a)** technical evidence in the MR, **(b)** a real-role test on staging by the named role (a person other than Khushi where possible), **(c)** her own PowerPoint walkthrough of the slides the task names (PowerPoint, not a viewer; reference decks from 14 Jul and 21 Apr 2026 where the task says so).

### 8.2 Before a merge (lane MR or wave MR, 10 minutes each)

1. The MR has all sections of the description (6.0) and the last line is the exact footer.
2. The evidence block shows the **failing test output first**, then the gate output with no skipped files.
3. The diff list matches the lane's `OWNS`; any hunk outside it is a HANDOVER commit.
4. No `--no-verify`, no skipped or deleted tests that the task did not name, no `console.log`, no secrets, no real names in fixtures.
5. PPT rules hold in the diff: no truncation (font shrinks instead), title case, seating order, exact-match names.
6. "Staging checks for Khushi" is concrete (role, steps, slides). If it is vague, she sends the MR back before merge.
7. For migrations: a `-- DOWN` block, additive only, and the scratch-DB receipt.
8. She adds the label `hold` if any item fails. The coordinator does not merge a held MR.

### 8.3 After every staging deploy (5 minutes)

1. The footer of the app shows the new short sha (or `/api/health`).
2. Sign in as Chapter Admin: open Showrunner, Slide Manager, Layouts, Seating, Assignments: no error page, no console error.
3. Generate a deck (Kronos) and download it once. Open it in PowerPoint: slide count equals the baseline `slidesCount` unless the release note says otherwise.
4. `backups/pre-migrate-*.sql` exists on the VM when the push carried a migration (coordinator confirms).
5. Write "deploy OK" or the failure in `verification.md`.

### 8.4 Verification matrix (what to do per task)

Roles: **CA** = Chapter Admin (Kronos staging), **SR** = Showrunner, **VP**, **SA** = Super Admin, **M** = plain member. Only tasks with a user-visible effect have a (b) or (c).

**V1 and V2: R1 and the Wednesday-safe set (S1)**

| Task | (a) Evidence to demand | (b) Real-role test on staging | (c) PowerPoint walkthrough |
|---|---|---|---|
| F02-MIN | Four tests. Staging SQL `SELECT "chapterId","isEnabled","useMeetingDayScheduling","nextScheduledAt" FROM "BniFetchSchedule"` shows `true` and NULL on every row. Backup file listed | After R1 on production: CA reads Settings, BNI Automation: "Next scheduled fetch" in hours, not days. Never enable a schedule on staging | None. Tue 13 Oct 21:30: watch `RT lock job created` then `RT lock job completed and is an effective lock` with the owner |
| N09 | Six-case time table passes | CA with the device clock at Tue 10:00, Wed 07:00, Thu 00:30 IST: Generate panel, Showrunner page and header button read 14, 14, 21 Oct and show "Deck for ..." | Welcome slide says 14 October 2026; Birthday slide covers 15 to 21 Oct |
| K03 (!373) | Its tests | CA: Assignments and Slide Manager no longer show "No role linked" on custom and copied slides | None |
| N01.1 (!374) | Its tests | CA: choose an incompatible layout for a slide: a plain 422 message, nothing saved | None |
| N01-MIN | Seven pytest tests; log line `slide_omitted` with a diagnostic id; no file path in the log | SR generates a normal deck: slide count equals baseline | Open the locally built deck with one forced failure (MR artifact): neighbours intact, numbering in order |
| M09 | Shape listing before and after | SR reads the first three Weekly slides | No red card; the next-presenter text is readable |
| N02-MIN | Network tab: no `/download` request until Download is pressed, then exactly one | CA and SR: Generate, nothing downloads, one Download gives one file, reload keeps the result. VP or President via the header button: one link, one file | Unzip; the PPTX opens and is for the chosen meeting date |
| I02 | Migration and tests. Staging cannot fetch, so tests are the evidence | CA adds a member by hand and checks the protection state. After R2 and the owner's production update: the named member stays Active after the next scheduled fetch (owner and DB person) | Weekly and R&T lists include the member |
| F07 MR 1 | Four tests including "a successful SPONSOR submit recalculates scores once" | After R2 and the next SPONSOR job: CA of Kronos sees sponsor points not all zero on Traffic Lights. On staging: generate; Clubs slides list the expected members | Silver, Gold, Vilfredo and Diamond slides; Traffic Lights board; the "N Green - M Sponsors" line |
| F08 PALMS | Six tests. Local dry run on her PC against the real PALMS files (counts only, not committed) equals each file's Total row | CA of the second test chapter uploads a made-up PALMS file: preview says "Read N members. Header found on row 7"; import; Traffic Lights shows them | Re-upload a month for a member with `lifetimeSponsorships`, generate: the Clubs slide still lists them |
| F10 | Three tests; staging query 2 equals the slide's names | VP reads the Green Smiley slide and says yes or no | Slide count equals Slide Manager; a chapter with under 3 months of scores has no slide |
| F11-A | Test output only | None | None |
| K02 | Tests and the ZIP listing | CA and SR upload a small real `.pptx` to `slide_62b` and generate | Extract the ZIP; slideshow in PowerPoint: the button launches the child deck and returns. A file named `deck`: stored as `.pptx` or the grey "No presentation uploaded" pill |
| F02-REST | Tests | CA: Settings shows the mode and the upcoming fetches | None |
| L06, L11, L12, M08, M06, J11, L14 report (only if built) | The test or report output pasted | SR: R&T cards read 1-2-1s, Referrals, CEUs; Weekly timers; birthdays from the form | Open the named slides |

**V3: R-A (priority order: what the Wednesday or the next release depends on)**

| Task | (a) | (b) | (c) |
|---|---|---|---|
| T2 + T3.C | Dry run report on staging; Appendix A SQL; `--apply` receipt and the backup row for every chapter that had a deck | CA: Slide Manager has no "Saved decks"; Generate lists the same slides as the baseline | `deck_diff` baseline vs new: zero differing slides |
| T4 | A `PptDeckResult` row per generation with the right `meetingDate`; `/health` shows the retention numbers | SR generates; CA reads the same result from another browser; press Generate twice: one job | ZIP name is `BNI_Kronos_Meeting_<date>_Built_<date>_<HH-MM>.zip` |
| T13 | Test list incl. the renamed `roles.manage` tests | SR edits a role and links a slide; SR cannot use "Give login" or Roles & Logins; CA does all; VP is read-only | None. Owner confirms the reading (yes, yes, yes) |
| T14 | Tests; script dry run | SA enters Global and India numbers; CA edits a chapter override; chapters without one show platform numbers | Stats slides show the right numbers and icons |
| T8 | Tests | CA: Add Slide with a forced failure stays open with a message; double press makes one slide; copy and delete errors are visible | Keyboard only through Add, Copy, Delete |
| K04 MR 1 | Ten tests; `slideKeys` lists each copy at its own position | CA: "Use again" on Welcome Visitors; edit the original and generate; edit on a copy is blocked ("Edit original"); delete of an original lists its copies | Each copy sits at its own position with the original's content |
| J01.A, J02.1, J05.1 core (dark) | Resolver tests; with the switch off `deck_diff` is zero for Theme A and Theme B baselines | None (nothing visible) | None |
| W5-A, W5-B, I03 | Tests; first-run order function | CA and SR: an unseated active member is appended in Weekly and R&T; a departed member drops; Publish shows status and Undo; no power-team marker | Weekly and R&T order equals the seating chart |
| J06.1, L01.1, M01, J09.1 | Geometry checks pass; Theme A golden test green; zero diff against baselines | SR reads member slides with 1 to 8 people | Photo sizes match the table for each count; Weekly and R&T timers run in slideshow |
| T7.H | Route tests | CA: readiness answer shows "seating published?" | None |

**V4: R-B, then R-C**

| Task | (a) | (b) | (c) |
|---|---|---|---|
| T5 + T6.F | Tests; network log: one ZIP request per Download click | SR: open, Generate, Download (3 actions). President without the grant sees the status and the reason Generate is off. Leave during a build and come back from another browser: same job | Count actions for an unchanged week |
| J02.2 + J02.3 | Draft and publish tests; a trial deck equals the deck after "Use this theme" (`deck_diff` zero) | CA copies LT20, edits, previews, uses it, switches back; SR switches; VP sees disabled controls; two admins: a clear conflict message | Keyboard only; 1280 px and 400 percent zoom; forced-colours mode |
| J09.2, J13, M05 | Tests; border measurement numbers | CA: More options, public logo, border thickness | Samples in PowerPoint |
| J01.B + J01.C (staging apply) | Dry-run report; apply on the smallest staging chapter first; `deck_diff` zero; rollback rehearsal | CA: "Needs your decision" lists only real leftovers; each choice works; SR the same | Edit a layout (move the title 0.2 in), Save, generate: only slides using it change |
| J05.2 + T10 + removals | Parity tests; conflicts report | CA: set single or multi; per-role controls are gone and "Set in Layouts" links work | Group slides regroup as the report said |
| K05.1/.2, K04 MR 2/3, J04.2, J01S.2, W2P | Tests | CA and SR: one editor for every non-copy slide; copy rows and the delete dialog; Save shows the affected count; Undo restores | PowerPoint: changed slides only |
| L01.2, N05, L13, M02-M04, M05.1 | Geometry tests; no "..." in any template; names list test | SR reads member cards, Success Story (one slide, names only), Weekly media | Long names wrap; no overlap; media plays |
| K11 and K04.2 dry runs | Reports | Owner reads the old to new map | None |
| T6.G, T7.I, K01 (R-C) | Tests; the manifest sits above Download | SR seeds an omitted slide, a missing PPTX, then reads the list; readiness links go to the right page | Read the list as a non-technical person |
| X1 | Synthetic-theme test; Playwright spec | LT21 rehearsal (Phase 3 section X1), CA then SR | `deck_diff` zero after switching back to LT20 and LT19 |
| Seating extras, K10, K07, J01.D, J02.4, K05.3 (if built) | Tests | Role named in the MR | Slides named in the MR |

### 8.5 Sending corrections back

1. Khushi writes one note per defect in `artifacts/day1/corrections/<task>-<n>.md`: lane, task, role used, steps, **expected**, **observed**, a screenshot or the deck and slide number, and the severity.
2. Severity: **S1** blocks a release (wrong data, crash, lost data, security). **S2** fix in the next wave. **S3** note for the backlog.
3. The coordinator relays it to the lane (relaunch with the lane block plus the note; the same branch name with a `-fix` suffix). For S1 in S1 or R-A items the fix goes in before the next push; the lane re-runs the gate and sets the MR back to ready.
4. She re-tests only the corrected steps and updates `verification.md`. Two failed rounds on one defect: the coordinator reviews the spec with her.
5. If the staging check shows a "check first" task was never a defect, she writes "already works, evidence attached" and the task closes without code.

---

## 9. Prerequisites before launch

### 9.1 Owner

| ID | What | By | If late |
|---|---|---|---|
| **P-O1** | Swap Phase 4 **step B** done (`main` fast-forwarded to a `next` sha). Agree how a chosen sha is fast-forwarded (default: a maintainer push of one sha, allowed for the release). One dry run of the `main` pipeline shows `build` promotes images | Thu 8 Oct evening; hard stop Mon 12 Oct 12:00 | R1 and R2 cannot release. F02's deadline is Tue 13 Oct 20:00 |
| **P-O2** | `PRODUCTION_DEPLOY_ARMED`: set to `true` after the dry run (default), or keep `false` and play the manual `deploy` job at the release | Before 10:45 | Release by manual job |
| **P-O3** | Read-only production SELECTs: F02 steps 1 and 2 (Phase 1 section 3.1.1) before 09:00; F07 four SELECTs and a saved Sponsor Report page, and the `PptSequence` default query (Phase 2 Appendix A) before 12:00 | As stated | F02 cannot be released without its SELECTs. F07 MR 2 and T2 evidence wait |
| **P-O4** | Accept the defaults in section 1.4, or change a row | 06:30 Fri | Defaults stand |
| **P-O5** | Staging logins, each working behind Cloudflare Access: Super Admin; Chapter Admin (Kronos); Showrunner (a Leadership Team login with the designation); VP; a Leadership Team login with no designation; Chapter Admin of the second test chapter; a plain member | Thu 8 Oct evening | Tests in (b) wait |
| **P-O6** | People: Khushi at her PC with PowerPoint 09:00 to 22:30; two owner-team testers 09:30 to 21:30; the DB-access person on call 10:45 to 12:00 and 15:00 to 16:00 | Thu 8 Oct | Verification slides move to Sat |
| **P-O7** | Confirm the lane model (the memory note says Sonnet lanes; the trailer here says Opus 5.5), and the release windows | Thu 8 Oct | - |
| **P-O8** | Say whether H01 (the approval-gate MR) is on `next` (decides T12) | 06:30 Fri | T12 stays out |

### 9.2 Coordinator

| ID | What |
|---|---|
| **P-C1** | The Z840: Node 20 and 24 side by side, Python 3.12 with ffmpeg, Docker (`--rm` only), git-bash, Playwright browsers; free disk 300 GB; 27 worktree directories under `.worktrees/` |
| **P-C2** | `artifacts/day1/tools/`: `gate-local.sh` (CI-identical checks, `flock` semaphore of 8, prints files outside `LANE_OWNS`), `bootstrap-lanes.sh`, `pg-scratch.sh`. Tested on a dummy branch on Thursday. Untracked, so they never ride into R1 |
| **P-C3** | Baseline timings and results on `gitlab/next`: eslint, tsc, vitest, node tests, build, pytest. Update section 3.4 with the real figures |
| **P-C4** | GitLab: `wave/*` branches can be created and are unprotected; the coordinator can push to `next`; "pipeline must succeed" stays on; "skip outdated deployment jobs" is on; tokens for `glab` in the environment (never in logs) |
| **P-C5** | Lane briefs: section 6.0 plus each block copied into a launch list with `ID`, `NAME`, `TRUNK`, `WAVES` filled in |
| **P-C6** | Disk: runner under 60 percent; staging VM under 70 percent (run the manual `cleanup-next-disk` job if not); registry has room for about 2 GB. The runner hit 100 percent on 6 Oct |
| **P-C7** | At 06:30 on staging: generate and keep the Theme A (LT19), Theme B (LT20) and active-theme decks for the same meeting date, record `slidesCount` and `Chapter.lastDeckNumbering`, save hashes. Do this **before** any merge |
| **P-C8** | **Drift gate.** `git fetch gitlab && git log 8f6669b7..gitlab/next --stat`. If any code commit touched a trap file or a path a brief names, patch the brief. Re-run `git grep` on the key symbols the briefs name (Phase 3 section 13) |
| **P-C9** | The records folder `artifacts/day1/{status,corrections,receipts}` and `verification.md` with one row per task |
| **P-C10** | Staging access for the coordinator only: `psql` through the documented `dc exec db psql`, the health URL, the `deploy-next` log. Agents have none |
| **P-C11** | H01 check at 06:30: `git log gitlab/next -- 'src/app/api/chapters/[chapterId]/profile-submissions/[id]/route.ts'` |

---

## 10. Risks, fallbacks and "done"

### 10.1 Top risks

| # | Risk | Effect | Prevention | Fallback |
|---|---|---|---|---|
| 1 | **Step B or the fast-forward mechanism is not ready** | R1 and R2 cannot release; F02 misses Tue 20:00 | P-O1 on Thursday with a dry run | Hard stop Mon 12 Oct 12:00; the owner decides whether to accept the risk for F02 |
| 2 | **An R commit reaches `next` before the R2 decision** | R2 would carry unverified work | Only the coordinator pushes; checklist 7.1 item 5 | R2 becomes "R2-full" (2.4) |
| 3 | **Merge conflicts in trap files** | Lanes lose hours | Ledger, hand-overs, one `{AR}` writer, one page owner | Drop the later lane from the wave (7.2) |
| 4 | **Verification capacity** (3 seats against about 45 task rows) | Items stay unverified | Tiers: V1 and V2 for Wednesday; V3 and V4 Saturday and Monday; waivers need the owner | Nothing from R3 on goes to production unverified |
| 5 | **F02 migration effect on production** (it clears `nextScheduledAt` on every row and queues a fetch after deploy) | A fetch at 11:00 | Release outside the freeze; DB person watches; backup file checked | `rollback` job; the old code understands `true` |
| 6 | **CI flakes or a red `next`** | A push slips | Policy 7.4; local gate first | Pause pushes, fix forward |
| 7 | **L00 slips** (no cheap pipeline) | Lane MRs cost a full pipeline each | Fallback in 3.3 | Lanes push branches; integrator opens only wave MRs |
| 8 | **Contracts arrive late** | Lanes block | Type-only files at 08:00 to 08:15; lanes code against them | Lanes copy the type into their own branch and replace it on merge |
| 9 | **Spec and code disagree** | Wrong build | "Follow the code, write the difference" (6.0); drift gate | Coordinator decides, logs it |
| 10 | **Z840 overload** with 27 lanes | Slow gates | Semaphore of 8; pause rule 7.5 | Reduce to 6 concurrent gates |
| 11 | **Coordinator is one person** | A stall stops the day | Integrator agents; all rules written here | Khushi or the owner acts as the human coordinator for pushes only |
| 12 | **Data-order mistake** (T3.C reaches production before T2 `--apply`) | Saved decks lost for a chapter | Release table 2.2; backup rows; `--dry-run` first | T2's backup table restores |
| 13 | **LT21 rehearsal cannot run Friday night** | X1 not proven | Plan B Saturday 10:00 | Rehearsal on Monday; R5 waits |
| 14 | **Quality shortcuts under pressure** (tests skipped, truncation, fuzzy names) | Regressions | Khushi's 8.2 list; the lane header | `hold` label |

### 10.2 What is cut if the day slips (in this order)

1. **First cut (removes working paths or is behind a flag):** W5C.3, K05.3, J02.4, J01.D (server and UI), N07 fallback hunks.
2. **Seating extras:** W5C.1, W5C.2, W5-D (keep W5-A, W5-B, I03).
3. **Editor niceties:** K05.2, J01S.2, W2-PREVIEW UI, J04.2 (keep the servers K05.1, J01S.1, J04.1).
4. **Conditional fixes not yet proven by a check:** L01.3, J07, N06, L15, M05.2, M05.1, J09.2, J13.2.
5. **Showrunner polish:** T7.I and T6.G (keep T7.H and T6.F servers and the T5 card).
6. **Content niceties:** L13 (names list), K10, L10 sort backend, L09, F08 Sponsor Excel.
7. **T14.Q and T10** (keep T14.P and the contract).
8. **Never cut:** R1; the S1 set; the contracts and the schema pack; T2 to T5; T13; J01.A to J01.C; J02.1 to J02.3; J05.1; J06.1; L01.1 and L01.2; M01; K04-EARLY MR 1; W5-A.

A cut item is listed in the end-of-day record with its owner and new date. It is not a failure: it is Wave D.

### 10.3 What "done" means at the end of Friday

All of these, nothing less:

1. **R1 is in production** and checked: Kronos `nextScheduledAt` within about 13 h, scheduled jobs created, N09 date correct on the panel.
2. **R2 is in production**, or the owner has recorded the new date (Mon 12 Oct at the latest).
3. Every task in the build list is in one of three states, recorded in `verification.md`: **merged to `next`** with its MR evidence block; **cut** with an owner and a date; **not built** with the reason in section 1.3.
4. `next` pipeline is green at the final head; staging runs the head sha; the final head passed V6.
5. No unmerged lane work: every worktree is clean or its branch is listed.
6. The verification tracker has a row per merged task with a tester and a date for (a), (b), (c). A row is **PASS** only with all three. Friday night most rows are (a) only; that is expected and the plan says so.
7. The records exist: coordination log, flake log, `ar-ledger.md`, receipts for every staging data step, corrections folder.
8. `main` is at X2 or X1. Nothing else has reached production.

**Not "done":** a green compile, an MR that merged, or a task nobody opened on staging (`CLAUDE.md`: verify in prod before claiming done).

### 10.4 After day 1

Sat 10 Oct: Wave D corrections; V7 on R-A and R-B items; LT21 if not done. Sun 11: Khushi continues V4 items; the owner reads the J01.B, K04.2 and K11 dry-run reports. Mon 12: R2 fallback release; last day for any production release before the meeting; T2 `--apply` on production if R3 is planned for Thursday. Tue 13: freeze from 20:00; watch the 21:30 lock. Wed 14: before 09:00 check the date on the panel; meeting; record what failed. Thu 15 onward: R3, R4, R5 one at a time, each with the data steps in 2.6.

---
