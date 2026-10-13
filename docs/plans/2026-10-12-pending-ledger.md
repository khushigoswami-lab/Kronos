# Pending ledger: is the final plan complete, and what is still open (Mon 12 Oct 2026, 21:10 IST)

For the owner. Plain English. All times IST. Read-only review: no git writes (one `git fetch gitlab`), no MR comments, no pipeline actions, production touched only by `GET /api/health`.

Marks used in this file:
- **VERIFIED** = I checked it myself today against GitLab (API, git), the health endpoint, or a file on disk (including the 12 Oct 17:58 production deck, read with python-pptx).
- **CLAIMED** = only a plan, receipt or chat says so. I could not check it.

What I checked (so you can trust or doubt it):
- `main` = `next` = `ec3e9d07`. Production health: `{"status":"ok","db":"connected","version":"ec3e9d07"}` at 21:08. VERIFIED.
- Open MRs and branches by GitLab API. Ancestor checks with `git merge-base --is-ancestor`. `next` protection: push No one, merge Developers + Maintainers. VERIFIED.
- The owner's messages in the Codex chat: streamed from the log, user messages only (25 distinct). They match `hotfix-extract.md`. VERIFIED.
- The production deck `...\post-hotfix-acceptance-ec3e9d07\main.pptx` (273 slides, generated 17:58). Text, shape sizes and colours read. This is a file read, not a PowerPoint view. VERIFIED for text and sizes only.
- I did not open `C:\Users\Administrator\.secrets` or any file in `prod-checks` (names only listed). I did not touch production beyond the health GET.

---

## 1. Q1: Does the final plan include ALL required changes?

**Short answer: NO.** The plan covers the one real code fix and almost every data step. It leaves out one group of owner requests on purpose (the five UX items, D9) and misses 8 smaller things (G1 to G8 in 1.4).

### 1.1 (a) What the owner asked in the Codex chat today

| # | Owner request (time) | In final plan? | Where | Note |
|---|---|---|---|---|
| a1 | Make GitLab reachable from the internet; cloud-session setup (09:37 to 09:52) | n/a (done) | not a hotfix | VERIFIED: public API host answers 200 from here. Read-only token expires 11 Nov 2026 (CLAIMED, from the chat). |
| a2 | Release R2 to main and deploy to bni (10:52, 12:56) | YES (done) | s1, s2, s15 | VERIFIED: pushed 13:24, pipeline 2288 deploy success. |
| a3 | Hotfix on main for R2 checks 1 and 2: Jinal, Champions (15:37) | YES (done) | s2, s4b, M2, M3 | VERIFIED in the deck file: Jinal on slide 25; Champions slide 51 has 5 photos as 3+2, slide 52 has 4 as 2+2, all 1.47 x 1.63 in; single winners 3.25 x 3.98 in. Visual check was LibreOffice only. |
| a4 | Jinal lifetime = 4 (10:53) | YES | s2, s7 A2, s5 L-fix | The write was done by Codex at 17:45 (CLAIMED, deck agrees). A2 checks the other blanks. |
| a5 | Champions: max 8, same photo size, 4 = 2+2, 7 = 4+3, 8 = 4+4, no 9-slot (10:46 to 11:18) | YES (done) | s2, M3 | VERIFIED in the deck for 5 (3+2) and 4 (2+2). The 7 (4+3) and 8 (4+4) cases are CLAIMED (Codex 1 to 20 member sweep). |
| a6 | Flaw 6: sort the staging repeats (10:50); "need the others in bni" (10:36); "work on 6" (10:52) | PARTLY | s13 D8, s14.5, A5, M6 | Staging is done (VERIFIED, 9 pairs). Production conversion is pushed to after Wed. See Gap G3 on the owner question. |
| a7 | Mani Gupta, Sanjeev Shroff, Manish Desai out; Deepak in: "intentional" (11:03) | YES | A4, task 2, M4 | VERIFIED: none of the three names is on any slide of the 17:58 deck. |
| a8 | Keep the owner's catalog edits (11:04, 11:22, 12:12, 15:31) | YES (implicit) | no step touches the catalog | Only owner data tasks 5 and 6 edit it. One explicit "do not touch" line would be cleaner. |
| a9 | Assignments blocker "Every assignment member must belong..." (11:05, 18:22) | YES | s4a, s5 steps 5 to 9, s9 | Hard gate Tue 12:00. VERIFIED: !404 head `541e14aa` merges clean into `ec3e9d07`, 4 files, CI 2286 green. |
| a10 | Slide Manager result panel "showing very badly"; 3 slides left out (15:36) | YES | M8, M10, task 5 | Panel fix is on main (!406). Nobody has looked at it on production (UNVERIFIED). |
| a11 | Test on production by download, not by browser tool (15:38) | YES | s3, s11 | |
| a12 | "Rendering takes too much time" (17:58) | PARTLY | M1 (6 min cap), s14.7 | Zip is 162,815,051 bytes on disk (VERIFIED). 213 s is from a receipt (CLAIMED). No fix before Wed. Needs an owner nod. |
| a13 | New 1: Clubs A to Z, names only (18:14) | NO (deferred) | s10 item 1, D9 | Deliberate. Needs your yes on D9. |
| a14 | New 2: Champions order TYFCB, Referrals, 1-2-1s, Visitors; Visitors title "For adding value to the chapter" | NO (deferred) | s10 item 2, D9, D10 | Deliberate. |
| a15 | New 3: Weekly and R&T frame thinner; move artwork (18:14, 18:23) | NO (deferred) | s10 item 3 | Deliberate. |
| a16 | New 4: Length-of-membership report; show years next to the countdown | NO (deferred) | s10 item 4 | Deliberate. Rebuild with a migration. |
| a17 | New 5: Visitor slide with 4 columns | NO (deferred) | s10 item 5 | Deliberate. |
| a18 | Your answers to Codex's plan questions (tenure: completed years only, hide under 1 year; weekly + manual refresh; visitors up to 4 per page, extend the editable list; A to Z "exactly as displayed") | NOT RECORDED | none | Only in `inputs\hotfix-extract.md`. See Gap G7. |

