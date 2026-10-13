# PPT task triage: what can ship on Saturday, what waits (9 Oct 2026)

> **Written:** 8 Oct 2026, night. **Updated (v3):** 9 Oct 2026, about 10:00 IST (v2: 01:00 IST). **Status:** planning only. No code, branch, MR or server was touched to write this.
> **Code read at:** `gitlab/next` `1e8dc972` (includes merged MR !376, the CI unit-test speed-up). Read with `git show gitlab/next:<path>`; the main checkout is stale.
> **Inputs:** [execution plan](2026-10-09-ppt-execution-plan.md) (section 3 CI, section 6 brief format), [Phase 1](2026-10-09-ppt-phase1-change-plan.md), [Phase 2](2026-10-09-ppt-phase2-change-plan.md), [Phase 3](2026-10-09-ppt-phase3-change-plan.md), [gap specs](2026-10-09-ppt-gap-specs.md), [dependency and file map](2026-10-09-ppt-dependency-file-map.md) (conflict matrix), [consolidated task list](2026-10-07-consolidated-task-list.md).
> **Owner decisions this file applies (8 Oct night):**
> 1. By **Saturday 10 Oct**, users can verify the slides and the software on **staging**.
> 2. The visible PPT flaws are fixed on the **current** theme and layout system (LT20), not the slide-master rebuild.
> 3. **UX and REBUILD classes are out of the Saturday scope.** They are built from **Monday 12 Oct, on staging only**, and are **not released to production until all of it is done** (one release at the end).
> 4. The Saturday set is **P-FIX + DATA + RELIAB** items, plus the **five must-haves** in their current-layout variants.
>
> **Start here for today:** [2026-10-09-ppt-friday-waves.md](2026-10-09-ppt-friday-waves.md) is the Friday working sheet (lanes L1 to L6, order, times). This file holds the detail behind it; section C ("Saturday set v3") must match it.
>
> **Changes in v3 (9 Oct, about 10:00 IST).** Section C is rewritten as **"C. Saturday set v3"**; section 0 and B.1, B.2 are updated; D.3 gains the moved items.
>
> | What changed | Where |
> |---|---|
> | Smaller Friday scope: G50, I02 + W5-A, N09, F02, N02, N01 with visible warnings on every path, the five must-haves, CI-PYTEST. Data sweeps and checks move to Monday | C.1, D.3 |
> | One tester, Khushi. She builds with agent lanes, merges one MR at a time, and verifies on staging and in PowerPoint after every merge. Minutes budgeted | C.8 |
> | Six lanes (L1 to L6), eight bundles, exclusive file ownership with a merge-order table for shared files | C.3, C.4 |
> | Release path: Sasha fast-forwards `main` to a green `next` SHA. CI-PROMOTE and `release/*` dropped until after the meeting. Cuts R1, R1b, R2 | C.2 |
> | Merging: one bundle at a time, rebase, pipeline green on the rebased SHA, base check, merge with a head-SHA guard, wait for deploy, revert if red | C.2 |
> | D1 resolved: photo size as today, max 3 lines, existing three slots reused, no geometry change | B.2 |
> | K04: read-only diff report first, differing copies listed never forced, the three code traps, expected physical slide counts | B.1, C.5 |
> | N01: warning on all four paths, widened and tolerant job-warning contract | C.6 |
> | Narrow Showrunner permission for the under-photo fields | C.7 |
> | I02 test needs W5-A; F02 test redesigned so it can pass; rollback honesty; `test:db` in the gate; bounded pytest deselect list; CI budget recomputed with measured times | C.5, C.9 |
>
>
> **Changes in v2 (9 Oct, about 01:00 IST).** Sections A, B and D are kept; B is updated for D1 and D4; section C is rewritten as **"C. Saturday set v2"**.
>
> | What changed | Where |
> |---|---|
> | **Production is live on `main`** (`8f6669b7`) and `PRODUCTION_DEPLOY_ARMED=true`: anything that reaches `main` auto-deploys with auto-rollback. Staging is `next`. Swap step B is done. !376 is merged (unit tests about 10.5 min). A release is a **tested `next` tip**, nothing else | C.2, C.7 |
> | **CI-PROMOTE is still prerequisite #1** (a merge commit from a `release/*` branch promotes its second parent's images when the trees are equal). Until it is proven, a release is the owner's maintainer push (fast-forward `main` to a `next` tip, then re-lock). R1a uses that on purpose | C.2 |
> | **D1 (owner): every field under a photo on its own line.** Name always; Category, Role and Company optional in any combination; single and multi. Up to **3 detail lines**. I read the real card geometry: counts 1 and 4 fit four lines at full size; counts 2, 3, 5, 6, 7, 8 have **no spare height**, so the four-line case compresses the text (Name 14 pt, details 10 pt) and photos never move | B.2, D1b |
> | **D4 (verified on staging by the owner):** only President (13 slides), Gold Sponsor (2), Title Sponsor (2) link several slides, and they are repeats of one slide; Welcome Visitors (2 to 3) is typed by hand. Rule: **one slide per role; every repeat is an exact copy** that follows the original, cannot be edited in the web app and needs no linking in Assignments. K04-EARLY now covers all four groups, with conversion steps and checks | B.1 |
> | **D6:** only Deepak is "waiting for BNI". **D8:** OK; Tuesday hotfixes are built from a `release/*` branch and tested on staging first | C.13 |
> | **Two drivers side by side** (Driver A = the owner, Driver B = Khushi), each with four agent lanes, in waves. Eight lanes redrawn so that **no file is shared between the groups**. Lane MRs go straight to `next` (the old trunk `wave/sat` is gone), merged one every 20 minutes under a lock | C.1, C.4, C.5, C.6 |
> | Adversarial-review fixes hold: N01 skip ships only with its visible warning; G50 before F02 reaches production; one tested commit per release; **pytest gates `deploy-next`**; the T2/T3 order no longer matters (UX is deferred) | C.12 |
> | Release cuts moved: **R1a Fri 13:30, R1b Sat 12:00, R2 Sun 19:00 to Mon 10:30, R2.1 Tue to 12:00** | C.7 |
> | CI capacity and local-gate numbers, cross-verification blocks (Friday evening and Saturday) and paste-ready launch briefs for all eight lanes are new | C.8, C.9, C.14 |
>

Path shorthand: `{AR}` = `src/app/api/ppt/auto-generate/route.ts`. `{A}` = `src/app/api/chapters/[chapterId]/`. `{D}` = `src/app/(dashboard)/[chapterSlug]/`. `{P}` = `src/lib/ppt/`. `{S}` = `ppt-service/`.

---

## 0. The answer in one page

**Counts (76 distinct IDs, 59 plan tasks + 17 gap tasks).**

| Class | Count | Meaning |
|---|---|---|
| P-FIX | 23 | Corrects what is on the slides, on the current system |
| DATA | 10 | Correct data reaches the deck (imports, fetch schedule, calculations) |
| RELIAB | 3 | The deck always generates and downloads |
| UX | 22 | Web-app screens and workflow changes |
| REBUILD | 18 | The new setup (live layouts, theme drafts, migrations, seating extras redesign) |

Eight more rows are not IDs but are needed (section A.2): the release plumbing, the 50 percent roster guard (G50), the visible-warning piece of N01 (N01-W), and the verification tool (V-TOOL).

**The five must-haves can all be done on the current LT20 system.** None needs the rebuild.

| # | Must-have | Current-layout variant | Size | Caveat |
|---|---|---|---|---|
| 1 | Exact slide copies (D4) | K04-EARLY: one slide per role; copy follows original, edit blocked, delete blocked. **A read-only report comes first; identical copies convert, differing copies are listed for Sasha and never forced** | L | Welcome Visitors paginates at 6 visitors per slide, so physical slides = logical slides x ceil(N / 6). The code ignores built-in copies in `custom_slide_defs`, so copies travel in a new `slide_copies` list |
| 2 | Under-photo fields (D1, resolved) | J06-LITE: one role-level setting; Name always; then Role **or** Category and/or Company; **max 3 lines, photo size as today, no compression**. The three lines map onto the slots the renderer already has (`detail`, `company`), so the card geometry does not change | M | Company-only keeps line 3 (Q1). Showrunner gets a narrow permission, not `roles.manage` |
| 3 | Even champions | L08: one function call in `buildChampionPagePlan` | S | Per category. Only tie-heavy months show the fault |
| 4 | Photo size and alignment | L01.2 and L01.3 only (audit, route outliers through the shared grid) | M | If the audit finds no mismatch, this closes with evidence only |
| 5 | Last-minute stats | N04-LITE: warn on closing with unsaved edits, show Saved, bookmarkable edit link | S | Central numbers and icons wait for T14 |

**Start here for today:** [2026-10-09-ppt-friday-waves.md](2026-10-09-ppt-friday-waves.md).

**Release cuts before Wednesday** (each is one `next` SHA whose own pipeline was green; Sasha fast-forwards `main` to it; no `release/*` branches before the meeting):

| Cut | Contents | Released (IST) |
|---|---|---|
| **R1** | G50, CI-PYTEST, N09, I02 + W5-A | Fri 9 Oct 13:30 |
| **R1b** | F02-MIN, after Sasha confirms Deepak is flagged in production | Fri 9 Oct 15:00 (hard latest Mon 12 Oct 12:00) |
| **R2** | The five must-haves, N01 with warnings, N02, fixes from Friday evening and Saturday | After Saturday sign-off (Sat evening or Mon morning), before the Tue 13 Oct 20:00 freeze |
| Hotfix | A fix merged onto `next`, then fast-forward again | Tue 13 Oct only if needed |

**What this needs:** one tester and driver (Khushi, about 8.2 hours on Friday, 10.2 hours with Saturday; slack 26 percent on Friday), six agent lanes (about 6 to 9 agent-hours each), Sasha for releases and the production SELECTs. Sections C.3, C.8.

**Owner questions still open** (each has a default): Q1 to Q7 in C.13.

---

## 1. Rules and words used

- **Size:** S = under 1 day for one agent (about 1 agent-hour here), M = 1 to 3 days (about 2.5), L = longer (about 5). These are the plans' sizes, not new ones.
- **Current layout without the rebuild?** yes / no / partly, with the reason.
- **Status:** BUILT = code exists, rebase only. CHECK = the plan says check first; it may already work. TODO = to build. BLOCKED = waits for an owner answer. GATE = no code. DROPPED = decided not to build.
- **Evidence rule:** a task is PASS only with all three: (a) technical evidence, (b) a real-role test on staging, (c) a PowerPoint walkthrough by the developer. Staging cannot run BNI fetches; production reads need the owner or the DB person.
- **House rules that bind every item** (`CLAUDE.md`): never truncate PPT text (shrink the font); title case; R&T and Weekly follow seating order; exact-match member names; pin dependencies; verify on staging before "done".

---

## A. Classification of every task

### A.1 The 76 IDs

**Phase 1 (15 tasks)**

| ID | Title (owner words) | Class | Size | Current layout without rebuild? | Dependencies | Status |
|---|---|---|---|---|---|---|
| F02 | Automation follow-ups: fix the "next run" date that jumps to 1 Nov; retry and time zone; verify the 21:30 R&T lock | DATA | S-M | yes: worker, one data migration, no deck code | G50 must ship first; owner SELECTs 1 and 2; deadline Tue 13 Oct 20:00 | TODO (variant F02-MIN) |
| N01 | One bad slide or profile value must never stop the whole deck; it gets a plain warning | RELIAB | L (B1 S, B2 M, B3 L) | yes: renderer skip (N01-MIN) plus a one-line warning (N01-W); the full warning list is T6 | B1 = !374 first. N01-MIN ships only with N01-W | B1 BUILT (!374); N01-MIN TODO |
| N02 | The PPT downloads twice | RELIAB | M | yes: N02-MIN (S) removes the auto-download; no server result needed | N09 first (same files) | TODO |
| N09 | Wednesday-morning date default | RELIAB | S | yes | none; before Wed 14 Oct morning | TODO |
| K01 | Add Slide syncs and numbers correctly; new slides missing from the deck | P-FIX | M | partly: today it is a SELECT for a default saved deck. The real fix is T3 (removes saved decks) | T2, T3 | CHECK |
| K03 | Slide Manager wrongly shows "no role linked" | UX | S | yes | none | BUILT (!373) |
| M08 | Weekly and R&T keep their timers in every slide order | P-FIX | S (check) | yes | none | CHECK |
| L04 | Display Category doesn't show in the PPT | P-FIX | S-M | yes: the deck code reads it; the display mode hides it. Folded into J06-LITE | H01 for real data | CHECK |
| L05 | Joining year comes from the joining date and shows on the relevant slide | P-FIX | S | yes | owner names the slide and the words | BLOCKED |
| L06 | Birthday announcements from the profile form | P-FIX | S | yes: reads the profile already; crop fields missing | H01, N09 | CHECK |
| L11 | Renewals slide: member boxes sized, spaced, aligned | P-FIX | S (check) | yes: fix written 5 to 6 Oct | none | CHECK |
| L12 | Total Annual Investment: title overlaps the table | P-FIX | S | yes | none | CHECK |
| L15 | Slide-specific fixes (slide 148 date, 42 to 43, 234 and 236, welcome title, 45, 142, 114) | P-FIX | M | yes | none | CHECK (one sweep) |
| I02 | New members not yet listed by BNI (Deepak) appear on every slide; the BNI refresh leaves them alone | DATA | M | yes: one flag column, both deactivation loops | shares the same lines as G50; owner runs the production UPDATE for **Deepak only** (D6) | TODO |
| H01-H04 | Profile submit, approve and review work (PPT side only) | DATA | - | n/a | another team's MR; gates L04 and L06 | GATE |

**Phase 2 (14 tasks)**

| ID | Title (owner words) | Class | Size | Current layout without rebuild? | Dependencies | Status |
|---|---|---|---|---|---|---|
| T1 | Deck comparison tool and baseline routine | REBUILD (support) | S | n/a | duplicate of P3-00 | DROPPED |
| T2 | Saved decks: staging check, backup, migration script (K09) | UX | M | no. Saturday needs only the read-only SELECT | T1 | TODO (Monday) |
| T3 | Generation reads the live Slide Manager order; saved decks removed (K09, K01) | UX | M | partly: if the SELECT finds a chapter with a default deck, a tiny override is needed (contingency, S) | T2 `--apply` on staging and production first | TODO (Monday) |
| T4 | Server-side deck result: status, meeting date, ZIP name, kept earlier result, longer retention | UX | M | no | T3, N09 | TODO |
| T5 | Showrunner: one Generate, one persistent Download | UX | L | no | T4, N02, N09 | TODO |
| T6 | Warnings that stay: omitted-slides list, skipped media, unseated members | UX | L | partly: N01-W is the one-line version | T4, T5, N01 | TODO |
| T7 | Readiness checks with fix links | UX | L | no | T4, T5, K03 | TODO |
| T8 | Errors are never silent in Slide Manager | UX | M | partly: K04-EARLY adds its own two error messages | none | TODO |
| T9 | Members per slide, chapter-wide (one home) | REBUILD | M | no. J05's data model wins | merged into J05 | TODO |
| T10 | Retire the per-role "Subtitle shown under member names" control | UX | M | no. Replaced by the J06-LITE control | T9 | TODO (changes) |
| T11 | One home for a slide's layout | REBUILD | M | no | absorbed by !374, K05.1, J02.4 | DROPPED |
| T12 | One approval gate | UX | M | no | H01 on `next` | DROPPED unless H01 is there |
| T13 | Showrunner permission model | UX | M | no | owner confirms the reading before release | TODO |
| T14 | Global and India stats entered centrally, with a chapter override (N03, N04) | UX | L | no. Saturday uses N04-LITE | T8 | TODO |