### 1.2 (b) The six production flaws

| # | Flaw | In final plan? | Where | Note |
|---|---|---|---|---|
| 1 | Jinal missing from Silver | YES | M2, A2, L-fix | Fixed in the deck (VERIFIED). Root cause is a source gap; 45 active members have a blank lifetime (adversarial review, CLAIMED). |
| 2 | Champions uneven | YES | M3 | Fixed (VERIFIED in the deck). |
| 3 | Three members vs Seating | YES | A4, task 2, M4 | The premise changed: the three are now INACTIVE on purpose. Deepak is in the deck, appended at the end (slides 144 and 250), not at a seat (VERIFIED). |
| 4 | Renewals overlap | YES | M7 | CLAIMED fixed by R2 (physical pass recorded at 15:11, not re-seen). Slide 256 exists. Check in rehearsal. |
| 5 | Speaker Rotation missing | YES | M7 | VERIFIED: slide 157 has 4 dates (21 Oct, 28 Oct, 4 Nov, 11 Nov). "Right dates" is your call. |
| 6 | Visitors / President typed twice | PARTLY | D8, A5, M6 | Production copies are NOT converted. Today they are identical anyway (VERIFIED, see section 3). |
| (6b) | Morning plan also listed Ahmedabad photo-box SAVE + CUSTOM APPLY and the Video Slide choice | NO | not in the plan | VERIFIED: Ahmedabad photo is 3.6 x 4.0 in on slide 44; the target was 3.25 x 3.979. Not applied. No overlap with the stat cards (geometry). Video Slide row is off in production (VERIFIED, not in the enabled catalog). |

### 1.3 (c) The five PPT must-haves