**Phase 3 (30 tasks)**

| ID | Title (owner words) | Class | Size | Current layout without rebuild? | Dependencies | Status |
|---|---|---|---|---|---|---|
| P3-00 | Baselines, staging checks, deck-diff and geometry tools | REBUILD (support) | M | n/a. Saturday needs a subset (V-TOOL, test tooling only, not shipped behaviour) | none | TODO |
| J01 | Layouts work like PowerPoint slide masters (live links, migration, retire Apply) | REBUILD | L | no | N01, K09, P3-00 | TODO |
| J04 | The Layouts page creates, manages and names every layout | REBUILD | M | no | J01.A | TODO |
| J01-S | Explicit Save with affected-slide count, Undo, history | REBUILD | L | no | J01 | TODO |
| J05 | Only two categories for member slides, chapter-wide | REBUILD | L | no | J01.C | TODO |
| J06 | Fields under each photo (Name compulsory; Category, Role, Company optional) | REBUILD | M | yes, with the card-engine change of D1: J06-LITE gives the owner result (each field on its own line, up to 3 detail lines) with a role-level control | J01.C, J04, J01-S | TODO |
| L01-L03 | Multi-member slides and fixed positions and sizes for 1 to 8 members | P-FIX | L | yes for L01.2 and L01.3 (audit, route outliers, constants as today). L01.1 (sizes from theme data) is REBUILD | P3-00 tools | CHECK |
| W2-PREVIEW | Real-data preview in the Layouts page | REBUILD | M | no | J06, J01-S | TODO |
| J07 | Video layouts clear of the header and footer | P-FIX | S/M | yes | P3-00 | CHECK |
| L07 | Champion of the Month cards: complete pagination, category leaf, month label, no "Page" labels | P-FIX | S | yes: mostly built, characterisation tests lock it | F08 for correct numbers | CHECK |
| L08 | Even distribution across slides (18 gives 6+6+6, not 8+8+2) | P-FIX | S | yes | none | TODO |
| L09 | Clubs and Recognition slides show members from the Slide Rules | DATA | M | yes: cause is probably the failed sponsor import | F07 | CHECK |
| L10 | Sorting on assignment and rule-driven slides: A-Z, Z-A, custom | UX | M | no. The control lives in the K05/K06 editor | K05/K06 for the control | TODO |
| M01 | Weekly and R&T have their own layout system (same timer size, LT20 type) | REBUILD | M | partly: only a measurement is possible now | U3 theme keys | TODO |
| M02-M04 | Approved profile-review media reaches the deck: video, slideshow, video box placed by the layout | P-FIX | M | yes (Python) | N07-N08 check | CHECK |
| J02/J03/J08 | Theme drafts, "Use this theme", Themes screen | REBUILD | L | no | J02.1 to J02.3 | TODO |
| J09 | LT20 look rules in theme data; admin "More options" | REBUILD | L | no | U3 | TODO |
| J13 | One public logo per theme | REBUILD | M | no (the quick LT20 fix on public pages is done) | J02.1 | TODO |
| M05 | Status borders thick enough, customisable | REBUILD | M | partly: 12 pt on LT20 was done 6 Oct. Check the deck | U3 | CHECK |
| J10 | Default slides plus layouts as a starter for every chapter | REBUILD | M | no | owner approves the inventory (B1) | BLOCKED |
| K04 | Slide copies are exact copies; the original drives them all | P-FIX | L | yes: K04-EARLY (no live layouts needed). Per D4 it converts President (13), Gold Sponsor (2), Title Sponsor (2) and Welcome Visitors (2 to 3) | N01-MIN merged first (same Python files) | TODO |
| K05/K06 | Every non-copy slide has one manual Edit | UX | L | no | J04 | TODO |
| K10 | Welcome slide gets a photo attachment | UX | S | no | none | TODO |
| K11 | Sections follow the meeting script's flow (migration) | UX | M | no | owner names the reference deck | BLOCKED |
| W5-A | Unseated active members are appended in Weekly and R&T; departed members drop | DATA | M | yes (`src/lib/ppt/seating-members.ts` today drops unseated members silently) | owner's first-run order proposal (B6) | TODO (tier 2) |
| W5-B | Publish seating separately from Generate, with status and Undo | UX | M | no | W5-A | TODO |
| I03 | Seating extras accept only the chapter's own active members; remove the Power team marker | UX | S | no | none | TODO |
| W5-C | Power Slot and Fastest Finger spacing calculated on Seating | REBUILD | L | no | M01, W5-A | TODO |
| W5-D | The numbered Weekly and R&T order list | UX | M | no | W5-A, W5-C | TODO |
| X1 | LT21 rehearsal (exit test of the rebuild) | REBUILD | M | no | all of Phase 3 M2 and M3 | TODO |

**Gap tasks (17)**

| ID | Title (owner words) | Class | Size | Current layout without rebuild? | Dependencies | Status |
|---|---|---|---|---|---|---|
| F07 | Sponsor points are 0 for everyone; the sponsor import never reaches scores | DATA | M | yes (MR 1). MR 2 (parser) needs production reads | F11-A for MR 2 only | TODO |
| F08 | The Upload page misreads BNI PALMS Excel files | DATA | M | yes (PALMS). Sponsor Excel is MR 2 | none | TODO (tier 2) |
| F10 | Green Smiley is correct: green in each of the last 3 months, using complete history | DATA | S | yes | none | TODO |
| F11-A | One strict date helper | DATA | S | yes | none | TODO (tier 2) |
| F11-B | Strict dates in import, scoring and the deck cutoff | DATA | M | yes | F11-A, F07 MR 1 | TODO (after) |
| M06 | R&T order: 1-2-1s, then Referrals, then CEUs | P-FIX | S | yes: probably built (commit `9ee94300`), a test locks it | none | CHECK |
| M09 | Remove the red card at the start of the Weekly Presentation | P-FIX | S-M | yes | none | TODO |
| L13 | Success Story: all members on one slide, names only | P-FIX | M | yes (Python half); the slide count must change in four places together | owner answer "no photos" (default yes) | TODO (after) |
| L14 | Slides 50 to 127 are mostly empty (Weekly, Referral, Testimonial) | P-FIX | M | yes: report script first, rule second | N09 | TODO (script tier 2) |
| K02 | PowerPoint Embed in a "Presentation" slide uploads, previews and launches | P-FIX | M | yes | none | TODO (tier 2) |
| N05 | Text never truncates; title case; 0.1 in between text blocks | P-FIX | M | yes: guard tests and fixes only for violations | none | TODO (tier 2) |
| N06 | Red LT19 frames baked into member photos are trimmed in LT20 | P-FIX | S-M | yes | none | CHECK |
| N07-N08 | End-to-end media tests; one deck with a video playing | P-FIX | M | yes | K02; the anthem video | TODO (tier 2, run-only) |
| J11 | LT20 follow-ups: keep-out value and guard test | P-FIX | S | yes | none | TODO |
| K07 | Assignments: updating roles and linking slides works | UX | S-M | no | T13 | TODO |
| K08 | Bulk slide linking from suggestions | UX | M | no | K07 | TODO |
| M10 | Public R&T page: PIN check on the server, upload, swap numbers, download | UX | L | no | B11, owner's sample deck | BLOCKED |

### A.2 Extra rows (not IDs; not counted in the 76)

These are variants and new pieces. Each is the "current-layout" or "release" version of an ID above.