| # | Must-have | In final plan? | Where | Note |
|---|---|---|---|---|
| 1 | Exact slide copies | PARTLY | D8, A5, M6 | New copies follow the original (code on production). The existing 9 pairs are not converted. The copies are identical today: President x10, Welcome Visitors x2, Gold Sponsor x2, Silver Sponsors x2, Title Sponsor x2, VP Report x2 (VERIFIED, deck text). |
| 2 | Under-photo text: name + role OR category/company, max 3 lines, photo size kept | PARTLY | M9 (skim only) | No check row names it. W2 passed only on automated evidence plus your acceptance. The Monday 10:00 live W2 follow-up has no record (no file found). Gap G2. |
| 3 | Even champions split | YES | M3 | VERIFIED (slides 49 to 53). |
| 4 | Consistent photo sizes | YES for Champions; PARTLY for other multi-member slides | M3 | Other slides were proven by the R2 machine checks, not by a rehearsal row. |
| 5 | Last-minute editable stats | NO | none | No check row and no data task. The Global and India slides (41, 42) and Ahmedabad (44) carry hand-entered numbers. Gap G4. |

### 1.4 The gaps (what the final plan misses)

| Gap | What is missing | Why it matters | Fix |
|---|---|---|---|
| G1 | Deepak Dholakia shows "No Photo / Tbd / Tbd" on Weekly slide 144 and R&T slide 250. Dr. Ronak Patel shows "Tbd / Tbd" on slides 137 and 243. VERIFIED in the 17:58 deck. | Four slides will show "Tbd" in front of the chapter on Wed. | Owner data task: fill company, category and photo for both (member profile). Add a rehearsal check: search the deck for `Tbd` and `No Photo`. Only the two Power Slot placeholders (101, 145) should remain. |
| G2 | No rehearsal row for must-have 2 (under-photo text). | Must-have 2 has no human check on production. | Add M11: open 3 slides (a Champions page, a role slide with several people, a Weekly card). Name first. Then role OR category/company. Max 3 lines. Photo size unchanged. Nothing cut off. |
| G3 | Flaw 6 and must-have 1: you asked for production to "have the others" and to "work on 6". The plan defers it (D8). | You may not know the plan deferred your request. | Ask D8 as a plain question: "Convert on production before Wed (risky, reverted once) or type copies by hand (default)?" Keep default. |
| G4 | Must-have 5 (stats) has no row and no data task. | If the 12-month Global or India numbers must change Tue, nothing says how or checks it. | Add owner task and rehearsal row M12: edit one stat in Slide Manager, see "Saved", regenerate, see the new value on slide 41, 42 or 44. |
| G5 | The 21:30 Tue R&T lock is never checked. The plan says "data lock" but only reads `r2-schedule.sql` on Wed 08:00. That shows times, not that the lock job finished. F01 still "needs verification evidence". | If the lock fetch fails, the R&T numbers on Wed may be wrong and nobody knows until the meeting. | Add Tue 21:45 to 22:00: run `r2-jobs-history.sql` (file already exists). Look for a COMPLETED fetch after 21:30 with success rows. If none: trigger one fetch from the app's own screen, re-check by 23:00. No deploy. |
| G6 | T3 and A6 call the sponsor failure cause "UNKNOWN". The real texts already exist. VERIFIED in the 13:34 post-R2 job capture for real Kronos: sponsor report `No recognized sponsor groups in the report`; visitor report `Could not select BNI Connect chapter "Kronos" (current: "10"...)`. PALMS (90 rows) and Slips (87 rows) worked. | A6 will probably say `KRONOS_FETCH_FAILING`. That is expected and not new. It also explains why October lifetime values do not refresh (so A2 and L-fix matter). | Put these two texts at the top of T3. Do not treat "FAILING" as a surprise. |
| G7 | Section 14 (after-Wed backlog) does not list Track A, Track B, the UX/REBUILD list, the consolidated task list, or your plan-mode answers (a18). | They can be lost. The plan files are not even in git (all 2026-10 plans are untracked in this checkout, VERIFIED). | Add one line pointing to this ledger, `2026-10-07-consolidated-task-list.md`, triage D.1 to D.3, and `hotfix-extract.md` section H5. After Wed, commit the plans to a docs branch. |
| G8 | Process: the fresh Codex chat has not started. VERIFIED at 21:06: `ppt-tuesday-20261013` holds only the four 19:13 input files and the brief. No STATE.md, no `briefs\`, no `sql\`. | The plan wanted "preflight done" at 19:45 and `T2: READY` at 22:00. | Start the chat now. Accept `T2: READY` by Tue 07:00. The plan already lets you run audits Tue 08:30 at the latest. |

Smaller notes (not gaps):
- The plan fears a role slide that prints the departed holder (S4, M5). In the 17:58 deck none of the three names appears anywhere (VERIFIED, text in frames and tables). So M5 is mostly a "no blank layout" check.
- CI runner disk was 86% on 10 Oct 10:00 (CLAIMED). Codex should read `df` in the !404 job output. If a build fails for disk, tell the owner. Do not clean the runner without the owner.

---

## 2. Q2: Everything still pending (R1, R2, and all plans from Thu 8 Oct to Tue 13 Oct)

Status words: live in prod / on staging only / MR open / not started / owner data step / decided-deferred / done.
"Before Wed?" = must be finished before the Wednesday 14 Oct meeting.

### 2.1 Tuesday release train and Wednesday deck

| ID | What | Source plan | Status | Evidence | Before Wed? | Next step owner |
|---|---|---|---|---|---|---|
| P01 | !404 Assignments fix (rebase on `ec3e9d07`, tests S1 to S3, staging proof, GO/NO-GO Tue 12:00, release) | final plan s5, s9 | MR open (Draft) | VERIFIED: head `541e14aa`, pipeline 2286 success, clean merge (tree `d601807c`), not in main or next | YES. It is the one real blocker. | Codex (build), owner (GO, push) |
| P02 | Start the fresh Codex chat with `CODEX-BRIEF.md` | final plan s5 step 2 | not started | VERIFIED: no STATE.md at 21:06 | YES. Everything else waits on it. | Owner |
| P03 | Write and review six audit SQL files (A1 to A6) | final plan s7 | not started | VERIFIED: no `sql\` folder | YES | Codex |
| P04 | Run the six audits, save to `prod-out\` | final plan s7 | owner data step | none yet | YES | Owner |
| P05 | Departed role holder: remove row, add successor (D3) | final plan D3 | owner data step | CLAIMED (holder row `0b5666fa...`); no name in the 17:58 deck | YES. Without it the Assignments page stays blocked if !404 is NO-GO. | Owner |
| P06 | Blank or junk lifetime values (45 active blanks): look up true counts, run guarded SQL, cap 5 | final plan A2, L-fix | owner data step | CLAIMED (adversarial review); G6 explains why the worker cannot refresh them | YES. Others at 4 or more are missing from Silver/Gold. | Owner (values), Codex (SQL) |
| P07 | Departed members inside club tiers (H-C code) | final plan H-C | decided-deferred (conditional) | VERIFIED: none of the three is on any club slide | no (only if A2 shows one) | Owner decides |
| P08 | Manual PALMS/PDF import keeps lifetime totals (H-B code) | final plan H-B | decided-deferred (conditional) | rule D6: no manual upload for 2026-10 | no (only if T3 proves the fetch is broken) | Owner decides |
| P09 | Seating: clear inactive seats if A4 shows any; seat Deepak at first free seat | final plan task 2 | owner data step | VERIFIED: Deepak is appended (not seated) in the deck | YES | Owner |
| P10 | Deepak and Dr. Ronak Patel: fill company, category, photo (G1) | not in plan | owner data step | VERIFIED: "Tbd" on slides 137, 144, 243, 250; "No Photo" 144, 250 | YES (4 slides) | Owner |
| P11 | Missing media: Gold Sponsor Video, Garba Announcement (upload or switch off) | final plan task 5 | owner data step | VERIFIED: both named in the 17:58 warnings | YES | Owner |
| P12 | President and Visitors copies must match (A5); hand-type edits into every copy | final plan D8, A5 | owner data step | VERIFIED identical today (section 3) | YES (check A5 again after your last edit) | Owner |
| P13 | Rehearsal 1 (before 20:00) and 2 (after 21:30) in native PowerPoint, offline copies, Wed 08:00 check | final plan s11 | not started | none | YES | Owner (+ Khushi) |
| P14 | Eyeball `/kronos/slide-manager` result panel and the Download link (M10) | final plan M10 | not started | UNVERIFIED by any human; class names found in chunks only (CLAIMED) | YES (in rehearsal 1) | Owner |
| P15 | Native PowerPoint view of the hotfix deck | final plan s2 | not started | the only visual check was LibreOffice | YES (in rehearsal 1) | Owner |
| P16 | Pre-release baseline, release steps, +15 min compare, rollback rule | final plan s6 | not started | VERIFIED: `rollback` job is still manual, never run | YES | Owner |
| P17 | Tue 21:30 R&T lock receipt (G5) | final plan (missing) | not started | F01 "needs evidence" since 7 Oct | YES | Owner |
| P18 | Stats: update Global/India/Ahmedabad numbers if needed, check Saved + regenerate (G4) | final plan (missing) | owner data step | slides 41, 42, 44 carry numbers | YES if any number must change | Owner |
| P19 | Rehearsal row for under-photo captions (G2) | final plan (missing) | not started | W2 only owner-accepted | YES (5 minutes) | Owner |
| P20 | Close !403 and !405 | final plan D4, T5 | MR open (Draft), stale | VERIFIED: `git patch-id` equal to `a7d52968` and `a0474270`, both on main | no (housekeeping) | Codex |
| P21 | Read failing fetch logs: `test-kronos` job and sponsor/visitor errors (T3) | final plan s5 step 11 | not started | VERIFIED failures in the 13:34 capture (G6) | YES (read-only) | Codex |
| P22 | One PENDING and one PROCESSING job with a "browser closed" login error (first post-deploy capture, 13:41). By the 13:53 follow-up the 08:04 UTC scheduled job for real Kronos shows COMPLETED and for `test-kronos` FAILED. | R2 pack PC-2 | not started | VERIFIED in `postdeploy-catalog-schedule-independent-review.md` and `after-r2-jobs-followup-135315.txt` | YES (A6 lists the jobs) | Owner reads A6; Codex |

### 2.2 R2 release conditions (Sat 10 Oct pack, "Claude GO")

| ID | What | Source | Status | Evidence | Before Wed? | Owner |
|---|---|---|---|---|---|---|
| P23 | +15 min member compare | R2 pack PC-3 | done | VERIFIED: `plus15-selected-gate.json` MEMBER_CHECKPOINT_PASS | closed | none |
| P24 | +2h member compare | R2 pack PC-3 | closed by replacement | VERIFIED: compare file says ABORT (15:24); never cleared. Final plan replaces it with the Tue 13:30 baseline and +15 min compare | no | none |
| P25 | PC-4 production deck check and Khushi's production verdict | R2 pack PC-4 | partly done | the 17:58 deck was checked by Codex (flaws 1, 2). No Khushi verdict found | no (optional, D12) | Khushi |
| P26 | PC-6 one download only | R2 pack PC-6 | done | VERIFIED: `native-download-receipt.json` nativeDownloadCount 1 | closed | none |
| P27 | N01 warning re-check | R2 pack Mon list | done | VERIFIED: 17:58 deck lists 2 named skipped slides | closed | none |
| P28 | W2 live staging follow-up (Mon 10:00) | Saturday STATE | lapsed | no record found in any Mon artifact | no (replaced by P19) | owner decides |
| P29 | Ahmedabad photo box SAVE + CUSTOM APPLY (20 min, owner-only) | night-freeze PRODUCTION-STEPS.md | owner data step, not done | VERIFIED: photo 3.6 x 4.0 in vs target 3.25 x 3.979; no overlap seen | no (look at slide 44 in rehearsal; apply only if wrong) | Owner |
| P30 | Video Slide on production | PRODUCTION-STEPS.md | done (moot) | VERIFIED: `slide_26_video` is not in the enabled catalog | closed | none |
| P31 | F02 meeting-day ramp in production | Phase 1 Task 1 | live in prod | VERIFIED: both schedule rows `useMeetingDayScheduling` true, default true, new next/last times. Lock evidence still missing (P17) | closed except P17 | none |
| P32 | K04: convert the existing copies on production (D1 = 9) | Sat plan PC-5, D10 | decided-deferred | staging applied and PASS (VERIFIED receipts); production not converted; prod has since gained one more President copy | no (D8) | Owner after Wed |
| P33 | Sunday 24h scheduled-job check; Tue/Wed tester windows (D13) | Sat plan 4.13 | lapsed (R2 shipped Mon) | replaced by Tue baseline, A6 and P17 | no | none |

### 2.3 Open merge requests and branches

| ID | What | Source | Status | Evidence | Before Wed? | Owner |
|---|---|---|---|---|---|---|
| P34 | !393 LT `allowedPages` normalize (slashless `showrunner` redirects to `/kronosshowrunner`) | Sat Track A | MR open (Draft) | VERIFIED: head `8bd9a4f6`, pipeline 2236 green, not in main. Not on production. | no, unless a Showrunner/LT login with a slashless page is used Tue/Wed. Quick check: sign in as that login. | Owner |
| P35 | !402 Khushi: four flaky tests | Sat Track A | MR open (Draft) | VERIFIED: head `ac69a19c`, pipeline 2283 green, 4 test files. The 20-run proof is not in the MR (no notes). CLAIMED. It touches the voucher test that failed !404's first CI run. | no | Khushi proves; Codex reviews |
| P36 | !390 Add Member dialog | Sat inputs | MR open | VERIFIED: head `89c7f4a3`, pipeline 2218 green, not reviewed, not merged | no | Owner decides (project rule says no manual member controls unprompted) |
| P37 | !373 role link (K03), !374 layout guard, !348, !318, !309 and 10 older MRs (!300 to !113) | Oct 5 to 6 work | MR open, stale | VERIFIED open. !374 was re-landed in R2 (`d9a4f329`). !373 head not in main. | no | Owner (housekeeping) |
| P38 | Branches `evidence/sat-2026-10-10` (Khushi evidence) and `docs/ppt-friday-waves` | Sat plan | not merged by design | VERIFIED not in main | no | none |

### 2.4 Saturday Track A and Track B

| ID | What | Source | Status | Evidence | Before Wed? | Owner |
|---|---|---|---|---|---|---|
| P39 | M09 red card at the start of Weekly | Sat Track A | not started, probably moot | VERIFIED: no `C8102E` shape on any of 273 slides; slide 56 is a plain title; slide 57 render shows none | no | Owner confirms in rehearsal |
| P40 | Stat icon picker (A-ICON) | Sat Track A | closed by decision | R2 pack: all five icons render (CLAIMED) | no | none |
| P41 | Ten check-only items: M06, M08, J11, L11, L12, L06, L09, K01, J07, L15 | Sat 5.3, Khushi proofs | after R2 | Khushi review 10 Oct: L12, L09 PASS; M06, M08, J11, L06, K01, J07, L15 FAIL on proof; L11 defect fixed in R2 (CLAIMED). J11: preset width 2.5881 vs 2.588 (data edit). L06: birthday crop fields missing in code (VERIFIED: no `crop` in `birthdays.mjs` on main). No birthday slide in the 12 Oct deck (VERIFIED). | no | Khushi (proofs), Codex (review) |
| P42 | A-GUARD tests, A-DOC (stale runbooks, `DEPLOYMENT.md` "Option 3: Git revert + auto-deploy" still on main, VERIFIED), A-HARNESS | Sat Track A | not started | VERIFIED: no `scripts/acceptance` on main | no | Codex after Wed |
| P43 | Track B: K04-UI (Delete-all, Undo), T13 Showrunner permissions, T14 central stats, M0 tools, M1 live-layout schema | Sat Track B | not started | VERIFIED: branch `build/after-wed` does not exist | no (planned Thu 15 Oct at the earliest, now later) | Codex after Wed |

### 2.5 UX and rebuild work planned for Monday onwards (triage D)

| ID | What | Source | Status | Evidence | Before Wed? | Owner |
|---|---|---|---|---|---|---|
| P44 | D.1 UX: T8, T2, T3, T4, T5, T6, T7, K03, T13/K07/K08, T14, K05/K06/L10, K04 rest, K10/K11, W5-B/I03/W5-D, T10/T12/M10 | triage D.1 | decided-deferred | UX stays off `next` until after Wed (owner, 9 Oct) | no | Owner says "build" |
| P45 | D.2 REBUILD: P3-00, J01 to J13, W2-PREVIEW, L01.1, M01, M05, J10, X1 (LT21 rehearsal) | triage D.2 | decided-deferred | same | no | Owner says "build" |
| P46 | D.3 fixes and data: F08, F11-A/B, K02, N05, N06, N07-N08, L14, M02-M04, L13, L05, F07 MR 2 | triage D.3 | decided-deferred | same | no | later |
| P47 | Codex's five items (clubs A to Z, champions order/title, thinner frame + artwork, tenure, 4-column visitor) | owner 18:14, final plan s10 | decided-deferred (D9) | Codex plan is plan-only | no | Owner confirms D9, D10 |
| P48 | Workflows W1 to W10 (UX council, Gate 1 approved 8 Oct) | consolidated list P01 | decided-deferred | build waits | no | Owner |
| P49 | Rest of the 7 Oct list: billing (D01 to D10), security B01 to B12 (B11 before M10; B12 Postgres port), accounts C01 to C05, onboarding E01 to E08, profiles H01 to H13, admin O01 to O02 | consolidated list | not started | no branch or MR found for them | no | Owner prioritises |

### 2.6 Platform, owner admin and housekeeping

| ID | What | Source | Status | Evidence | Before Wed? | Owner |
|---|---|---|---|---|---|---|
| P50 | Environment swap Phases 5 to 7 (verify, backups, monitoring, VM renames, soak) | swap plan | unknown | no evidence after 9 Oct; hourly offsite backup covers 4 of 8 media volumes (CLAIMED, `r2-release` STATE) | no (Task0 backup of all 8 volumes + DB was taken Mon, CLAIMED) | Owner |
| P51 | CI speed S2 and later; runner root access; second runner | CI plan | decided-deferred | owner override 10 Oct "no root access"; disk 86% (CLAIMED) | no | Owner |
| P52 | Rotate the credentials seen in a legacy test file (Fri); Zoho credentials in compose (B10) | Sat D8, B10 | owner data step | no evidence done | no | Owner |
| P53 | Delete the three staging Codex test accounts; permanent staging Test chapter | Sat steering | not started | login records were not removed (night-freeze SUMMARY) | no | Owner |
| P54 | GitLab is now public on the internet through a tunnel; read-only token expires 11 Nov 2026 | Codex chat 09:42 | done | VERIFIED API 200; expiry CLAIMED | no (put the renewal in a calendar) | Owner |
| P55 | Commit the plan files; stale main checkout is dirty | housekeeping | not started | VERIFIED: 2026-10 plans are untracked | no | Owner |
| P56 | Process rules: one purpose per release; per-SHA approval; plans name the freeze; Codex never pushes or writes production | final plan s3, s14.10 | decided | the 12 Oct 17:31 push and 17:45 SQL are ratified by default (D5) | applies Tue | Owner |
| P57 | Plan-only: "waiting for BNI" switch (I02) | I02 | closed | migration on main (VERIFIED). BNI now lists Deepak, so no switch is needed (CLAIMED, owner 11:03) | closed | none |

---

## 3. Done and verified (short)

- `main` = `next` = production = staging = `ec3e9d07`. Health ok at 21:08. VERIFIED.
- R2 on main 13:24 (pipeline 2288) and hotfix !406 at 17:31 (pipeline 2291). Both deploys success. `main` push = No one; `next` push = No one, merge Developers + Maintainers. VERIFIED.
- R1 and R2 code on main: G50 guard, I02 + W5-A, N09, F02, N01 warnings, N02, K04 schema, F10, F07 MR 1, CH-EQ. VERIFIED by merged-branch flags, ancestor checks and file checks on `gitlab/main`.
- Flaw 1: Jinal on Silver Club, slide 25 (6 photos, 3+3). Flaw 2: Champions 3+2 and 2+2 on slides 51 and 52, same photo size. Flaw 5: Speaker Rotation, slide 157. VERIFIED in the 17:58 deck (text and shape sizes, not a PowerPoint view).
- Flaw 3: none of Mani Gupta, Sanjeev Shroff, Manish Desai appears on any slide; Deepak is in. VERIFIED.
- Repeats are identical on production: President x10, Welcome Visitors x2, Gold x2, Silver x2, Title x2, VP Report x2. VERIFIED (text).
- Staging repeat links: 8 President + 1 Visitor, PASS. VERIFIED (receipts on disk).
- N01 names the two skipped slides. N02: one native download. VERIFIED.
- Members without photos (H12): the 7 names no longer show "No Photo" in the deck. Only Deepak and two Power Slot placeholders do. VERIFIED.
- Video Slide is off. Training Announcement Image media is fixed. VERIFIED.
- !404: CI green, clean merge. !403 and !405: duplicates of code already on main. VERIFIED.
- GitLab reachable from the internet. VERIFIED (API 200).

---

## 4. Recommended additions to the final plan before Tue 20:00

Only true fixes or owner data steps. UX and REBUILD stay after Wed.

| # | Add | Type | When |
|---|---|---|---|
| R1 | Start the Codex chat now. Move `T2: READY` to Tue 07:00. Audits can still run Tue 08:30. | process | now |
| R2 | New owner data task 10: fill company, category and photo for Deepak Dholakia and Dr. Ronak Patel. | owner data (G1) | Tue before rehearsal 1 |
| R3 | Rehearsal rows: M11 under-photo captions; M12 stats edit and numbers on slides 41, 42, 44; M13 search `Tbd` and `No Photo` (only the two Power Slot placeholders may remain); M14 Ahmedabad Stats slide (photo not touching the stat cards; apply `PRODUCTION-STEPS.md` only if wrong). | check | rehearsal 1 |
| R4 | Tue 21:45 to 22:00: run `r2-jobs-history.sql`; look for a COMPLETED fetch after 21:30. If none, trigger one from the app's own screen and re-check by 23:00. No deploy. | check (G5) | Tue night |
| R5 | In T3, start from the two real error texts (G6). Tell the owner that `KRONOS_FETCH_FAILING` is expected. | read-only | Tue 11:00 |
| R6 | Ask the owner two plain questions now: D8 "convert President/Visitor copies on production before Wed? (default no)" and D9 "defer all five UX items? (default yes)". | decision | Mon night |
| R7 | In section 14 add: "See `docs/plans/2026-10-12-pending-ledger.md` for Track A, Track B and UX/REBUILD lists. Owner's answers to the tenure, A to Z and visitor questions are in `inputs\hotfix-extract.md` section H5." | doc | Mon night |
| R8 | Codex preflight: read CI runner `df` from the job output. Retry-once rule stays. Do not merge !402 before Wed. | process | Tue 07:30 |

The one code hotfix stays !404 only (D1). P07 and P08 stay conditional.

---

## 5. What I could not verify

- Native PowerPoint rendering of the hotfix deck, and the Slide Manager panel on production (no human has looked).
- Production database state. Production SQL was not run by me. All database facts come from receipts on disk (CLAIMED unless a deck confirms them).
- The seven Claude GO conditions as one list. I could not find a file with that list; I used the R2 pack's PC-1 to PC-7 and the Monday items instead.
- Which role the departed holder has (A1 will show it). Who started the manual sponsor job at 04:10 UTC.
- Khushi's production verdict, the runner disk today, and swap Phases 5 to 7.