| Row | Class | Size | What | Variant of |
|---|---|---|---|---|
| STEP-B | RELIAB (release) | owner | `main` fast-forwarded to a `next` sha; production live on `main` (`8f6669b7`), deploy guard armed | swap Phase 4 (**DONE**) |
| CI-PYTEST | RELIAB (release) | S-M | Python tests run in CI and gate `deploy-next`; blocking from the first merge, known failures in a committed deselect list | execution plan 3.3 |
| CI-PROMOTE | RELIAB (release) | M | A merge commit from a `release/*` branch into `main` releases the images of its second parent when the trees are equal; `release-preview`; `release/*` image builds and `deploy-release-staging` | new (prerequisite #1) |
| F02-MIN | DATA | S | Re-enable uses the ramp; one data migration; no Settings screen | F02 |
| G50 | DATA | S | 50 percent roster guard on the PALMS deactivation loop; test that every roster path has it | new (adversarial review) |
| N01-MIN | RELIAB | M | Renderer skips a failing slide, logs it, builds the rest | N01 |
| N01-W | RELIAB | M | The skip is shown to the user: the tolerant warning contract plus one plain line in the Generate panel | N01 B2 (U1-lite) |
| N02-MIN | RELIAB | S | One explicit Download; no auto-download | N02 |
| K04-EARLY | P-FIX | L (about 10.5 agent-hours in two lanes) | One slide per role; copies without live layouts; four groups converted (D4) | K04 |
| J06-LITE | P-FIX | M+ (about 10 agent-hours in two lanes) | Role-level "fields under photo" control; each field on its own line (D1) | J06 |
| N04-LITE | P-FIX | S | Last-minute stats guard | T14 / N04 |
| V-TOOL | support | M | `deck_diff` and a photo-geometry audit; test tooling only | P3-00 subset |

---

## B. Current-layout variants for the five must-haves

> **Note on lane names.** Sections B.1, B.3, B.4 and B.5 were written with the v2 lane names (A1 to B4). The v3 lanes are L1 to L6 (C.4): K04-EARLY is L3, J06 and L01 are L4, L08 and N04-LITE are L6. File lists in B are still right. Where a B section says "Driver A", "Driver B" or "T1", read "Khushi"; where it says "DB person", read "Sasha".

### B.0 What the code says today (short)

| Question | Answer in the code at `1e8dc972` (the files below are unchanged since `8f6669b7`) |
|---|---|
| Where is "what shows under a photo" set? | One value per role: `RoleDefinition.displayMode` (enum `SlideDisplayMode`: `ROLE_TITLE`, `COMPANY_INFO`, `MEMBER_NAME`, `COMPANY_ONLY`, `BLANK`; per-mapping value is a fallback). Read in `{P}generators/designation-core.mjs` (`role.displayMode \|\| mapping.displayMode \|\| "COMPANY_INFO"`). Set in three screens: the Assignments page, the Slide Rules page and the role dialog (`DisplayModeSelect`). |
| Why can it not show Category + Company? | Each mode shows one fact. `buildSlideData` in `{P}types.ts` blanks the others per mode. Python `_reference_member_details` (`{S}linked_layout.py`) returns **one** field from the mode. |
| What can the LT20 card already draw? | `render_standard_people_slide` (`{S}standard_people.py`) has two detail rows by design: `detail` (role and category joined) and `company`, under the name, so three caption rows in all. The geometry (`{S}reference_member_cards.py`, `_lt20_card_geometry`) reserves exactly those three rows, and the fixed photo sizes were sized to fill the body with them: counts 2, 3, 5, 6, 7 and 8 have **less than 0.001 in spare height**, count 4 has 1.365 in, and the hero (1) has two detail rows with 0.21 in spare. The code raises on a third detail field. Photo boxes are fixed per count and do not move when a row is empty ("Option A", owner decision 6 Oct). D1 (9 Oct) changes this to three detail lines: section B.2 says exactly what changes for each count. The multi-person rect builder (`_build_multi_person_rows`) fills only `role` today. |
| How does champions pagination work? | `buildChampionPagePlan` in `{P}champion-pages.mjs` takes only the **top tied winners** per category, then cuts them in sequential slices of 8 (`group.members.slice(offset, offset + capacity)`). 9 tied winners give 8 + 1. `countChampionPages` counts `ceil(n / 8)` and stays correct if the split becomes even. The renderer (`{S}templates_champions.py`) refuses more than 8 members per page. `distributeEvenly` already exists (`{P}generators/distribute-evenly.mjs`). The role-based fallback (`designation-core.mjs`) also slices sequentially, with a cap of 6. |
| How is photo size decided? | A fixed table, `LT20_FIXED_PHOTO_SIZES` in `{S}reference_member_cards.py` (2 = 3.819 x 4.243, 3 = 3.081 x 3.423, 4 = 2.590 x 2.878, 5 to 7 = 1.466 x 1.628, 8 = 1.097 x 1.218 in). It follows one rule (portrait aspect 0.90 and the room left under three caption rows). Families reach it through `render_standard_people_slide` (`_RECT_STANDARD_PERSON_TEMPLATES` in `slide_templates.py`: single, side by side, multi, presenter card, sponsor card, sponsor). Champions use the same engine through `reference_card_geometry`. Builders outside that list (for example `build_person_stats_slide`, `build_champion_slide`, `_build_person_grid_slide`) and the Weekly and R&T builders are the audit candidates. Theme A (circles) uses an older table and must not be retuned. |
| Where are stats edited? | Slide Manager, pencil, `SlideContentPanel` and `StatListField`, with an explicit Save button. Generate reads the saved row at request time. Two defects: closing the panel with unsaved edits discards them silently (`dirty` is tracked but never checked on close), and the stat editor has no icon field although the renderer draws an icon only when `icon` is set (`build_stats_slide`). The Showrunner page has no stats editing. |

**Cannot be done on the current layout:** none. **Done with a caveat:** must-have 2 (D1: counts 2, 3, 5, 6, 7 and 8 have no spare height, so the four-line case compresses the text and photos never move) and must-have 5 (no central numbers, no icons, no per-chapter override yet).

---

### B.1 Must-have 1: slide copies are exact copies (K04-EARLY, slimmed, with D4)

**Owner result (D4, verified on staging 9 Oct):** **one slide per role.** Every repeat is an **exact copy** that follows the original: content, role and people. A copy **cannot be edited in the web app** and **needs no separate linking in Assignments**. The roles that link several slides are only repeats of the same slide:

| Group | Slides | Original (first in deck order) | Copies |
|---|---|---|---|
| President | 13 "President Announcement" | `slide_04_president_announcement_1` | the other 12 (`slide_10_…_2`, `slide_16_…_3`, `slide_24_…_4`, `slide_27_…_5`, `slide_36_…_6`, `slide_38_…_7`, `slide_41_…_8`, `slide_48_…_9`, `slide_64_…_10`, `slide_68_…_11`, `slide_75_…_12`, `slide_91_…_13`) |
| Title Sponsor | 2 | `slide_05_title_sponsor` | `slide_25_title_sponsor_2` |
| Gold Sponsor | 2 | `slide_06_gold_sponsor` | `slide_39_gold_sponsor_2` |
| Welcome Visitors | 2 to 3, typed by hand | `slide_51_welcome_visitors` | `slide_69_welcome_visitors_2` and any clone or third slide |

Leadership Team (2) is **not** part of D4. It gets the dry-run report only.

**What is true today.**
- Each President, Title Sponsor and Gold Sponsor slide is its own role-linked slide with its own `RoleSlideMapping` row. The renderer copies "set once" data inside `recurring_group: "president"` and `"title_sponsor"` (`{S}full_generation.py`). People already follow the role. Per-slide `config` (for example a title) could still differ.
- **Welcome Visitors is the real gap.** `slide_51_welcome_visitors` and `slide_69_welcome_visitors_2` each hold a hand-typed visitor list in their own `config`. The recurring-group code only fills a slide that is **empty**, so a typed list on slide 69 survives.
- Clones made with the Clone button are independent rows (key `<key>__clone_<time>`, label "(Copy)"). They drift. The Python `slide_keys` step cuts keys at the first `__`, so a clone gets its original's number (`full_generation.py` 225 to 228). This numbering fault is real and must be fixed for any copy.
- The mapping rows are why Assignments lists every President slide today. After conversion a copy has **no mapping row**, so the role shows one linked slide and a copy cannot be linked.

**Smallest change (the gap spec's K04-EARLY MR 1 and 2, plus a slim MR 3).**

| Part | Change |
|---|---|
| Schema (additive, lane B2's pack) | `SlideDefinition.copyOfSlideId String?` (self reference, restrict), `archiveBatchId String?`, `archivedAt DateTime?`, index. The two archive columns are not used on Saturday; they ship now so Monday's Delete-all needs no second migration. Folder `20261010090900_slide_copy_of` |
| Pure module | `{P}copy-follows-original.mjs`: `buildCopyIndex`, `applyCopiesFollowOriginal`, `withOriginalLayouts`, `NON_COPYABLE_SLIDE_KEYS` |
| Generation | `{AR}`: select `copyOfSlideId`; copy step right after `applySlideStyleOverrides(slides)`; copies sent as `custom_slide_defs` with `copy_of`; layouts resolved from the original (one line at the top of `resolveChapterSlideLayouts`) |
| Python | `full_generation.py`: build a copy's definition from the original's, drop its `recurring_group`; `slide_keys` strips only a trailing `__<digits>`. **D4:** the original may be a built-in slide, so the copy of `slide_04_…` or `slide_06_gold_sponsor` must render the same shapes as the original |
| Routes | Clone becomes "Use again" (same URL): empty config, no mapping rows, no asset copy, key `slide_copy_<hex>` (no `__`). PUT on a copy that changes label, config, template, type or layout: 409 `COPY_FOLLOWS_ORIGINAL`. DELETE of an original with copies: 409 `HAS_COPIES` with the list. `target-layout` leaves copies out. GET returns `copyOf` and `copies`. **D4:** the role-link picker and the mapping service hide and refuse copies |
| Health | `slide-health` skips copies (a copy has no mapping of its own), so converted President slides never show "No role linked". Lane A4 does this whether or not K03 (!373) rides along |
| Preview | A copy previews its original (header `x-preview-of`) |
| UI (slim) | A copy row: no pencil, chip "Follows <original>", link "Edit original", layout button disabled. An original: chip "Reused N times". "Use this slide again" visible without hover. A plain error message for `HAS_COPIES` and for failed clone. **Not on Saturday:** Delete-all, Undo and its dialog (Monday, K04-UI) |
| Script | `scripts/ppt/convert-clones-to-linked.ts --chapter <slug> [--dry-run\|--apply\|--rollback <file>] --include-groups president,title-sponsor,gold-sponsor,welcome-visitors` (plus the existing clone rule). Rules and steps below |

**Conversion rules (the script), v3.**
1. The **original** of a group is its first row in deck order (override with `--original <key>`).
2. `--report` is read-only and always the first step: it compares original and copies as listed in C.5 (built-in definition, `SlideDefinition` row, mapping rows, effective render input) and prints every difference. It writes a file and changes no data.
3. A candidate copy converts only if it is **identical**: same `templateKey` and `slideType`; mapping rows (if any) point to the same role, template and display mode; `config` empty or equal; layout columns empty or equal; effective render input equal.
4. A converting copy gets `copyOfSlideId` = the original, empty `config`, cleared layout columns, and its mapping rows deleted. Position, on/off switch and label stay.
5. A copy that differs is **listed and left alone**. There is **no `--force`** in the Friday build (owner rule: no forced overwrite).
6. Every `--apply` first writes `backups/clone-conversion-<chapter>-<timestamp>.json` with each touched row and its mapping rows. `--rollback <file>` restores them. A second `--apply` changes nothing.

**Conversion steps and checks (v3).**

| # | Step | Where and when | Who | Check |
|---|---|---|---|---|
| 1 | Report | Staging, after the COPIES bundle is deployed (about 18:00) | Khushi | Report lists the four groups and the Leadership Team group: original, copies, every difference, rows to be removed, backup path |
| 2 | Sasha reads it | Friday evening or Monday | Sasha | Each "differs" copy: keep separate (default) or decide later (Q6) |
| 3 | Pre-apply deck | Staging | Khushi | Generate and keep as baseline |
| 4 | Apply (identical copies only) | Staging | Khushi | Backup exists. Copy counts converted equal the report's "identical" count |
| 5 | Post-apply deck | Staging | Khushi | `deck_diff` against step 3: **zero** differences for converted copies, same slide count; unconverted copies unchanged. Welcome Visitors physical slides = logical slides x ceil(N / 6) (C.5) |
| 6 | Behaviour | Slide Manager, Assignments, Generate | CA, SR, VP | Edit the original and every converted copy follows after Generate. Editing a copy: 409 and "Edit original" works. Deleting an original with copies: blocked, copies listed. Assignments: the role shows one linked slide; a copy cannot be linked. No "No role linked" on any copy |
| 7 | Rollback rehearsal | Staging | Khushi | `--rollback <file>`: row-dump hash equals step 3's; then apply again |
| 8 | Production | After R2 (Mon) | Sasha with Khushi | Steps 1 to 6 on production. Abort if step 5 is not zero. Rollback file kept |

**Files.** `prisma/schema.prisma` and the migration (B2's pack); `{P}copy-follows-original.mjs` (new), `{P}chapter-layout-injection.ts` (one line), `{AR}`, `{A}slide-definitions/[slideId]/clone/route.ts`, `[slideId]/route.ts`, `slide-definitions/route.ts`, `target-layout/route.ts`, `src/app/api/ppt/preview-slide/[slideKey]/route.ts`, `src/app/api/ppt/slide-health/route.ts`, `src/lib/ppt/role-slide-links-route.ts`, `src/lib/ppt/role-slide-mapping-service.ts`, `useSlideDefinitions.ts`, `useRoleSlideLinks.ts`, `{D}slide-manager/page.tsx` (all lane A4); `{S}full_generation.py` (lane A1); the script (lane A4).

**Failing tests first** (the gap spec 5.5 list, slimmed, plus the D4 tests):
1. `ppt-service/tests/test_copy_slides.py` (A1): `slide_keys` keeps `slide_x__clone_17` whole and strips `__2` (fails today); a `copy_of` entry for a `person_list` original (Gold Sponsor) and for a `recurring_group` original (President) renders the same shapes as the original; the copy's `recurring_group` is dropped.
2. `tests/unit/copy-follows-original.test.mjs`: copy plus overflow pages; disabled original still feeds an enabled copy; copy of a copy points to the root; deep clone; stale data replaced; cycle skipped.
3. `.../clone/__tests__/linked-copy.test.ts`: new row has `copyOfSlideId`, empty config, no mapping rows, no files; a non-copyable key gives 409; row shift and create in one transaction.
4. `.../[slideId]/__tests__/copy-edit-blocked.test.ts`: 409 for label or config; 200 for `isEnabled`.
5. `.../[slideId]/__tests__/delete-original-with-copies.test.ts`: 409 with the list, nothing deleted.
6. `{AR}` test `route-copies.test.ts`: one original and two copies give three equal slide entries; `enabled` follows each copy's own switch.
7. `tests/unit/convert-clones.test.mjs`: a clean group of 13 President slides converts to 1 original and 12 copies; a copy whose config differs is reported and untouched; `--force` converts it; rollback restores; second apply is a no-op.
8. `role-slide-links-copies.test.ts` (**D4**): the link picker does not list a copy; creating a mapping for a copy is refused.
9. `slide-health-copies.test.ts` (**D4**): a copy is never reported as "No role linked".

**Three-part verification.** (a) The tests; the conversion dry-run report; a staging deck with one original and two copies of a Designation slide and the converted groups: slide XML equal apart from position (V-TOOL `deck_diff`); `slideKeys` in the job lists each copy at its own position. (b) Chapter Admin: use Welcome Visitors again, edit the original, generate (all copies change), try to edit a copy (blocked, "Edit original" works), try to delete the original (blocked, copies listed). Showrunner: move a copy, switch it off, edit the original. VP: page is read-only. (c) Driver B: PowerPoint, each copy sits at its own position with the original's text; Slide Manager shows a number for each copy.

**Size.** L: about 10.5 agent-hours (A4: server side 5, UI 2.5, script for four groups and Assignments exclusion 3; A1: Python half 2.5 counted in A1).

**Fallback if the lane is not green in time (S, about 1 hour, no schema):** in `meeting_config.py` give both Welcome Visitors definitions `recurring_group: "welcome_visitors"` plus a "force" flag that makes `full_generation.py` overwrite the later members with the first non-empty list, and block the pencil on slide 69 in the UI by key. This covers only the two built-in Welcome Visitors slides, not "Use again", and not President, Gold Sponsor or Title Sponsor (which keep working as today). It is thrown away when K04-EARLY lands.

**How it folds into the rebuild.** The column names, the module name and the routes are exactly Phase 3 K04's, so Phase 3 builds nothing twice. Left for later: Delete-all and Undo, the Leadership Team conversion, and J01's resolver rewrite (it keeps the one `withOriginalLayouts` line). Nothing from the fallback survives, which is why it is only a fallback.

---

### B.2 Must-have 2: what shows under each photo (J06-LITE, with D1 resolved)

**Owner result (D1, resolved 9 Oct).** Photo size stays **exactly as today**. Under the photo there are **at most 3 lines**. Line 1 is the Name, always. Then **either** Role / Assignment Title (line 2) **or** Category and/or Company (lines 2 to 3, Category before Company). Role normally does not appear together with Category or Company. **No 4th line. No font compression.** Text is never truncated; it is auto-sized. (This replaces the v2 rules D1b and D1c: there is no four-line case, no 14 and 10 pt rule, no 0.018 in gap.)

**Finding: does three lines already fit with today's slots? Yes.** Evidence at `gitlab/next` `1e8dc972`:
- `ppt-service/reference_member_cards.py:333-343` (`_lt20_card_geometry`) reserves exactly three caption rows for every card of 2 to 8 members: `name` (16 pt), `detail` (12 pt), `company` (12 pt), with the 0.06 in gap (`LT20_CAPTION_GAP`, line 190). The fixed photo sizes (`LT20_FIXED_PHOTO_SIZES`, lines 206-214) were sized to fill the body with those three rows.
- The hero (1 member) has two detail rows, `LT20_HERO_DETAILS` (line 238), indexed by position, plus the name.
- `ppt-service/standard_people.py:154-166` always passes both slots `("detail", "company")` to the geometry, even when a family fills only one; `:136-139` raises on a third detail field.
- The slot rule is already in the geometry: `reference_member_cards.py:348` puts `company` on row 3 and any other field on row 2.
So the new fields **map onto the existing slots** and nothing in the card geometry changes.

**Slot mapping.**

| Setting offered | Line 2 (the `detail` slot) | Line 3 (the `company` slot) |
|---|---|---|
| Name only | empty | empty |
| Role / Assignment Title | the role | empty |
| Category | the category | empty |
| Company | empty (see Q1) | the company |
| Category and Company | the category | the company |

The settings screen offers exactly these five choices (a single list), plus "use today's behaviour" while a role has no saved choice. A 4-line or Role + Category + Company combination cannot be configured, and the server rejects it (below). Company alone keeps today's rule (row 3, row 2 empty, as the sponsor slides look now); moving it up is owner question Q1.

**Data and payload.**
- Storage: `RoleDefinition.fieldsUnderPhoto Json?` = `{role, category, company}` booleans, additive, migration `20261009171000_role_fields_under_photo` with a `-- DOWN` comment. Null means legacy.
- Allowed values (zod `.strict()` plus `.refine`): `{}`, `{role}`, `{category}`, `{company}`, `{category, company}`. Everything else gives 400.
- Node (`src/lib/ppt/types.ts` `buildSlideData`, `designation-core.mjs`): when the flags exist, the slide data carries `memberFields: {role, category, company}` (echo) and per person only the keys the flags select. `role` = the assignment title (`resolveRoleSubtitle`) when the role flag is on; `category` = `memberCategoryLeaf`; `company` = company. **`subtitle` is sent empty** (the Python single-person branch falls back to `subtitle`, `templates_person.py:132`, and today `COMPANY_INFO` sends the company as `subtitle` as well as in `company`, `types.ts:158-186`, so the current slide may print the company twice; unverified on a real deck, the golden capture will show it). When the flags are absent the old code path runs untouched.

**Legacy dispatch when `memberFields` is absent (renderer-level).** Every Python builder first reads `data.get('memberFields')`. If it is `None` the existing lines run exactly as today. The existing behaviour per builder, which must stay identical:
- single person: `detail = " | ".join(role, category)`, `company` (`templates_person.py:132-143`);
- side by side: `detail = subtitle` only (`:376-386`);
- multi person (rect branch `_build_multi_person_rows`): `detail = person['role']` only; `company` is ignored (`:717-733`);
- sponsor card: `detail = subtitle` only (`templates_sponsor_card.py:57-66`);
- presenter card: forwards company and category (`templates_person.py:941-955`); unchanged, not role-configurable;
- champions: own category and company captions (`templates_champions.py:302-323`); unchanged.
With `memberFields` present: `detail = role or category` (never joined), `company = company if flagged`; multi person now passes the company slot only when `memberFields.company` is true, because the legacy multi payload carries `company` for every person (`types.ts:196`) and must not start showing it.

**Linked-layout path** (`ppt-service/linked_layout.py`). Only slides in `linked_layout_keys` take it (`slide_templates.py:260-266`). Two parts differ:
- The reference LT20 renderer (`_render_reference_member_cards`, `:423-522`) chooses its fields in `_reference_member_details` (`:346-360`) from `roleDisplayMode` only, and `_reference_member_value` (`:363-366`) falls back from company to category for `COMPANY_INFO`. With `memberFields` present, `_reference_member_details` returns the flags in slot order (`assignment` or `category` for line 2, `company` for line 3) and `_reference_member_value` does no fallback. The v1 frame-policy grid (`_render_member_card_grid`, `:321-340`) takes its detail fields from the master's own `primaryDetail` and `secondaryDetail` and ignores `memberFields`; that is stated in the control's help text for roles whose layout is a v1 master. Whether Kronos uses either linked path is **unverified**; the first MR report must say.
- An inconsistency to pin with a test: in the linked path a company-only caption list is `["company"]`, so on the hero it lands in the first detail row (`reference_member_cards.py:270-273`, by position), while the standard path always sends both slots, so company is in the second row. The new path sends the slot-ordered list so both paths place company on line 3; a golden test compares the company box of both paths for counts 1 to 8.

**Truncation and auto-size** (owner rule: never truncate; auto-size).
- `ppt-service/linked_layout.py:154` (`_fitted_card_text`) cuts text with an ellipsis. It is used by the v1 frame-policy grid (`:308-340`) and the title (`:262`). Replace it: never cut; choose the font size with `_fit_member_size` using the slot height and line limit, and let the text frame wrap and shrink; the cut-off branch is deleted. Test: a 200-character company and a 60-character name are present in the XML in full.
- The standard and reference paths do not cut, but a one-line caption that does not fit at 8 pt keeps 8 pt and can wrap onto the next row (`templates_weekly.py:402-448` returns the 8 pt floor when no height is passed; `standard_people.py:69-73` passes no height for one-line captions). On the **new** path only, pass the slot height so the size keeps falling (floor 1 pt, `_ABSOLUTE_MIN_MEMBER_FONT_PT`) until the text fits on one line. The legacy path is not touched, so legacy output stays byte-identical.

**Showrunner permission** (narrow, not `roles.manage`): C.7.

**Golden and renderer tests required (one MR, Node and Python together).**
1. **G1, legacy goldens, captured first from the starting commit:** for each builder above, counts 1 to 8 where it supports them, all five `DisplayMode` values, a payload without `memberFields`: extract text, boxes and font sizes from the generated PPTX and commit the JSON. The same test must pass unchanged after the change.
2. **G2, linked goldens:** the reference LT20 path with each `roleDisplayMode` and no `memberFields`; the v1 grid with a fixture master. Unchanged after the change.
3. **G3, new behaviour:** five settings x counts 1 to 8: photo boxes equal the legacy photo boxes and `LT20_FIXED_PHOTO_SIZES`; exactly the expected lines exist and none else; no 4th text box; line 3 is the `company` slot; company box equals across the standard and linked paths; long text appears in full.
4. **G4, Node:** with no saved setting the payload equals today's (existing tests untouched plus a snapshot); each of the five settings gives the exact keys; `subtitle` is empty.
5. Permission and schema tests (C.7).
6. Theme A golden and champions golden unchanged.

**Three-part verification.** (a) The tests and E3 (the matrix deck). (b) Showrunner on staging: President = Name + Role; a group role = Name + Category + Company; generate. (c) Khushi in PowerPoint: counts 1, 2, 3, 4, 5 and 8, each field on its own line, photos not moved against a deck of the previous commit, a long name and a long company shown in full.

**Size.** M, smaller than v2 (no card geometry work): about 6 agent-hours in one lane (Node, Python, permission, control).

**How it folds into the rebuild.** The payload key `memberFields` has the same three booleans as Phase 3 J06, so J06.1 adds "the layout's own `memberFields` wins" and the editor rail. J01.C seeds each layout from `RoleDefinition.fieldsUnderPhoto` first and `displayMode` second.

---

### B.3 Must-have 3: Champions of the Month spread evenly (L08)

**Owner result:** members are spread evenly across slides by the number in each category, at most 8 per slide by default. 18 gives 6 + 6 + 6. "Max visitors invited" had a disproportionate setup too.

**Finding.** "Most Visitors" is one of the four PALMS categories (Most Referrals, Most 1-2-1s, Most Visitors, Most TYFCB) and goes through the same function, so one fix covers all four. A category can only have more than one winner when winners **tie** at the top value, so the bad split shows in tie-heavy months. The Welcome Visitors list is a different slide with a locked decision ("first 6 on slide 1, next 6 on slide 2", `templates_misc.py`). **Do not touch it.**

**Change.**
- In `buildChampionPagePlan`, replace the sequential slice by chunk sizes from `distributeEvenly(group.members.length, capacity)`. Capacity stays `CHAMPION_PALMS_MAX_PER_PAGE = 8`. Names stay in alphabetical order (`compareChampions`), so the earlier pages hold the earlier names.
- The page count does not change (`ceil(n / 8)` equals the length of `distributeEvenly`), so slide numbering and slide health need no change. A parity test proves it.
- Optional one-line follow-up (lane A2 owns `designation-core.mjs`, so A2 does it itself, last): the role-based fallback uses the same even split (`Array.from({length: ceil(...)}` becomes `distributeEvenly`). It matters only when there is no PALMS data.

**Files.** `{P}champion-pages.mjs`, `tests/unit/champion-pages.test.mjs`, `tests/unit/slide-numbering-champions-auto.test.mjs` (lane B4); optional `designation-core.mjs` hunk (lane A2). Python: new test only (`ppt-service/tests/test_multi_person_balanced.py`).

**Failing tests first.** `champion-pages.test.mjs`: 18 winners at cap 8 give `[6,6,6]`; 9 give `[5,4]`; 8 give `[8]`; first page holds the alphabetically first names. Today it gives 8, 8, 2. Parity: `countChampionPages` equals `buildChampionPagePlan(...).pages.length` for 0 to 30 winners.

**Three-part verification.** (a) The tests, plus a fixture deck. (b) Staging cannot fetch, so Driver A seeds a made-up month with a 9-way tie in one category on the second test chapter (the lane supplies the seed script in its MR); Chapter Admin generates. (c) Khushi reads every Champions page in PowerPoint: sizes 5 + 4, no single-member page, month label present, no "Page" text.

**Size.** S (about 1.5 agent-hours with tests).

**Owner decision D2.** "By the number in each category" is read as per category. If the owner meant one spread across categories, say so now.

**How it folds into the rebuild.** This is Phase 3 L08 exactly. Later, J05 changes the cap source to `min(8, chapter multiCap)`. Nothing is redone.

---

### B.4 Must-have 4: member photos, one size and alignment (L01.2 and L01.3, constants as today)

**Owner result:** consistent sizing and alignment through the deck.

**Finding.** The fixed table and the shared grid are built; the rule behind the table is already satisfied by the constants. The open question is which slide families still draw photos outside the shared grid. That is a measurement, not a guess.

**Change.**
1. **Audit first (V-TOOL).** Generate the LT20 deck for Kronos from the **pre-merge** staging baseline. For every slide with photos, count them and compare each photo box with `LT20_FIXED_PHOTO_SIZES` (plus left-edge alignment per row) within 0.002 in. List every family that does not match. Include Weekly and R&T (report only).
2. **Route each outlier** through `render_standard_people_slide` and add it to `_RECT_STANDARD_PERSON_TEMPLATES`, or fix it where it stands (candidates: `build_person_stats_slide`, `build_champion_slide`, `_build_person_grid_slide`, and the L03 list: One Plus, Four Diamonds text sizes, Chapter Partners, Gold Sponsor, President Announcement, VP). Only rows the audit marks FAIL are touched.
3. **No** `memberGrid` theme setting, no derive function (that is L01.1, REBUILD). Theme A is untouched.
4. If the audit shows zero mismatches, the task closes with the audit output attached, and the test stays as a guard.

**Files.** `{S}reference_member_cards.py` (if a constant is wrong), `{S}slide_templates.py` (allow-list; owned by lane A1, so `HANDOVER(A1)`), `{S}templates_person.py`, `{S}templates_content.py`, `{S}templates_champions.py`, `{S}templates_sponsor_card.py`, `{S}linked_layout.py` (all lane A3), tests `ppt-service/tests/test_member_grid_all_families.py` (A3, new), `ppt-service/tests/deck_geometry.py` (lane B1, new).

**Failing test first.** `test_member_grid_all_families.py`: for each of single, side by side, multi, presenter, sponsor card, sponsor, champions, for counts 1 to 8 in rect mode: every photo box equals the table; separate text blocks at least 0.10 in apart (captions inside one card follow B.2); inside the slide; clear of keep-out zones. It fails only for the outliers.

**Three-part verification.** (a) The audit output before and after (a table: slide, family, count, expected, found); `deck_diff` zero for slides not in the outlier list. (b) Chapter Admin and Showrunner generate and tick each row of the size table on: President (1), a 2-, 3-, 4-, 5- and 8-person role, Champions, Gold Sponsor, Chapter Partners, One Plus, Four Diamonds, VP. (c) Khushi: PowerPoint, look for overlaps, clipped names, anything under the footer art.

**Size.** M (about 5 agent-hours if outliers exist; 1 if not).

**How it folds into the rebuild.** Phase 3 L01.2 and L01.3 are this work. L01.1 later replaces the constants with `derive_fixed_photo_sizes` and its test asserts equality with the table, so the Saturday test stays valid.

---

### B.5 Must-have 5: stats editable at the last moment (N04-LITE)

**Owner result:** stats can be edited right before the presentation.

**Finding.** The editing path works today (Slide Manager, pencil, Save; Generate reads the saved value). It fails the "last moment" test in two ways: closing the panel discards unsaved typing without a word, and there is no quick way to the two stats slides. The icons are missing because the editor has no icon field.

**Change (all in Slide Manager).**
1. **Dirty-close guard** in `SlideContentPanel.tsx`: closing with `dirty` asks "Discard your changes?" (a small dialog, not a browser `confirm()`), Cancel keeps the panel open.
2. **Saved confirmation:** after Save, a visible "Saved 14:32" line that stays until the next change (the panel closes today with no message). A failed save keeps the panel open with the error (it does that already).
3. **Edit link:** `{D}slide-manager?edit=<slideKey>` opens the content panel on load. The two bookmarks are `slide_28_global_stats` and `slide_29_india_stats`.
4. **Icon select (only if the staging check shows icons are missing):** `StatListField` gets an icon select from the 15 names in `ppt-service/static/assets/icons/`, as in T14.Q. S.
5. **Check, no code:** Driver A confirms the stat value and label in the downloaded PPTX are ordinary text boxes (`build_stats_slide` uses `add_textbox`), so a last-second fix in PowerPoint is a fallback.

**Files.** `{D}slide-manager/SlideContentPanel.tsx`, `{D}slide-manager/page.tsx` (read the `edit` param), `{D}slide-manager/fields/StatListField.tsx` (all lane B3; the `?edit=` read in `page.tsx` is `HANDOVER(A4)`). New test files.

**Failing tests first.** `SlideContentPanel.dirty-close.test.tsx`: dirty close asks, Cancel keeps, Discard closes; clean close does not ask. `slide-manager/__tests__/edit-link.test.tsx`: the param opens that slide. Optional `StatListField` icon test.

**Three-part verification.** (a) Tests; a recording or screenshots. (b) Showrunner: open the Global Stats link, change one figure, close without saving (asked), come back, save (Saved shown), generate, find the figure on the slide. Measure the whole cycle with the clock. (c) Khushi: the stats slides in PowerPoint, text fits, icons present or the gap noted.

**Size.** S (about 2 agent-hours; 3 with the icon select).

**How it folds into the rebuild.** T14 (central numbers, chapter override, source hint, "Use platform values") builds on the same `StatListField`. K05/K06 replaces the panel for non-copy slides: it reuses the discard guard (extract it as a small hook, `useConfirmDiscard`, in this MR).

---

## C. Saturday set v3

Version 3 replaces "Saturday set v2". It applies the owner's decisions of 9 Oct and fixes the problems the two reviews found in v2 (Astra ultra and Sol high). The one-page working sheet for the day is [2026-10-09-ppt-friday-waves.md](2026-10-09-ppt-friday-waves.md). **Section C must match it. Where the code disagrees with the sheet, C.15 lists the conflict.**

### C.1 The model in ten lines

1. **Six build lanes (L1 to L6) run as Antigravity agent lanes. Khushi is the driver, the integrator and the tester. Sasha releases.** Claude is not in the build loop.
2. A lane builds on its own branch in its own worktree, tests first, and opens an MR to `next` with its evidence. **A lane never merges.** Only Khushi merges.
3. **Check before building.** Each lane's first output is a short report: what it found in the code, what it will change, which files, how it will prove it. Khushi reads it (about 8 minutes each) and corrects the lane only if it misread the goal. Silence means go.
4. **One bundle at a time** reaches `next` (C.2, C.3). No `REVIEWED` comments, no issue-comment lock, no second approver (`CLAUDE.md`: no manual approval gates). Khushi's staging and PowerPoint checks after each merge feed fix MRs; they are not a merge gate.
5. **Releases are Sasha's fast-forward of `main` to a green `next` pipeline SHA** (proven 9 Oct 00:52). CI-PROMOTE and `release/*` branches wait until after the 14 Oct meeting (C.2).
6. **Verification fits one person** (C.8). Lane evidence comes first (tests, generated deck, screenshots, measurement tables); Khushi's time goes to the staging check and the real PowerPoint check after each merge, and one full-deck walkthrough on the frozen commit. Her minutes are budgeted, with slack and a cut order.
7. **Smaller Friday scope (owner, 9 Oct):** G50, I02 + W5-A, N09, F02, N02, N01 skip with visible warnings on every path, the five must-haves, and only the reliability work they need (CI-PYTEST). Data sweeps and check-only items moved to Monday (D.3).
8. **Rollback is honest** (C.9): an image rollback does not undo data. F02 and K04 data changes need a snapshot and a tested inverse.
9. **Current layout only.** UX and REBUILD stay deferred to Monday, on staging (section D).
10. **No waivers for the must-haves.** A degraded form is a recorded downgrade that Sasha accepts, not a PASS.

### C.2 Release path and the merge procedure

**Release path (until after the meeting on Wed 14 Oct).** Drop CI-PROMOTE, `release-preview`, `deploy-release-staging` and every `release/*` branch. They fail today (Astra, Sol finding 1): `scripts/release-bootstrap.sh:15-18` and `scripts/deploy-next-remote.sh:22-25` reject an image tag that is not a prefix of `EXPECTED_COMMIT_SHA`, and `.gitlab-ci.yml:40-48` suppresses `release/*` push pipelines. The proven way stays: Sasha fast-forwards `main` to a `next` SHA whose own pipeline was green. `main` is only ever fast-forwarded, so it is always an ancestor of `next`.

Before each release Sasha (or Khushi, read-only) checks: `git merge-base --is-ancestor gitlab/main <SHA>`; the `next` pipeline of exactly that SHA is green including `deploy-next`; the three images `app`, `ppt-service`, `worker` exist with tag `<short SHA>` (unverified command: registry listing); the evidence record for the cut exists.

**Release cuts, as specific `next` SHAs.** Names match the waves sheet.

| Cut | SHA is the `next` tip right after | Contents | Target time (IST) |
|---|---|---|---|
| **R1** | bundle 1b (I02 + W5-A) merged and deployed | G50, CI-PYTEST, N09, I02 + W5-A | Fri 13:30 |
| **R1b** | bundle 3 (F02) merged and deployed | R1 plus F02-MIN | Fri 15:00, only after Sasha's SELECT shows Deepak flagged in production. Hard latest Mon 12 Oct 12:00 |
| **R2** | the frozen candidate `S` plus Friday-evening and Saturday fix merges, when every item is PASS | R1b plus bundles 4 to 8 (the five must-haves, N01, N02) plus F10 and F07 MR 1 | **Fri about 21:30 if all PASS; otherwise Sat, no later than 14:00** (owner, Q5) |
| **Hotfix** | the fix merged onto `next` | R2 plus the fix | Only if needed Tue 13 Oct; Sasha fast-forwards again |

The hotfix path means any hotfix also ships whatever else is on `next`. So **UX and REBUILD work does not merge to `next` until after the 14 Oct meeting** (owner question Q2). Until then it lives on branches.

**Merge procedure (Khushi is the single merger; lanes never merge, and nobody else merges lane MRs).** For each bundle, in the order of C.3:

1. Rebase the bundle branch onto the current `next` tip (`git fetch gitlab && git rebase gitlab/next`), then `npx prisma generate` (always, after any schema change or rebase), then the full local gate (C.9).
2. Push. The MR pipeline must be **green on the rebased head SHA**.
3. **Target-base check, at merge time:** `git merge-base gitlab/next <MR head>` must equal `git rev-parse gitlab/next`. If `next` moved, go back to step 1.
4. Merge with `glab mr merge <id> --sha <head SHA>` (the head SHA guard means exactly the tested commit is merged). Merge commit, no squash (project setting unverified; D11 in v2 stays a pre-flight check).
5. Wait for the `next` pipeline and `deploy-next` to finish green (measured about 12.3 minutes of wall time; the waves sheet allows about 20 with queueing). Then run the **post-deploy check**: the staging build id equals the merged SHA, one deck generates with the expected slide count, then the item's staging and PowerPoint check (C.8).
6. **If `next` goes red or a post-deploy check fails:** stop. Revert that bundle's merge commit (`git revert -m 1 <merge SHA>`) through a fast-track MR, wait for green, continue with the next bundle. Nothing else merges meanwhile.
7. To save time, the next bundle's rebase and MR pipeline (step 1 and 2) start as soon as step 4 is done, in parallel with step 5.

Khushi's checks happen on staging after the deploy and feed fix MRs. They are not a merge gate.

Steps 1 to 3 need no special tools: GitLab's Rebase button (or the git commands), the MR pipeline page for the head SHA, and `git fetch gitlab && git merge-base gitlab/next <MR head>` compared with `git rev-parse gitlab/next`.

### C.3 The eight bundles

A bundle is one lane's coherent change with exclusive file ownership and its own acceptance. A bundle may be one or two MRs from the same lane, merged in the order shown. "Gate" always includes C.9.

| # | Bundle | Lane | MRs (merge order) | Depends on | Exclusive files (full list in C.4) | Acceptance (all automated unless marked K = Khushi) |
|---|---|---|---|---|---|---|
| 1 | **ROSTER SAFETY**: G50, then I02 + W5-A | L1 | 1a G50; 1b I02 + W5-A | 1a before 1b. Both before F02 | `src/app/api/internal/bni-fetch/submit/route.ts`, `src/lib/import/**`, `src/lib/ppt/seating-members.ts`, `{A}members/route.ts` (POST), `Member` model and migration `20261009130000_member_waiting_for_bni` | G50: a report matching 40 percent of active members deactivates nobody, on the PALMS loop and the Slips Audit loop; the Upload path (`src/lib/import/processor.ts`) never deactivates. I02: a flagged member is skipped by both loops; the flag clears when BNI lists the person; a hand-added member (POST) is flagged. **W5-A**: seated members who are still active come first in seat order, then active unseated members are appended in a stable order, inactive members never appear (`seating-members.ts:86-90,122-139`). K: add a test member, generate, find him in Weekly and R&T in PowerPoint |
| 2 | **PIPELINE AND DATE**: CI-PYTEST, then N09 | L2 | 2a CI-PYTEST; 2b N09 | none | `.gitlab-ci.yml`, `scripts/ci/**`, `ppt-service/ci-deselect.txt`; N09: `GenerateDeckPanel.tsx`, `PptDownloadHeaderButton.tsx`, `{D}showrunner/page.tsx`, `src/lib/showrunner/meeting-data.ts`, new `default-meeting-date.ts` | CI-PYTEST: job `ppt-service-pytest` in stage `validate`, `needs: []`, and `deploy-next` lists it under `needs`; deselect file bounded (C.9). N09: the six-case clock table (gap specs, Task N09) |
| 3 | **FETCH RAMP**: F02-MIN | L1 | 3 | 1 live in production, owner SELECT pasted | `src/lib/bni-automation/**`, `worker/src/queue/scheduler.ts`, `BniFetchSchedule` default, migration `20261009150000_meeting_day_scheduling_for_all` | Test that can pass (C.5 F02 test). Snapshot and inverse script (C.9) |
| 4 | **SMALL MUST-HAVES**: L08, then N04-LITE | L6 | 4a L08; 4b N04-LITE | none | `src/lib/ppt/champion-pages.mjs`, `tests/unit/champion-pages.test.mjs`, `tests/unit/slide-numbering-champions-auto.test.mjs`; `{D}slide-manager/SlideContentPanel.tsx`, `fields/StatListField.tsx`, new `useConfirmDiscard.ts`, `edit-link.ts`, and the six-line `?edit=` read in `{D}slide-manager/page.tsx` | L08: 18 gives `[6,6,6]`, 9 gives `[5,4]`, parity test 0 to 30. N04: dirty-close asks, Saved line, `?edit=` opens the panel. K: seeded 9-way tie (5 + 4) and the stats cycle |
| 5 | **SKIP-SAFE**: !374, N01-MIN, N01-W on every path | L5 | 5 (one MR, one bundle) | none; merges before bundles 7 and 9 | `ppt-service/slide_templates.py` (isolation), `full_generation.py` (`GenerationResult`, `generate_full_deck` only), `ppt-service/ppt_jobs/**`, `src/lib/ppt/jobs/**`, `{AR}` (warnings and attachments blocks only), `chapter-layout-injection.ts` and the !374 files, `GenerateDeckPanel.tsx`, `PptDownloadHeaderButton.tsx`, `src/components/showrunner/MeetingBuildPanel.tsx`, `{D}ppt-builder/page.tsx`, new `src/components/ppt/DeckWarnings.tsx` | Section C.6. All four paths show the warning; a forced failure leaves the neighbours intact |
| 6 | **FIELDS**: J06-LITE and the Showrunner permission; photo audit after | L4 | 6a fields + permission (one MR, Node and Python together); 6b L01.2/L01.3 audit and outlier fixes | 5 merged first (shares `slide_templates.py` for 6b). Migration `20261009171000_role_fields_under_photo` | B.2 file list | B.2 tests, C.7 |
| 7 | **COPIES**: K04-EARLY | L3 | 7 (one MR) | **5 merged first** (shares `{AR}` and `full_generation.py`); 4b merged first (shares `slide-manager/page.tsx`). Migration `20261009170000_slide_copy_of` | B.1 file list | C.5 K04 section |
| 8 | **ONE DOWNLOAD**: N02-MIN | L2 | 8 | **5 merged first**, then L2 rebases (shares the panel files and the hook) | `src/hooks/usePptGenerationJob.ts`, `GenerateDeckPanel.tsx`, `PptDownloadHeaderButton.tsx` (baton returns to L2) | Gap specs Task N02-MIN; the header dialog stays open and shows warnings plus one link |

**Order of merging into `next`:** 1a G50, 2a CI-PYTEST, 2b N09, 1b I02 + W5-A (release R1), 4a L08, 3 F02-MIN, 4b N04-LITE (release R1b after 3), 5 SKIP-SAFE, 6a FIELDS, 7 COPIES, 8 N02-MIN, 6b photo outliers (release R2 after Saturday sign-off). This is the waves sheet order with the merge times of C.11.

### C.4 Lanes, files, and who touches what when

Six lanes run at once (the maximum). Each lane is one agent session that Khushi starts in its own worktree.

| Lane | Name | Tasks, in order | Exclusive files |
|---|---|---|---|
| **L1** | DATA SAFETY | G50, then I02 + W5-A, then F02-MIN | Bundle 1 and 3 files above; `prisma/schema.prisma` hunks for `Member` and `BniFetchSchedule`; `worker/**` |
| **L2** | PIPELINE AND DATE | CI-PYTEST, then N09, then N02-MIN (after bundle 5) | `.gitlab-ci.yml`, `scripts/ci/**`, `scripts/tests/**`, `ppt-service/ci-deselect.txt`; panel, header, hook, Showrunner page, `meeting-data.ts`, `default-meeting-date.ts` |
| **L3** | COPIES | K04-EARLY (Node, Python, conversion script with read-only report) | `{A}slide-definitions/**`, `src/app/api/ppt/preview-slide/**`, `src/app/api/ppt/slide-health/route.ts`, `{P}copy-follows-original.mjs`, `src/lib/ppt/role-slide-links-route.ts`, `role-slide-mapping-service.ts`, `src/hooks/useRoleSlideLinks.ts`, `useSlideDefinitions.ts`, `scripts/ppt/convert-clones-to-linked.ts`, `{D}slide-manager/page.tsx`, `SlideDefinition` model hunk, `build_slides_config` in `full_generation.py` |
| **L4** | FIELDS AND PHOTOS | J06-LITE and permission, then L01.2/L01.3 | `{P}types.ts`, `{P}member-fields.mjs`, `{P}generators/designation-core.mjs`, `{A}role-definitions/**`, `src/lib/roles/**`, `src/components/roles/**`, the Assignments and Slide Rules pages (mount lines), `ppt-service/standard_people.py`, `reference_member_cards.py`, `linked_layout.py`, `templates_person.py`, `templates_sponsor_card.py`, `templates_content.py`, `templates_champions.py` (golden test only unless a fix is needed), `RoleDefinition` model hunk |
| **L5** | SKIP SAFELY | rebase !374, then N01-MIN + N01-W (one bundle) | Bundle 5 files |
| **L6** | CHAMPIONS AND STATS | L08, then N04-LITE | Bundle 4 files |

**Files that two lanes need, settled by merge order (the later lane rebases and resolves).** The waves sheet says only `{AR}` is shared. In the code I found more (C.15 item 1). Ownership is exclusive at any moment; it moves by merge order.

| File | First (merges earlier) | Then | Rule |
|---|---|---|---|
| `{AR}` (`auto-generate/route.ts`) | L5 (warnings, attachments, `skipFromDeck`) | L3 (`slide_copies`, `deckAllowed` for copies) | L3 rebases after bundle 5 |
| `ppt-service/full_generation.py` | L5 (`GenerationResult`, `generate_full_deck`) | L3 (`build_slides_config`, lines 74-80) | different functions; L3 rebases |
| `ppt-service/slide_templates.py` | L5 (isolation loop) | L4 6b (allow-list line, `_RECT_STANDARD_PERSON_TEMPLATES`) | L4 6b waits for bundle 5 |
| `GenerateDeckPanel.tsx`, `PptDownloadHeaderButton.tsx`, `usePptGenerationJob.ts` | L2 (N09) | L5 (warnings UI), then L2 (N02) | baton passes by merge order 2b, 5, 8. L2 does not touch them between 2b and 8 |
| `{D}slide-manager/page.tsx` | L6 (`?edit=` read) | L3 | L3 rebases after 4b |
| `prisma/schema.prisma` | L1 (`Member`, `BniFetchSchedule`) | L3 (`SlideDefinition`), L4 (`RoleDefinition`) | different models; each lane owns its own migration folder, named in merge order (below) |
| `ppt-service/ppt_jobs/models.py`, `src/lib/ppt/jobs/types.ts` | L5 only | - | no other lane touches job warnings |

**Migration folder names are fixed, in merge order**, so no migration sorts before one already applied: `20261009130000_member_waiting_for_bni`, `20261009150000_meeting_day_scheduling_for_all`, `20261009170000_slide_copy_of`, `20261009171000_role_fields_under_photo`. (Whether `prisma migrate deploy` accepts an out-of-order name is unverified; the naming avoids the question.) Each has a `-- DOWN` comment and a receipt from a throwaway Postgres.

**Contracts between lanes (both briefs carry this text).**

| Contract | Text |
|---|---|
| Job warnings (L5 only, used by nobody else on Friday) | See C.6 |
| Copy payload (L3 internal) | The route sends `slide_copies: [{id, copy_of, label, section}]` at top level of the meeting payload. Python `build_slides_config` resolves each copy from the original's definition and data. See bundle 7 |
| Person payload for the card engine (L4 internal) | See B.2 |
| Schema | Four folders above |

### C.5 Per-item designs that the reviews asked for

**G50 (bundle 1a).** One pure function in `src/lib/import/roster-sync.ts` decides for both loops: skip deactivation when fewer than half of the active members are matched and there are more than 5. Applied to the PALMS loop in `bni-fetch/submit/route.ts` (the Slips Audit loop already has this rule). Tests per path as in the table.

**I02 + W5-A (bundle 1b), with the test that can pass.** v2's I02 test was impossible because seating returns assigned members only (`seating-members.ts:86-90`) and `loadSeatingOrderMembers` keeps only seats with a member (`:122-139`). W5-A fixes exactly that: seated active members in seat order, then unseated active members appended (stable order: member creation time, then id), inactive members dropped. Test: seating with 3 seats, 4 active members (one hand-added, flagged): the roster is 3 + 1; an inactive seated member is dropped; no seating at all keeps today's behaviour. K check in PowerPoint is item 2 of the sheet.

**F02-MIN (bundle 3), with a test that can pass.** v2's staging check was impossible: `FetchStatusCard.tsx:345-359` shows timing only when the schedule is enabled, and "Waiting for scheduler" when `nextScheduledAt` is null, and staging fetches stay off. New acceptance:
1. Unit tests (the four in gap specs, Task F02-MIN): the ramp table (every instant has a next run under 13.2 hours away), `enableSchedule` update sets the flag, `disableSchedule` create sets the flag, the migration SQL test.
2. **Computed-next-run read** on a throwaway Postgres on this PC (`docker run --rm`): seed rows that look like production before the migration (flag false, `nextScheduledAt` set, one enabled, one disabled), apply the migration, then call the worker's scheduling function (`calculateNextFetchTimeAligned` through the same code path the scheduler uses) with a stubbed queue and a fixed clock. Assert each enabled row gets a next run less than 13.2 hours away and that nothing was enqueued by the test except through the stub. This proves the ramp without a real BNI fetch and without enabling a schedule on staging.
3. Staging after deploy: `SELECT "chapterId","isEnabled","useMeetingDayScheduling","nextScheduledAt" FROM "BniFetchSchedule"` shows `true` for every row (the migration clears `nextScheduledAt`; null is expected and is not a failure).
4. **Production check is Sasha's SELECT after release R1b** (no separate DB person): `nextScheduledAt` for Kronos within about 13 hours after the worker's next loop; 12 hours later new `BniFetchJob` rows with `triggerType = 'SCHEDULED'`.
5. Pre-change snapshot and inverse: C.9.

**N09, N02-MIN.** As in the gap specs (Tasks N09, N02-MIN). N02: the header dialog stays open after Generate and shows the warnings from C.6 and one download link.

**L08 and N04-LITE.** B.3 and B.5 unchanged. The nine-way tie seed script is part of bundle 4a.

**K04-EARLY (bundle 7): copies, with the three review fixes.** B.1 explains the design; this is what changes in v3.

*1. Read-only diff report first (no data is changed by it).* `scripts/ppt/convert-clones-to-linked.ts --chapter <slug> --report` writes `artifacts/day1/copy-report-<chapter>-<timestamp>.md` and changes nothing. For each repeated slide (President 13, Title Sponsor 2, Gold Sponsor 2, Welcome Visitors 2 to 3, and the Leadership Team group in report-only mode) it lists the original, every copy, and per copy the differences:

| Compared | Source |
|---|---|
| Built-in definition: template, fields, `recurring_group` | `ppt-service/meeting_config.py` (section label and title default are listed as "expected, not content") |
| `SlideDefinition` row: `templateKey`, `slideType`, `config` JSON (deep equal), layout columns, `isEnabled` | database |
| `RoleSlideMapping` rows: role, template, display mode | database |
| Effective render input: the object the route would send for that slide key (people, typed visitor list, uploaded media paths) | computed by the same route function (unverified that it can be called outside the request; fallback: compare `config` plus mapping plus the role's current designations) |

*2. Rule.* Identical copies convert. A copy that differs is **listed, left alone, and never forced** (owner rule). There is **no `--force` flag** in this build. The owner answers per copy on Friday evening or Monday (Q6); only a later change adds a deliberate overwrite option.

*3. Acceptance, corrected.* Zero diff applies **only to copies that were identical**. For them: `deck_diff` before and after shows zero differences in text, shape boxes, photo boxes, and the same slide count, except an enumerated list of expected differences, which is: none for slide content; slide number text is ignored by the tool option. For copies that were not identical, the acceptance is the opposite: the report lists them and the post-apply deck is unchanged for them.

*4. The three code traps (each needs a test).*
- `full_generation.py:74-80` skips a custom definition whose id is already known, and the built-in copies (`slide_10_president_announcement_2` and the rest in `meeting_config.py`) are known ids. So the copy mechanism cannot go through `custom_slide_defs`. It goes through a separate top-level `slide_copies` list that `build_slides_config` handles before the loop: for each copy it builds the definition from the original's (`dict(original_def, id=copy_id, label=copy_label, section=copy_section, order=copy_order)`), drops `recurring_group`, and sets `slide_data[copy_id]` to a deep copy of `slide_data[original_id]`. Test with a built-in id and with a `slide_copy_<hex>` id.
- `{AR}:512-514` sends only `isCustom` definitions. The route therefore also builds `slide_copies` from every `SlideDefinition` with `copyOfSlideId`, whatever `isCustom` says. Test: a built-in-id copy is sent.
- `templates_misc.py:192-221` paginates visitors at 6 per slide (`VISITORS_PER_SLIDE`). **Expected physical slides for Welcome Visitors = (number of logical slides, original plus copies) x ceil(N / 6), with at least 1 per logical slide when N = 0.** Example: 2 logical slides and 7 visitors give 4 physical slides; 3 logical slides and 6 visitors give 3; 3 logical slides and 13 visitors give 9. Test fixtures N = 0, 6, 7, 13. Slide numbering keys the extra pages with `__<digits>` (`OVERFLOW_KEY_RE`); copy ids contain no `__`.

*5. Saved deck order.* `{AR}:608-615` drops a slide that is not in the chosen saved deck order. A new copy would be dropped silently. Rule in the route: a copy is allowed when its original is allowed. Before building, the owner SELECT in pre-flight says whether Kronos has a default saved deck. N01-W (C.6) also names any enabled slide dropped by deck order.

*6. Data change safety:* C.9.

### C.6 SKIP-SAFE: what the warning contract is, and the four paths

Today the job warning contract allows one code only. `ppt-service/ppt_jobs/models.py:189-205` accepts only `CHAMPION_PAGE_CAP_EXCEEDED` and `src/lib/ppt/jobs/types.ts:193-224` checks exact keys and rejects unknown codes. The gap specs' N01-MIN avoided widening it; v3 must widen it because the owner wants the warning on every path.

**One change, in the same MR:**
- Python `JobWarning` becomes a tagged union. New codes: `SLIDE_OMITTED` (render failure), `SLIDE_SKIPPED_MISSING_MEDIA` (disabled before rendering because its required image or video is missing; `{AR}:598-620`, `slideHasMissingRequiredAsset`), `SLIDE_NOT_IN_DECK_ORDER` (enabled but not in the chosen saved deck order; `{AR}:608-615`), `ATTACHMENT_MISSING` (a linked PowerPoint file could not be found; `{AR}:767-772`, `collectExternalAttachments(..., {skipMissing: true})`). Each carries `slideKey`, a plain `label`, and a plain `reason`.
- TypeScript `parsePptJobStatus` is **tolerant**: it keeps known warnings with their fields and keeps unknown codes as a generic `{code, slideKey?, label?}` instead of failing the job. A test pins that an unknown code never makes a status invalid. Python `JobRecord.from_dict` stays strict for keys it owns but accepts the union.
- Sources: the route adds the three pre-render kinds to `generationWarnings` (the array already travels in the payload as `warnings`, `{AR}:630` and `store.py:35-39`). The renderer's `omitted_slides` (N01-MIN, slides skipped inside `slide_templates.py`) is added by `ppt_jobs/manager.py` `_run_job` (line 442 area) to `record.warnings` before the job turns READY.
- Display: one component `DeckWarnings.tsx`, a plain list: "N slide(s) were left out: <names>. Reason." It renders in **every** place a finished deck is offered: `GenerateDeckPanel.tsx` (the Showrunner Generate panel), `PptDownloadHeaderButton.tsx` (the header download dialog; it closes on success today at `handleDownload`, so it must stay open), `MeetingBuildPanel.tsx` (the Showrunner "Review deck" link), and `{D}ppt-builder/page.tsx` (the manual "Download ZIP"). All four read `progress.warnings` from `usePptGenerationJob`. The `generate-bundle` route (manual builder) must also add the pre-render warnings or state in its test that it has none (unverified: the lane reads it).
- Tests: Python: one failing builder is skipped, others render, `omitted_slides` carries it, default callers still raise; node: each of the three route kinds produces its warning; unknown code accepted; React: each of the four components shows the list when warnings exist and shows nothing when empty.
- **No production hook to force a failure** (gap specs, Task N01-MIN, "Check before building" 3). The waves sheet asks for "a way to force one slide to fail on staging": use data. On the second test chapter, link a slide to a layout document that is then deleted; `slide_templates.py:236-237` raises "selected linked layout document is missing" and the slide is skipped. The lane documents the steps; Khushi creates and removes the fixture on the second test chapter before checking.
- Merge rule: the warning and the skip are **one MR**, so no tip can hold the skip without the warning.

### C.7 FIELDS: facts for the lane (details in B.2)

Summary of what the code check found (answers the owner's question): today's renderer already has three caption rows (Name, `detail`, `company`), so the new three-line rule maps onto existing slots. See B.2 for the table, the legacy dispatch, the linked path, the truncation rule and the golden tests.

**Showrunner permission (narrow, not `roles.manage`).**
- Today: `{A}role-definitions/[roleId]/route.ts:20` requires `roles.manage` for every PUT, and the mutation re-checks `roles.manage` in `src/lib/roles/role-definition-mutations.ts:29` (`actorScope`). Showrunner has only `ppt.read`, `ppt.edit`, `ppt.generate`, `seating.edit` (`src/lib/authorization/chapter-action.ts:94-99`). So a Showrunner save returns 403.
- Change: add a second schema `updateRoleFieldsUnderPhotoSchema = z.object({ fieldsUnderPhoto: ... }).strict()` and a function `updateRoleFieldsUnderPhoto(chapterId, roleId, actor, fields)` in `role-definition-mutations.ts` (own transaction, own history event `UPDATE`). In the PUT route: if the body has **exactly** the key `fieldsUnderPhoto`, authorize `ppt.edit` and call the new function; any other body keeps `roles.manage` exactly as today. Showrunner therefore changes only this one column and gains no role creation, deletion, mapping, designation or name edit.
- Tests: Showrunner PUT `{fieldsUnderPhoto}` gives 200; Showrunner PUT `{name}`, `{isActive}`, `{mappings}`, `{displayMode}` or a mixed body gives 403; Showrunner POST/DELETE on designations still 403; a plain member gets 403 on the new body; Chapter Admin still works with every body; an invalid combination gives 400.
- Unverified: whether a Showrunner can open the Assignments and Slide Rules pages at all (the grep showed no page-level gate; navigation gating not read). Khushi checks with the Showrunner login; if they cannot, the control must also be reachable from the Slide Manager role dialog.

### C.8 Verification for ONE person (Khushi)

**Rule:** the lane never signs off its own work. Khushi checks, after every merge is deployed to staging (staging.letsdoitsmartly.com), as a real user, and opens the deck in **real PowerPoint**. PASS needs (a) the lane's tests and evidence, (b) her staging check, (c) her PowerPoint check, recorded in the tracking issue "PPT Friday waves (9 Oct)".

**What a lane attaches to its MR (so Khushi does not have to rebuild evidence).** Every item states the SHA it was produced on; evidence for another SHA is void.

| Id | Evidence | Which bundle |
|---|---|---|
| E1 | Test output (last 40 lines of the gate) and the names of the tests that failed first | all |
| E2 | Baseline-versus-candidate deck comparison: only the slides this bundle names differ. Tool `deck_diff` (slide text, shape boxes, photo boxes; option to ignore slide-number text); the lane that needs it writes it under `artifacts/day1/tools/` (untracked, not shipped code) | 5, 6, 7 |
| E3 | Fields matrix deck: 5 options x counts 1 to 8, rendered locally from a fixture payload with the ppt-service code of the MR (no staging data); photo boxes compared with `LT20_FIXED_PHOTO_SIZES` | 6a |
| E4 | Copies: the read-only report on the staging chapter; apply, rollback and re-apply receipts with row-dump hashes | 7 |
| E5 | Role matrix as CA, SR, VP and a plain member on the role-fields PUT and the other role routes (expected 200 or 403), as a test file | 6a |
| E6 | Champions 9-way tie deck (5 + 4) from the seed script | 4a |
| E7 | F02 computed-next-run run on a throwaway Postgres | 3 |
| E8 | Screenshots of the warning list on all four paths (C.6) | 5 |

Slide renders for screenshots use the PowerPoint rendering method in `reference_gogreen_environments` (details unverified here). LibreOffice images, if used, are labelled "not PowerPoint" and never replace Khushi's PowerPoint check.

**Test logins.** Khushi needs one each for Chapter Admin (CA), Showrunner (SR), VP and a plain member on the Kronos staging chapter before 11:00. Unverified that they exist; Sasha creates them in pre-flight.

**Khushi's minutes (she is the only tester and also merges).**

| Window (IST) | What | Minutes | Available |
|---|---|---|---|
| Fri 10:00 to 13:00 | Read the lane reports (6 first reports plus short second reports for F02 and K04), about 8 each | 65 | 180 |
| Fri 10:30 to 18:30 | **Merge handling**: 12 MRs x about 10 minutes of her own time (rebase check, pipeline check on the exact commit, merge, watch the deploy, revert if red) | 120 | 480 |
| after each merge | **Staging and PowerPoint check**, per item: G50 5, I02 + W5-A 15, CI-PYTEST 5, N09 10, F02 5, L08 20, N04 20, N01 25, J06 40, L01 20, K04 40, N02 10 | 215 | (overlaps the line above) |
| Fri 19:00 to 21:00 | Full-deck walkthrough on the frozen commit: slideshow of the whole deck (45), re-check anything that failed (45) | 90 | 120 |
| Sat 09:00 to 13:00 | Users' checks: she answers and logs; re-checks fixed items | 60 | 240 |
| Sat 14:00 to 16:30 | Re-check only items that failed | 60 | 150 |
| **Friday total** | 65 + 120 + 215 + 90 | **490 min (8.2 hours)** | **660 min (10:00 to 21:00)** |
| **Friday plus Saturday** | | **610 min** | **1,050 min** |

Friday slack is 170 minutes (26 percent); Friday plus Saturday slack is 42 percent. **The binding limit on Friday is her attention, not CI.** Checks overlap with the CI wait of the next merge (a deploy takes about 12 to 20 minutes, C.9), so most of the 215 check minutes happen while the next MR is in its pipeline. If a check overruns, the next merge still proceeds (the check is not a gate), but a FAIL puts its fix MR first. The cut order in C.12 applies if Friday slack drops below 60 minutes. The waves sheet's older estimate "4 to 5 hours" is replaced by these numbers (C.15 item 4).

DB reads are Sasha's: F02 SELECTs 1 and 2, the Deepak SELECT, the default-saved-deck SELECT, the post-release schedule SELECT. No separate DB person.

### C.9 Gates, rollback, CI

**Local gate (the lane runs it before marking an MR ready; Khushi re-runs only what changed after her rebase).** `lint`, `tsc --noEmit`, `npm run test:unit`, `npm run test:node`, `npm run build` when routes or the server/client boundary changed, `npx prisma validate` and `prisma migrate deploy` on a throwaway Postgres (`docker run --rm`) when the schema changed, `pytest` when `ppt-service/**` changed, **and `npm run test:db`** against a throwaway Postgres for every bundle that touches the database or routes (bundles 1, 3, 5, 6, 7). Reason (Astra finding 8): `test:unit` runs only the `node` and `dom` projects, and the DB-gated suites, including `src/app/api/ppt/preview-slide/*/__tests__/route.test.ts`, are excluded (`vitest.config.ts:27-37,54,65`). The fixture environment variable names are documented at the top of each DB test file (`vitest.config.ts:33-37`); they were not read for this plan (unverified). The gate is listed in every lane prompt (C.14), so no gate script is needed.

**pytest in CI, with a bounded deselect list.** Job `ppt-service-pytest`: stage `validate`, `needs: []` so it runs in parallel (Astra: a stage-ordered job would add about 6 minutes), `python:3.12-slim`, `apt-get install ffmpeg`, `python -m pytest tests/ -q $(sed -n 's/^--deselect /--deselect /p' ci-deselect.txt)`. `ppt-service/ci-deselect.txt` begins with a line `# max-entries: N` where N is the count from the baseline run; a script `scripts/ci/check-deselect-growth.sh` fails the job if there are more entries than N. Raising N must be a visible diff line, and Khushi writes the reason in the MR before merging. `deploy-next` lists `ppt-service-pytest` under `needs`. Runs on MRs that change `ppt-service/**` or the CI file, and on every `next` push. No `allow_failure`.

**Rollback honesty (Astra finding 2, Sol finding 3).**
- `scripts/deploy-zero-downtime.sh:460-478`: a failed smoke test logs `smoke-failed`, prints "preserving accepted app/PPT pair" and exits 1. **It does not roll back.** The old app and ppt-service containers keep serving. Before that point the migrations have already run (`:368-370`) and the worker has been replaced (`:449-451`). Only the post-swap image assertions call `rollback_and_exit` (`:489`, `:497`).
- An image rollback never undoes data. The deploy writes `backups/pre-migrate-*.sql` first (contents unverified).
- So a failed deploy after F02 means: schedule rows are already changed. After K04 conversion: mappings are already removed. Therefore:
  - **F02 snapshot:** before R2, the owner SELECT output (`id, chapterId, isEnabled, useMeetingDayScheduling, nextScheduledAt, lastScheduledAt` for every row) is saved as `artifacts/day1/snapshots/bnischedule-<S7>-<time>.csv`. The inverse script `artifacts/day1/tools/f02-inverse.sql` restores those values by `UPDATE ... FROM (VALUES ...)`. It is **tested on staging first** (apply the migration on a copy of the rows, run the inverse, the SELECT equals the snapshot).
  - **K04 snapshot:** every `--apply` first writes `backups/clone-conversion-<chapter>-<time>.json` (each touched `SlideDefinition` row and its mapping rows). `--rollback <file>` restores them. Tested on staging: apply, rollback, the row dump hash equals the pre-apply hash, apply again.
  - A converted chapter's rollback is run before any code rollback; a code rollback alone leaves copies without their original data.

**CI budget, recomputed with measured numbers.** Measured: `unit-tests` 647 s, `build-next` 581 s, `semgrep-sast` 213 s, `deploy-next` 92 s. Estimated (E): `lint-and-typecheck` 420 s, `build-verify` 420 s, `ppt-service-pytest` 360 s. Four slots = 240 slot-minutes per hour.

| Pipeline | Jobs (slot-minutes) | Slot-minutes | Wall |
|---|---|---|---|
| MR pipeline | unit 10.8 + lint 7 (E) + build-verify 7 (E); + pytest 6 (E) when `ppt-service/**` or CI changed | 24.8 (30.8 with Python) | about 11 min (jobs in parallel) |
| `next` pipeline | unit 10.8 + build-next 9.7 + semgrep 3.6 + pytest 6 (E) + deploy 1.5 | 31.6 | 647 s + 92 s = about 12.3 min (deploy waits for unit and build-next; pytest runs beside them) |

One-bundle-at-a-time flow, per MR: initial MR pipeline 27.8 (blend of Python and Node) + rebased MR pipeline 27.8 + `next` pipeline 31.6 = **87 slot-minutes**. Twelve MRs = 1,044 slot-minutes. Between 10:30 and 19:00 there are 8.5 hours x 240 = 2,040 slot-minutes, so average load is **51 percent**.

Rate that fits: one cycle = max(`next` pipeline + deploy + checks = 12.3 + 4 = 16.3 min, rebase + MR pipeline = 3 + 11 = 14 min) = about 17 minutes. That is **3.5 merges per hour**; at that rate the load is 3.5 x 87 / 240 = 127 percent of capacity for an hour, so plan **at most 2.5 merges per hour in any hour (91 percent)**. The plan has 4 merges between 10:45 and 13:00 (about 1.8 per hour) and 8 between 13:45 and 18:30 (about 1.7 per hour), so the CI runner is not the bottleneck; Khushi's attention is (C.8). Lane pipelines on every push are the real risk: lanes open MRs only when the gate is green. Disk: the runner hit 100 percent on 6 Oct; check runner and staging VM before 10:00 and at 14:00; the deploy refuses above 80 percent; `cleanup-next-disk` is the manual job (it cleans the staging host only). The growth estimate of 0.26 GB per `next` push is unmeasured.

### C.10 Lanes, worktrees and usage limits

**Tool-agnostic.** Any agent tool that can edit files and run commands in a worktree works. Khushi starts one session per lane and pastes the common header (C.14) plus the lane block.

**Worktrees.** One unique path per MR: `.worktrees/<lane>-<n>` (for example `l1-1`, `l1-2`, `l4-1`, `l4-2`), branch `lane/<lane>-<n>`, created from `gitlab/next` (`git worktree add .worktrees/l1-1 -b lane/l1-1 gitlab/next`). Then `npm ci` and **`npx prisma generate`; run `npx prisma generate` again after every rebase and after any schema change.** v2 reused `.worktrees/{SLUG}` for the second MR, which fails (Astra, Sol).

**Usage limits.** If a lane hits a usage limit, restart it on the same brief with another model. (Check `git status` in its worktree first; the brief tells it to continue earlier work.)

**Visibility.** A lane that has not produced its check-before-building report within 20 minutes, or has shown no output for 10 minutes, is treated as stalled: Khushi restarts it as above.

**Concurrency.** Six lanes at once. A lane starts its next MR in a new worktree only after Khushi says its previous MR is merged or parked.

### C.11 Timeline, Friday 9 Oct (IST)

Matches the waves sheet (section 2a). Targets, not promises.

| Clock | Event |
|---|---|
| before 10:00 | Pre-flight by Sasha: SELECTs (F02 1 and 2, default saved deck, Deepak, linked-layout usage), test logins (CA, SR, VP, member). Disk check of the runner and the staging VM. Khushi confirms GitLab settings (merge method, pipelines must succeed) |
| 10:00 to 10:30 | Khushi reads the sheet, creates the worktrees, starts all six lanes on "check before building"; creates the tracking issue |
| 10:30 to 12:00 | Merge 1a G50, 2a CI-PYTEST, 2b N09 (in that order, one at a time), each followed by its check |
| by 13:00 | Merge 1b I02 + W5-A. The `next` tip after its deploy = **X1** |
| **13:30** | **R1**: Sasha fast-forwards `main` to X1: G50, CI-PYTEST, N09, I02 + W5-A. Sasha then runs the Deepak UPDATE and the SELECT |
| 13:45 | Merge 4a L08 |
| by 14:30 | Merge 3 F02-MIN (only with the SELECTs pasted). The `next` tip after its deploy = **X1b**. F02 snapshot saved before (C.9) |
| about 14:50 | Merge 4b N04-LITE |
| **15:00** | **R1b**: Sasha fast-forwards `main` to X1b (F02), after confirming Deepak is flagged in production |
| about 15:40 | Merge 5 SKIP-SAFE (ready by 15:30; if late, 6a and 7 wait because of shared files) |
| about 16:40 | Merge 6a FIELDS |
| about 17:30 | Merge 7 COPIES |
| about 18:00 | Merge 8 N02-MIN |
| about 18:30 | Merge 6b photo outliers (first to be cut) |
| **19:00** | **Freeze**: the `next` tip is recorded in the tracking issue as `S`. Nothing else merges tonight unless it fixes a FAIL |
| 19:00 to 21:00 | Full-deck PowerPoint walkthrough on `S` (C.8) |
| Sat 10 Oct | Users check slides and software on staging. Fixes the same day: at most two fix merges in the morning and three in the afternoon, spaced 25 minutes, each re-checked |
| Fri about 21:30, or Sat by 14:00 | **R2**: Sasha fast-forwards `main` to the verified `next` SHA: Friday evening if every item is PASS, otherwise Saturday no later than 14:00 (owner, Q5) |
| Mon 12 Oct | Production copy report to Sasha; identical copies converted with a rollback file kept. F02 hard latest is Mon 12:00 if R1b slipped |
| Tue 13 Oct | Hotfix only (fix on `next`, Sasha fast-forwards again). Deploy freeze from 20:00 until the 21:30 R&T lock has finished |

### C.12 What is cut if time runs short (in this order)

1. Bundle 6b, photo outlier fixes (the audit table is still delivered).
2. K04 UI polish (chips, always-visible button); server rules and the report stay.
3. Icon select in N04-LITE.
4. The `generate-bundle` warning (if the lane finds it needs more than a test).
5. Merge cadence to 30 minutes if the CI queue passes 10 minutes. If Khushi's Friday slack drops below 60 minutes: cut 1 to 4 first, then ask Sasha to take over the staging checks of the deadline items.
6. K04-EARLY replaced by its fallback (B.1: two built-in Welcome Visitors only, no schema). A recorded downgrade of must-have 1.

**Never cut:** G50, I02 + W5-A, N09, F02 (deadline Tue 13 Oct 20:00), N01 with its warnings on all four paths, N02, and each must-have in at least its degraded form with the owner's acceptance. No waivers.

### C.13 Owner questions (only the real open ones)

> **Owner answers, 9 Oct about 10:30 IST (these override the table below):**
> - **Q1, Q2, Q4:** defaults accepted (Company alone stays on line 3; Role + Company not offered; differing copies kept separate).
> - **Q3:** **F10 Green Smiley and F07 MR 1 are built TODAY**, not Monday. F10 joins lane L6 after N04; F07 MR 1 joins lane L1 after F02. Merge order: … N04 (R1b) → N01 → F10 → J06 → F07 → K04 → N02 → L01. Specs: B/A tables above and the phase plans; same gate, same three-part check. F08 stays after the meeting.
> - **Q5:** **R2 is released Friday evening if every item is PASS; otherwise Saturday, no later than 14:00.**
> - **Q6:** yes. UX and REBUILD work stays off `next` until after Wed 14 Oct.
> - **Q7:** pending (logins and production SELECTs).


| # | Question | Default (work starts on it) |
|---|---|---|
| Q1 | **Company only under a photo.** Line 2 empty and Company on line 3 (as sponsor slides look today), or Company moves up to line 2? | As today: line 3 (no renderer change; B.2) |
| Q2 | **Hold UX and REBUILD merges to `next` until after Wed 14 Oct**, so a Tuesday hotfix by fast-forward cannot carry unfinished work? They continue on branches | Yes |
| Q3 | **Which Monday data sweeps does the 14 Oct deck need?** My reading: F10 Green Smiley (a slide shows it) and F07 MR 1 (Clubs and Recognition slides show nothing if the sponsor import never scored) need to be in the deck; F08 PALMS upload only if you upload PALMS Excel before Wednesday | F10 and F07 MR 1 as a Monday bundle with its own cut before Tue 20:00; F08 and the rest after the meeting |
| Q4 | Offer **Role together with Company** as a setting? You said Role normally does not appear with Category or Company | No: five options only (B.2) |
| Q5 | **R2 timing:** Saturday evening after sign-off, or Monday morning? | Saturday evening if Khushi's and the users' sign-off are in by 17:00 |
| Q6 | **Welcome Visitors (and any other) copy that differs from its original:** the report lists it; do you want it kept separate for now or converted later with the original's content replacing it? | Keep separate; nothing is overwritten |
| Q7 | **Pre-flight SELECTs and logins:** you run F02 SELECTs 1 and 2, the Deepak check, and the "does Kronos have a default saved deck" SELECT before 10:30, and create the CA, SR, VP and member test logins for Khushi, before 10:00 | You do these (actions, not decisions) |

Answered and removed: D1, D1b, D1c (replaced by the 3-line rule), D4, D4a (now Q6), D6, D8, D9 (the lane tool is the owner's choice), D10, D12, D5 (K03 rides along as a Monday merge), D7 (replaced by C.2 cuts). D2 stays as default "per category" without asking again.

### C.14 Paste-ready lane prompts (tool-agnostic)

Khushi creates the worktree (C.10), starts the agent in it, pastes the common header with the placeholders filled, then pastes the lane block. Nothing else is needed. `{LANE}` is L1 to L6, `{NAME}` the lane name, `{WORKTREE}` the worktree path, `{BRANCH}` its branch.

```text
You are lane {LANE} {NAME} in the Kronos BNI PPT build of Fri 9 Oct 2026. Work only inside {WORKTREE} (branch {BRANCH}, started from gitlab/next 1e8dc972 or later).
Plan: docs/plans/2026-10-09-ppt-task-triage.md (sections B and C) and docs/plans/2026-10-09-ppt-friday-waves.md. Project rules: CLAUDE.md.
House rules: never truncate PPT text (shrink the font); title case; Weekly and R&T follow seating order; exact-match member names; pin dependencies and add none.

STEP 1 (first 15 minutes, before any code change): write REPORT.md in the worktree root and show it to Khushi: what you found in the code for your tasks (cite path:line), what you will change, which files, how you will prove it. If the code contradicts the plan, follow the code and say so there.
STEP 2: build, tests first. For each task write the failing test, run it, confirm it fails for the stated reason, then make the smallest change that passes.
LIMITS: edit only files in your OWNS list below (new test files are free). If you need another file, write "NEEDS-HANDOVER: <file> <why>" in REPORT.md and tell Khushi; do not edit it. Do not merge, approve, or push to next or main. Do not touch staging, production, GitLab settings, servers or the real BNI site. No real member names or photos in the repo. No new dependency. Never use --no-verify.
GATE before you mark an MR ready (run all that apply and paste the last 40 lines of output in the MR): lint (eslint), npx tsc --noEmit, npm run test:unit, npm run test:node, pytest in ppt-service when ppt-service files changed, npm run build when routes or the server/client boundary changed, npx prisma validate plus prisma migrate deploy on a throwaway Postgres (docker run --rm) when the schema changed, and npm run test:db against a throwaway Postgres when the bundle touches the database or routes.
COMMIT: one commit per task, conventional message, body with the failing-test quote. Push your branch {BRANCH} and open an MR to next (never main) with: Why / What / Check-before-building result / Evidence / What Khushi should check on staging / Risks.
REBASE: only when Khushi says so. git fetch gitlab && git rebase gitlab/next, then npx prisma generate, then the changed tests, then push with --force-with-lease. Resolve conflicts only in files you own; otherwise stop and report.
CONTINUING: if REPORT.md and commits already exist, run git status and continue from them.
FINAL REPORT headings: Lane / Tasks done / Files changed / Tests added / Gate result / Differences from the plan / Needs handover / Risks / What to check on staging.
```

Lane blocks follow. They use the worktree names of C.10.

**L1 DATA SAFETY** (worktrees `l1-1` G50; `l1-2` I02 + W5-A; `l1-3` F02-MIN)
- OWNS: `src/app/api/internal/bni-fetch/**`, `src/lib/import/**`, `src/lib/bni-automation/**`, `src/lib/ppt/seating-members.ts` and its tests, `worker/**`, `{A}members/route.ts` (POST only), `prisma/schema.prisma` hunks for `Member` and `BniFetchSchedule`, migrations `20261009130000_member_waiting_for_bni` and `20261009150000_meeting_day_scheduling_for_all`.
- Run 1, G50: the shared pure function and a test per path (C.5). Run 2, I02 + W5-A: `Member.waitingForBni Boolean @default(false)` (additive, `-- DOWN` comment), both deactivation loops skip a flagged member, flag clears when BNI lists the person, POST sets it; W5-A as in bundle 1 acceptance; test hand-added member in a 3-seat roster. Run 3, F02-MIN: gap specs, Task F02-MIN, plus the computed-next-run test (C.5). Never enable a schedule. The migration clears `nextScheduledAt` for all rows; say so in REPORT.md.

**L2 PIPELINE AND DATE** (worktrees `l2-1` CI-PYTEST; `l2-2` N09; `l2-3` N02-MIN, started only after Khushi says bundle 5 is merged)
- OWNS: `.gitlab-ci.yml`, `scripts/ci/**`, `scripts/tests/**`, `ppt-service/ci-deselect.txt`; N09 and N02: `src/components/ppt/GenerateDeckPanel.tsx`, `PptDownloadHeaderButton.tsx`, `src/hooks/usePptGenerationJob.ts`, `{D}showrunner/page.tsx`, `src/lib/showrunner/meeting-data.ts`, new `src/components/ppt/default-meeting-date.ts` and their tests.
- CI-PYTEST: C.9 (job in stage validate with `needs: []`, deselect file with `# max-entries: N`, growth check script, `deploy-next` needs it). The CI image is `python:3.12-slim`, which may lack tools your host has; list in REPORT.md which tests need ffmpeg or LibreOffice by reading them. Khushi produces the baseline run. N09: gap specs Task N09, nothing else. N02: gap specs Task N02-MIN; the header dialog stays open and renders `DeckWarnings` if it exists after bundle 5.

**L3 COPIES** (worktree `l3-1`; starts building at once, rebases after bundles 4b and 5)
- OWNS: see C.4 L3 row; plus `NON_COPYABLE_SLIDE_KEYS`. Read B.1 (rules replaced by C.5 K04), gap specs 5.3 to 5.6.
- Build: schema columns `copyOfSlideId`, `archiveBatchId`, `archivedAt` and migration `20261009170000_slide_copy_of`; `copy-follows-original.mjs`; route sends `slide_copies` for every copy (including built-in ids); `build_slides_config` resolves copies before the loop (not through `custom_slide_defs`); copy allowed in deck order when its original is; Use-again route, 409 rules, role-link picker refuses copies, health skips copies; the script with `--report`, `--dry-run`, `--apply`, `--rollback`; no `--force`. Tests: C.5 K04 items 1 to 5, Welcome Visitors N = 0, 6, 7, 13, the built-in id case.

**L4 FIELDS AND PHOTOS** (worktrees `l4-1` fields; `l4-2` photo audit and outliers, after bundle 5)
- OWNS: C.4 L4 row. Read B.2 and C.7 fully. One MR: Node payload and Python renderer together, golden tests first.
- Run 1 order: (1) golden capture of legacy output at the starting commit (B.2, tests G1 and G2); (2) Node `member-fields.mjs`, `buildSlideData` change; (3) Python dispatch on `memberFields`; linked path; truncation fix at `linked_layout.py:154`; (4) permission route and mutation; (5) control component and three mounts. Run 2: audit then route outliers.

**L5 SKIP SAFELY** (worktree `l5-1`)
- OWNS: bundle 5 files (C.3). Read C.6 and gap specs Task N01-MIN. Khushi rebases !374 first; you build N01-MIN and N01-W on top. One MR, all four paths, widened contract, tolerant parser.

**L6 CHAMPIONS AND STATS** (worktrees `l6-1` L08; `l6-2` N04-LITE)
- OWNS: bundle 4 files. Read B.3 and B.5. L08: `distributeEvenly` in `buildChampionPagePlan`, parity test, 9-way-tie seed script under `scripts/ppt/`. N04-LITE: dirty-close dialog (not `confirm()`), "Saved <time>", `?edit=<slideKey>`, `useConfirmDiscard`; the six-line `?edit=` read in `page.tsx` is yours until bundle 4b merges.

### C.15 Conflicts and unverified items (report, not silently resolved)

1. **Waves sheet says only `{AR}` is shared between lanes.** The code shows more: `full_generation.py` (L5 and L3), `slide_templates.py` (L5 and L4 6b), the panel, header and hook (L2 and L5), `slide-manager/page.tsx` (L6 and L3), `prisma/schema.prisma` (L1, L3, L4). C.4 settles them by merge order. The sheet should say so.
2. **Waves sheet item 8 asks for a way to force a slide to fail on staging.** A code hook is rejected by the gap specs (no test hooks in production code). C.6 uses a data fixture (deleted layout document, `slide_templates.py:236-237`).
3. **Waves sheet item 11** says copies are checked by a "read-only report" and "never overwritten automatically": matches C.5. It also says "Assignments shows one slide per role"; the code changes needed are in `role-slide-links-route.ts` and `role-slide-mapping-service.ts`.
4. **Khushi's time:** the waves sheet earlier said about 4 to 5 hours and now gives no figure. C.8 budgets 8.2 hours on Friday (10:00 to 21:00 is 11 hours) because she also merges 12 MRs (120 min), reads 6 to 8 lane reports (65 min), checks after every merge (215 min) and walks the frozen deck (90 min). Slack is 26 percent on Friday, 42 percent with Saturday.
5. **Sheet timing versus pipeline time:** the sheet allows three merges (G50, CI-PYTEST, N09) between 10:30 and 12:00 with a deploy of about 20 minutes each. Measured wall time is about 12.3 minutes per `next` pipeline plus checks, so three serial cycles take 60 to 90 minutes if the lanes are ready by 11:00. A late lane pushes everything back; the 12:00 and 13:00 targets have little slack. The sheet's "verified about 20 to 30 minutes after merge" overlaps the next merge; C.8 states the overlap.
6. **Hero check:** v2 said the hero has 0.21 in spare "today". Astra is right: it is 0.854 in today (last detail ends at 2.754 + 0.542 = 3.296 in a 4.15 in slot), and 0.212 only after a third row. The three-line rule never adds a row, so this no longer matters (B.2).
7. **Unverified in v3:** GitLab merge method and "pipelines must succeed"; existence of the test logins; whether Kronos member cards use the linked-layout path at all; whether a Showrunner can open the Assignments and Slide Rules pages; the registry check command; that the effective render input can be computed outside the request; measured times for lint, build-verify and pytest; whether `prisma migrate deploy` tolerates out-of-order migration names; PowerPoint rendering automation; the `test:db` fixture variable names; the `generate-bundle` route's pre-render handling.

---

## D. Monday onwards, on staging only (not released until all is complete)

**Rule.** UX and REBUILD are built from Mon 12 Oct and merge to `next` (staging) only **after R2 is released and verified** (Mon 12 Oct, from about 11:30; C.7). Saturday's S2 windows take fixes only. They are released to production **once, at the end**: one next-to-main MR when the LT21 rehearsal (X1) has passed. Wednesday's deck is the R2 deck. Tuesday's only production change is R2.1.

### D.1 UX first (in this order)

The order keeps the Showrunner chain strict (T3, T4, T5, T6 all edit the same route and panel) and does the safe data steps first.

| Order | ID | Why here | Replaces or builds on a Saturday variant |
|---|---|---|---|
| 1 | T8 errors never silent | Small; K04-EARLY's UI and every later screen use the Saved or Failed status | Replaces K04-EARLY's two plain messages |
| 2 | T2 saved decks: staging check, backup, `retire-saved-decks` | Must come before T3. Run `--apply` on staging, then production | Saturday SELECT told us if it is urgent |
| 3 | T3 live order; saved decks removed (also settles K01) | Needs T2 applied everywhere first | - |
| 4 | T4 server-side deck result, ZIP name, longer retention | Foundation for T5 | - |
| 5 | T5 Showrunner: one Generate, one persistent Download | Deletes the panels that hold N09, N02-MIN and N01-W | Absorbs N09, N02-MIN, N01-W (their hooks are reused; the panel code is thrown away) |
| 6 | T6 warnings that stay (omitted-slides list, skipped media, unseated members) | Builds on N01-W's contract | Replaces N01-W's single line |
| 7 | T7 readiness checks with fix links | After T5 and K03 (merge !373 now) | - |
| 8 | K03 "no role linked" (built) | A one-minute merge | - |
| 9 | T13 Showrunner permissions, then K07 and K08 | Owner confirms the reading before the final release | - |
| 10 | T14 central Global and India stats, with chapter override | Builds on `StatListField` and the discard hook | Replaces N04-LITE's icon select; keeps the guard |
| 11 | K05/K06 one editor for non-copy slides, then L10 sort control | After J04 | Reuses the discard hook |
| 12 | K04 rest: Delete-all, Undo, the Leadership Team group (dry-run report first). The President, Gold Sponsor, Title Sponsor and Welcome Visitors groups are already converted by K04-EARLY (D4) | After T8 | Finishes K04-EARLY |
| 13 | K10 Welcome photo; K11 sections (owner names the reference deck) | - | - |
| 14 | W5-B publish and Undo; I03 Power team marker; W5-D order list | After W5-A | - |
| 15 | T10 subtitle control, T12 approval gate, M10 public R&T page (B11 first) | T10 is replaced by J06 (see D.2); T12 only if H01 is on `next`; M10 needs the owner's sample deck | T10 is dropped |

### D.2 REBUILD (in this order)

| Order | ID | Why here | Replaces or builds on a Saturday variant |
|---|---|---|---|
| 1 | P3-00 full tools (and T1 dropped) | Baselines and `deck_diff` for every later step | Extends V-TOOL |
| 2 | Schema pack for the rebuild (live layout tables, theme drafts, public logo, and so on), all additive | One owner for `schema.prisma` | - |
| 3 | J01.A, then J01.B (migrate existing slides to live links), then J01.C, with J06.1 live **first** | J01.C writes `memberFields`, so J06.1 comes before it | J06-LITE becomes the seed of J06.1 |
| 4 | J04 layout library; J01-S explicit Save, Undo, history | After J01.A | - |
| 5 | J05 single or multi, chapter-wide, with T9's removals | After J01.C | Changes L08's cap source to `min(8, multiCap)` |
| 6 | J06 in full (layout-level `memberFields`, editor rail), then W2-PREVIEW | After J01.C and J01-S | Replaces J06-LITE's control; J01.D drops `fieldsUnderPhoto` and `displayMode` |
| 7 | L01.1 sizes from theme data (`memberGrid`) | After P3-00 | Replaces the constants; its test asserts equality with the table |
| 8 | J02/J03/J08 themes: drafts, "Use this theme", Themes screen | Chain J02.1, J02.2, J02.3 | - |
| 9 | J09 look rules in theme data; J13 public logo; M05 border thickness and colour | After J02.1 (J09 after U3 theme keys) | - |
| 10 | M01 Weekly and R&T layouts and timers | After the theme keys | - |
| 11 | J10 default slides and layouts for new chapters | Needs the owner's inventory approval | - |
| 12 | W5-C extras on Seating with calculated spacing | After M01, W5-A | - |
| 13 | J01.D and J02.4 retire the old paths (Apply, targets, per-role subtitle, Settings theme card) | Last, because they remove working paths | - |
| 14 | X1 LT21 rehearsal | The exit test; then the single release | - |

### D.3 Remaining P-FIX and DATA (any free slot)

These are the Saturday tier-2 and "after" items, in this order: F08 (PALMS upload), F11-A then F11-B, K02, N05 guard and its fixes, N06, N07-N08, W5-A, L14 rule, M02-M04, L13 (Success Story names only; four-place slide-count parity), L05 (when the owner names the slide), F07 MR 2 (when the production reads arrive), K01 and the conditional fixes whose checks failed on Saturday.

**Moved here from the Saturday set (owner, 9 Oct):** F07 MR 1 (sponsor import), F08 (PALMS upload), F10 (Green Smiley), F11-A, M09 (red card), the check-only items M06, M08, J11, L11, L12, L06, L09, K01 (SELECT), J07, L15, N05, N06, N07-N08, K02, L14 report. Two of them may be needed for the 14 Oct deck (owner question Q3): F10 (a slide shows Green Smiley) and F07 MR 1 (Clubs and Recognition slides); F08 only if the chapter uploads PALMS Excel before Wednesday. If yes, they ship as a Monday bundle through the same merge procedure (C.2) with a cut before the Tue 13 Oct 20:00 freeze.

### D.4 One release at the end

- The final release is one next-to-main MR of a `next` tip that passed the LT21 rehearsal and the full verification of D.1 and D.2.
- Data steps before it, in order: T2 `--apply` (staging, then production), T13 `add-showrunner-pages --apply`, T14 `mark-stats-overrides --apply`, J01.B `migrate-live-layouts --apply` per chapter (smallest first, Kronos last), J01.C apply, J04.1 rename, J13.2 seed, K04 conversion of the Leadership Team group, K11 apply, then a later release for T3.C2 (the `PptSequence` table drop).
- A change after Wednesday that is a hotfix for Wednesday's deck still goes through `release/*` and R2.1 rules; everything else waits for the single release.

---

## E. Sources checked for the code facts in section B

`gitlab/next` `8f6669b7` (v1) and `1e8dc972` (v2; the only difference between the two is the vitest and `package.json` change of !376, checked with `git diff --stat`): `src/lib/ppt/champion-pages.mjs`; `src/lib/ppt/generators/rules-based.ts` (champions block); `src/lib/ppt/generators/designation-core.mjs`; `src/lib/ppt/generators/distribute-evenly.mjs`; `src/lib/ppt/types.ts` (`buildSlideData`, `resolveSubtitle`); `prisma/schema.prisma` (`RoleDefinition`, `RoleSlideMapping`, `SlideDisplayMode`); `ppt-service/standard_people.py`; `ppt-service/linked_layout.py` (`_reference_member_details`); `ppt-service/reference_member_cards.py` (`LT20_FIXED_PHOTO_SIZES`); `ppt-service/templates_person.py`; `ppt-service/templates_champions.py`; `ppt-service/templates_misc.py` (Welcome Visitors pagination); `ppt-service/templates_content.py` (`build_stats_slide`); `ppt-service/full_generation.py` (`recurring_group`); `ppt-service/slide_templates.py` (`_RECT_STANDARD_PERSON_TEMPLATES`); `ppt-service/meeting_config.py` (stats slides); `src/app/api/internal/bni-fetch/submit/route.ts` (both roster loops); `src/app/(dashboard)/[chapterSlug]/slide-manager/SlideContentPanel.tsx`, `page.tsx`, `fields/StatListField.tsx`; `src/app/(dashboard)/[chapterSlug]/showrunner/page.tsx`; `.gitlab-ci.yml` (`build`, `build-next`, `deploy`, `deploy-next`). Not verified here: the adversarial reviews' own text (their fixes are taken from the owner's instruction), the exact line numbers in the plans (they were not re-checked), and any staging or production data.

**Added in v2 (read at `1e8dc972`):** the full text of `ppt-service/standard_people.py` and `ppt-service/reference_member_cards.py` (card geometry: `_lt20_card_geometry`, `LT20_FIXED_PHOTO_SIZES`, `LT20_HERO_DETAILS`, `LT20_GRID_TOP` and `LT20_GRID_BOTTOM`, `LT20_FOOTER_CLEAR_BOTTOM`, `LT20_CAPTION_GAP`); the builder call sites in `ppt-service/templates_person.py`, `templates_sponsor_card.py`, `templates_champions.py`, `linked_layout.py`; `ppt-service/templates_weekly.py` (`_fit_member_size`, 8 pt floor); the `workflow`, `unit-tests`, `lint-and-typecheck`, `build`, `deploy`, `deploy-next` rules and `needs` in `.gitlab-ci.yml`; the file names of the role-slide link and slide-definition routes (`git ls-tree`). The geometry numbers in B.2 were computed from those constants (caption block 0.887 in, one more row 0.26 in, hero third row ends at 3.938 in in a 4.15 in slot).

**Not verified in v2:** GitLab project settings (merge method, pipelines must succeed, `release/*` protection: decision D11); that `artifacts/day1/tools/gate-local.sh` exists (the folder does not exist in this checkout); whether the Kronos deck uses the linked-layout path for LT20 member cards; the exact slide keys of the Welcome Visitors clones and the data in the President copies (the owner verified the repeat rule on staging); CI and gate timings other than the owner's 10.5 minutes and the execution plan's section 3 figures (marked (E)); the dry-run of the conversion script (it does not exist yet).

**Added in v3 (read at `1e8dc972`):** `ppt-service/standard_people.py` (lines 54-200), `reference_member_cards.py` (lines 181-353), `linked_layout.py` (lines 130-200, 290-420, 423-522), `templates_person.py` (single, side by side, multi rect branches), `templates_misc.py:180-260`, `templates_weekly.py:402-448`, `full_generation.py:62-130`, `meeting_config.py` (President, Title Sponsor, Gold Sponsor, Welcome Visitors entries); `src/lib/ppt/types.ts` (`buildSlideData`, `resolveSubtitle`), `src/lib/ppt/seating-members.ts:60-140`, `src/lib/ppt/jobs/types.ts:20-60,185-250`, `src/hooks/usePptGenerationJob.ts`, `usePptAutoGenerate.ts`, `PptDownloadHeaderButton.tsx`; `ppt-service/ppt_jobs/models.py:189-230`; `{AR}` lines 500-640 and 740-804; `role-definitions/[roleId]/route.ts`, `src/lib/roles/role-definition-mutations.ts:1-60`, `src/lib/authorization/chapter-action.ts:1-140`; `.gitlab-ci.yml` (workflow, `unit-tests`, `build-next`, `deploy-next`); `scripts/deploy-zero-downtime.sh:365-500`; `scripts/release-bootstrap.sh:10-22`; `vitest.config.ts:20-70`; `FetchStatusCard.tsx:335-365`; gap specs Tasks F02-MIN, N02-MIN, N01-MIN, N09.

**Not verified in v3:** see C.15 item 7. Also: GitLab project settings; the existence of the test logins and `artifacts/day1/tools`; real deck output of the current under-photo lines; whether Kronos uses linked layouts; measured times other than unit-tests 647 s, build-next 581 s, semgrep 213 s, deploy 92 s.

