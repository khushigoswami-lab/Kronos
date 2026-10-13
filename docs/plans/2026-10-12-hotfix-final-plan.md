# Final hotfix plan v3: build tonight, three releases, target everything live by Tue 13 Oct 09:00, rehearse Tuesday, meeting Wed 14 Oct

Rewritten Mon 12 Oct 2026, 23:10 IST (PowerShell clock), after two adversarial reviews (both said NO-GO for the v2 unattended release) and your answers of 23:00. For the owner. Plain English. All times IST.
Builder instructions for a fresh Codex chat: `G:\Projects\GoGreen\artifacts\ppt-tuesday-20261013\CODEX-BRIEF.md`.
Reference copies of every input: `G:\Projects\GoGreen\artifacts\ppt-tuesday-20261013\inputs\`.
Binding source: your decisions of Mon 21:15 to 22:50 (`inputs\owner-decisions-20261012.md`) plus your later messages: photo ring 6 pt final; tenure text "5 Years In BNI" only on Weekly and R&T member slides, at the bottom, right of the timer; Slide Manager order wins everywhere (option a); "Invited By" in title case; the Visitors champion title in title case; the 28 doubtful items (section 13): defaults accepted; the three owner answers of 23:00 (release split accepted, rollback planned beforehand, members under one year show nothing).

## 0. Superseded decisions (short)

| Earlier rule | Now |
|---|---|
| 19:15 plan: !404 is the only code change before Wednesday; CUT LINE; D9 display items wait | Replaced. About 25 items go in (section 5). Other UX and rebuild work is still skipped |
| Only the owner pushes `main` and writes to the production database | Replaced. Codex proves on staging, then pushes `main` or runs a write on your typed go, or (R2a only) under the one pre-authorisation (section 8.5). Read-only production checks Codex runs itself |
| v2: one automatic Release 2 at 06:00 with everything in it | Replaced. **Release 2a** (06:00, automatic) carries code only: no database migration, no rewrite of stored data. **Release 2b** (about 07:30, on your typed go, you are awake) carries everything with a migration or a data rewrite, followed by the production data writes (section 8) |
| v2: "no partial release" | Replaced by explicit completion states (section 8.7). A smaller fallback slice is recorded as an UNMET requirement, never as "done" |
| v2: you create `run-write.bat`; Codex has no production login | Both exist now. `run-write.bat` was created 22:45; the Codex production Chapter Admin account was created 22:52 (receipt `prod-codex-account.md`) |
| D8: do not convert the President and Visitor copies on production | Replaced. K04 conversion is in, after Release 2b, on your go (section 8.4) |
| Security fixes | Still after Wednesday |
| Still valid | Deck rehearsals Tue (before 20:00 and after the 21:30 lock), no manual PALMS, PDF or sponsor Excel upload for 2026-10 (D6), D3 for the departed role holder (remove the row, no successor), the 45 blank lifetime counts are probably really 0 (no data fix), Tue 20:00 freeze and 19:15 last push for anything found AFTER 09:00 |

## 1. Bottom line

- **Target:** everything in section 5 live in production by **Tue 13 Oct 09:00**. It is a target, not a promise: the three releases, the cut order and the completion states (section 8.7) make any shortfall visible and named instead of hidden.
- **Staging first:** you asked for everything on staging as early as possible. Target: every item merged to `next` (= staging) and proven on staging by **03:45**; **04:15 is the hard proof-complete cutoff** (every item has its evidence and a reviewer verdict, or is cut).
- **How:** one Codex orchestrator (ORC) and up to **8 builder workers plus 2 reserved reviewer slots** (section 6). Workers never share a file. The v2 plan counted ten builders and left no room for the mandatory fresh reviewers.
- **Three releases:**
  - **Release 1** (about 01:30, you are awake): the Assignments fix (!404) plus anything already proven by 01:05. You type `go <sha>`.
  - **Release 2a** (06:00 to 06:30, automatic): code only. Happens only if you send the one pre-authorisation before **01:30** AND all ten gates in section 8.2 pass. Any failed gate means no release; it waits for you at 07:30.
  - **Release 2b** (about 07:30, on your typed go): the tenure column and its code, Slide Manager Fix C (with its label change), then the production data writes (Deepak seat, tenure import, K04 copy conversion, saved-deck tidy), then a production acceptance deck. Target: all live by 09:00.
- **Rollback is planned beforehand** (section 9): a reviewed `RECOVERY-RUNBOOK.md` is a Codex task that must be finished and independently reviewed before Release 1. Only one thing may run unattended: one pinned rollback of Release 2a to the recovery tag recorded for it.
- **Biggest schedule risks:** Slide Manager Fix C, the tenure database change, the four-column Visitor slide, the loader, K04. The independent reviews rated the loader at 7 to 12 and Fix C at 9 to 16 lane-hours against about 4 hours of build time. Each has a smaller fallback slice (section 6). A fallback is an UNMET requirement and the first lines of the morning summary say so.
- **Proof rule (yours):** "tests pass" is never PASS. Every item is proven on staging. Anything visible on a slide gets a native-PowerPoint picture. Anything on a screen gets a screenshot. A fresh reviewer worker must look at the proof and say PASS; its verdict text is saved word for word with the run id and a hash.
- **Today's state is clean:** production, `main`, `next` and staging all run `ec3e9d07`, health ok at 23:01.

## 2. What I need from you

| # | What | By | If you say nothing |
|---|---|---|---|
| 1 | Start a fresh Codex chat and paste the brief | as soon as you can (the times in section 7 assume a 23:15 start; a later start slips the build steps only, the release times 01:30, 06:00 and 07:30 stay fixed and the cut order in section 6.3 applies) | Nothing starts |
| 2 | Reply `go <sha>` to the Release 1 message ("Ready: ... proof at ...") | about 01:15 to 01:30 | Release 1 waits until 07:30 |
| 3 | Send the **Release 2a pre-authorisation** (exact text in section 8.5). **One deadline: it must be received by 01:30.** Codex ignores one that arrives later | before 01:30 | Release 2a waits for you at 07:30 |
| 4 | After Release 1, about 01:45: open Assignments, remove the departed holder's row, Save. One minute. It is also the real production proof of !404 | about 01:45 | The row stays (harmless after !404); audit A1 lists it |
| 5 | Be at the desk at **07:30** to type the Release 2b go (section 8.5) | 07:30 | Release 2b, the data writes and the final acceptance deck wait. Code from Release 2a is still live. Those items stay UNMET until you return |
| 6 | Your own data: Deepak Dholakia and Dr. Ronak Patel profile (photo, company, category); Gold and Silver sponsor videos (Add Slide, or switch on the existing video slides and reorder) | Tue 12:00 | "Tbd" and "No Photo" on four slides; video slides left out. A 09:00 code release cannot make Wednesday ready without this data |
| 7 | Read the three open questions in section 13 (defaults apply if you do not answer) | any time | Defaults apply |

Removed from v2: creating `run-write.bat` (done, 22:45) and "how Codex may generate a production deck" (done: the Codex Chapter Admin account, section 3).

## 3. Authority (binding)

| Action | Who | Rule |
|---|---|---|
| Build, test, branches, MRs, merge into `next`, staging proof | ORC with Sol 6.1 workers | ORC does all git. Workers edit files and run tests, no git writes |
| Read-only production checks (`prod-checks` wrappers `run.bat`, `run-raw.bat`, read-only SQL: `BEGIN ... READ ONLY` ... `ROLLBACK`) | ORC itself | Allowed ("Yes go"). Names, ids, statuses, counts only. Never print secrets |
| Push to `main` (temporary protection change, fast-forward of one exact SHA, protection restored at once) | ORC, through the adapted and independently reviewed promotion controller | Release 1: your typed `go <sha>`. Release 2a: the pre-authorisation with all ten gates green. Release 2b: your typed `go R2b <sha>`. A question is not a go |
| Production data write (wrapper `C:\Users\Administrator\prod-checks\run-write.bat` only; guarded APPLY file plus proven UNDO) | ORC | Only in your Release 2b go message, naming each script and the first 12 characters of its SHA-256, and only after the dry run matches exactly. Never `psql` or SSH by hand. If the wrapper fails, stop |
| `rollback` job | ORC, only through the reviewed `play_rollback` tool | **Only Release 2a, only once, only with the pinned recovery tag, only for the triggers in section 9.** Everything else: you decide |
| Manual CI jobs `seed-modules-next`, `cleanup-next-disk`, and the `deploy` job if it shows as manual | Nobody | Never started |
| Production sign-in with the Codex Chapter Admin account | ORC, by script | You authorised reading `C:\Users\Administrator\.secrets\prod-test.env` (names `PROD_CA_EMAIL`, `PROD_CA_PASSWORD`) **only to generate and download production check decks**. Never printed. Allowed calls: sign in, session and page reads, start a deck (`POST /api/ppt/auto-generate`), poll the job, download. No other write. No browser session |
| Staging | ORC and workers | Test data only as `Test ` records, removed afterwards. Staging login in `.secrets\staging-test.env` may be read, never printed. One lane at a time mutates staging (the staging lease, section 6.4) |
| Other files in `.secrets` | Nobody | Not read |

## 4. Verified state (Mon 22:51 to 23:05)

| Item | Value | Evidence |
|---|---|---|
| `main` = `next` = production = staging | `ec3e9d070f45fe09100225b73158cf1d42ae3caa` | `git fetch gitlab` and `GET /api/health` on both hosts at 23:01: `{"status":"ok","db":"connected","version":"ec3e9d07"}` |
| !404 | Draft, head `541e14aa`, based on `ff7eb9bb`, CI green once after a retry, merges clean into `ec3e9d07`, 4 files, no migration | review-404.md |
| `run-write.bat` | Exists since 22:45:59, 2862 bytes, SHA-256 `7275C1F5...D3F1` (full value in the brief). Flags `-X -q -A -t -1`, `ON_ERROR_STOP`. Prints a header with the SQL file name and its SHA-256 on stderr. Refuses without exactly one existing, non-empty file | file read and hash, 22:58 |
| Production login for Codex | Chapter Admin account, Kronos, created 22:52. Credentials only in `.secrets\prod-test.env`. To be deleted after Wed 14 Oct | `prod-codex-account.md` |
| CI jobs that exist (read from `.gitlab-ci.yml` at `gitlab/main`) | **Pipeline on `next`:** `unit-tests`, `ppt-service-pytest`, `build-next`, `deploy-next`, `semgrep-sast`, `secret_detection` (these two come from GitLab templates and are optional for `deploy-next`: the lane K preflight reads the real job list of the last `next` pipeline, 2290, into `GATE-JOBS.md` and G3 requires exactly what appears there); manual `seed-modules-next`, `cleanup-next-disk`. **MR pipeline only:** `lint-and-typecheck`, `build-verify`, `unit-tests`, `semgrep-sast`, `secret_detection`, `ppt-service-pytest` (when `ppt-service/**` changes), `deploy-helpers-test` (when deploy scripts change). **Pipeline on `main`:** `unit-tests`, `build` (promotes the `next` images, builds nothing), `semgrep-sast`, `secret_detection`, `deploy`, manual `rollback`. `deploy` runs by itself only when the protected variable `PRODUCTION_DEPLOY_ARMED` is `true`; otherwise it is manual | `.gitlab-ci.yml` read at `gitlab/main` |
| Consequences for the gates | `lint-and-typecheck` never runs on the merged `next` commit, so the gate uses the MR pipeline of each included MR plus a local run on the candidate (G3). The v2 gate named a job `build` that does not exist on `next` (it is `build-next`) | same file |
| Promotion controller | `artifacts\r2-hotfix-20261012\tools\execute_hotfix_ff.py` hard-codes the old main `ff7eb9bb` (line 28; checks at 159 and 199), requires `next` tip to equal the candidate, and requires only four jobs. It cannot accept `ec3e9d07` or a later release as written. It does read `PRODUCTION_DEPLOY_ARMED` and refuses unless it is true | file read |
| Rollback script | `scripts/rollback.sh` with no argument rolls back to the accepted receipt's PREVIOUS release. After a failed Release 2a that is the wrong target (it would remove Release 1 as well). The CI job takes the tag from the variable `ROLLBACK_TAG`. No staging rollback job exists (rollback rule is `main` only) | `rollback.sh`, `.gitlab-ci.yml` |
| Deploy script behaviour | Takes a database dump before migrating; runs `prisma migrate deploy` BEFORE swapping containers; keeps the old containers serving if a replacement fails readiness or smoke; image rollback does not undo migrations. The `deploy` job prints `df -h` for `/` and `/var/lib/docker` before every deploy | `deploy-zero-downtime.sh`, `.gitlab-ci.yml` |
| Worker tool limits | Agent Hub default is 900 s per run (the hub kills the process tree at timeout + 30 s); `--access read` is a read-only sandbox, so a reviewer cannot write files | `agentrun.py run --help`, `runner.py` |
| Production read wrappers | `run.bat`, `run-raw.bat`. Reviewed read-only files: `deepak-seat.sql`, `mon-flaw3-seating.sql`, `r2-active-members.sql`, `r2-jobs-history.sql`, `r2-schedule.sql`, `allowed-pages.sql` | `prod-checks` file names |
| Tools on this PC | PowerPoint 16 + pywin32 + python-pptx 1.0.2, Docker 29, Node 24 | commands run |
| Photo ring | Mock-ups in `frame-options\` (4, 6, 8, 12 pt). **6 pt chosen.** Only `a:ln w` changes (`76200`). PowerPoint draws the ring OUTSIDE the photo (it ignores `algn="in"`). At 12 pt it overlaps the timer box and touches the orange artwork; the review found the 6 pt mock-up still touches the timer | `frame-options\README.md`, `weekly-6pt.png` |
| Tenure source | `inputs\Length_of_Membership.csv`: 424 data rows, **87 Kronos rows**; blank spacer columns; includes singular "year" and "month" forms and name variants such as "Dr.Ronak Patel" and "JINAL SHAH." that will not match exactly | file read |
| Slide Manager bug | Reproduced on staging at the same commit as production. Fix A, B, C designed | `inputs\slide-manager-test.md`, `sm-scripts\` |
| Deepak seat | Seat 15 still points to the old INACTIVE record `85d1472e`; the ACTIVE record `a107346d` is unseated and appended last (a hypothesis, 85 to 90 percent; no current production seating output exists yet) | `inputs\deepak-seat.md` |
| Speed | Merge to deployed staging 11 minutes; main pipeline to deployed production 10 minutes. CI of the next MR overlaps the previous deploy; do not add the two | pipelines 2290, 2291 |

## 5. Scope and item table

**In:** everything about Traffic Lights, seating, assignments and PPT (Slide Manager, generation, slides, photos), plus the other BEFORE-WED items and the "can be done but not planned" items that can land safely by 09:00.
**Out for now:** other UX and rebuild work; vouchers, buying, signup, payment; the BNI Visitor report import (admins add visitors by hand); security fixes (after Wednesday); the departed role holder's successor; a data fix for the 45 blank lifetime counts; your own data entry (Deepak/Ronak profile, Gold and Silver sponsor videos); the Showrunner/LT login check (needs a login with that role; the Codex account is a Chapter Admin).

Batches: **R1** = Release 1; **R2a** = Release 2a, code only; **R2b** = Release 2b, code with a migration or a data rewrite; **W** = production data write after R2b, on your go. Rollback = how to undo (details in section 9). Every code item is undone by reverting its merge or by the pinned rollback. Data items have their own UNDO SQL plus a before-image file.

| ID | What | Lane | Main files | Staging proof (visual evidence in **bold**) | Batch | Rollback |
|---|---|---|---|---|---|---|
| 01 | Assignments fix !404 with review fixes S1, S2, S3, the replace-holder test and the stale comment | A | `src/lib/roles/chapter-designation-reconcile.ts` and its tests | Real saves through the staging API: add holder, change title, reorder (200); departed-holder row unchanged (200, no event); edit it (409 with the new text); before and after JSON identical. **Screenshot of the Assignments page after a successful save.** **Mandatory real bulk-route test (N5) on a scratch Postgres with an INACTIVE holder.** Red-then-green mutation proof for S1. A staging INACTIVE-holder proof if a fixture can be made through the app; if not, recorded "NOT PROVEN ON STAGING" | R1 | Revert MR. No data change |
| 02A | Slide Manager Fix A (client): after Save the list stays as saved; two saves in a row never undo each other | B1 | `slide-manager/page.tsx`, `useSlideDefinitions.ts`, `SequencesPanel.tsx` (save wiring only) | **Screenshots: before the move, after the move before Save, at +1 s, +4 s, +8 s after Save, after reload. All the same order.** Move X, Save, move Y, Save: X still there. Known limit until 02E: a cross-section Save is still several requests | R1 if proven by 01:05, else R2a | Revert MR |
| 02B | Fix B: a drag lands exactly where dropped (one down, two down, up, across sections) | B1 | `src/lib/slide-manager/compute-drag-end-update.ts`, `section-block-handlers.ts` | **Screenshot of every drop type before Save and after Save.** Saved order equals dropped order | with 02A | Revert MR |
| 02C | Fix C, your option (a): Slide Manager order IS the deck order everywhere. Saved decks keep which slides are on or off (their effective on/off set is unchanged). "Slide N" numbers update the moment a slide is moved. The loader hint "Order always follows Slide Manager" ships here (not with the loader) | B1 (screen), B2 (server), C (label only, tiny MR after Fix C) | see section 6.3 | Written membership contract (decision table) reviewed first. Pinned order manifest (slide key, position before, position after). Staging: three moves (inside a section, across sections, a section moved) then Save. Generate with the default saved deck AND with "Current slide order": python-pptx order equals Slide Manager order in both. Every existing production saved deck keeps the same on/off set (read-only capture compared before and after). **Numbers on screen right after the moves equal the numbers printed in the generated deck. Native-PowerPoint PNGs of the moved slides at their new positions.** A delayed old job cannot overwrite current numbers (test). Staging order restored afterwards | R2b | Revert MR. Stored order untouched by the code |
| 02D | Tidy the saved decks ("Kronos - Default Meeting Deck" and any other): stored order rewritten to the Slide Manager order, on/off kept | H | SQL APPLY, UNDO, before-image of every deck row | Scratch proof (APPLY, UNDO, second APPLY refuses). Production dry run lists every deck, ids kept, order before and after | W | UNDO SQL + before-image |
| 02E | Slide Manager Save made safe: one transactional save for sections plus order, with a revision check (a stale tab gets "reload", not an overwrite). If it cannot be built in time: keep several requests, add the revision check to each, and write the remaining limit in the MR and the morning summary | B2 (routes), B1 (screen) | `slide-definitions/reorder/route.ts`, `slide-sections/route.ts`, page | Two-tab test on staging: second tab saving a stale layout is refused. Screenshot of the message | R2b | Revert MR |
| 03 | PPT generation loader, Level 1 (spec `2026-10-12-ppt-generation-loader-spec.md`): stages, estimated percent, time left, ready card, failure card with Try Again; fixes: header dialog never shows failure, Presentation Type not sent, ".pptx" label on a ZIP, poll blip shows a false error, low contrast | C | `usePptGenerationJob.ts`, `usePptAutoGenerate.ts`, `GenerateDeckPanel.tsx`, `PptDownloadHeaderButton.tsx`, `MeetingBuildPanel.tsx`, `ppt-builder/page.tsx`, new progress files | Spec acceptance **A1 to A17** (A18 needs the header-resume add-on, which is not built; the header dialog says "keep this window open"). **Screenshots light and dark, 375 px and 1440 px: preparing, queued, building (three points), saving, ready, failed (header dialog too), reconnecting.** Deck type: network log AND the downloaded deck's content differs as the chosen type says (python-pptx read). Button reads "Download Deck (ZIP)". Exactly one download link. Contrast values listed | R2a | Revert MR. Nothing stored |
| 04A | Club slides **and Green Smiley**: keep photos, no company or category text, A to Z by displayed name, ACTIVE members only | D | `rules-based.ts` (club block and `buildConsecutiveGreenSlide` call), `templates_person.py` if needed | **PowerPoint PNGs of every club slide and every Green Smiley slide on the staging deck** (Silver, Gold, Vilfredo, Double, Triple, Four Diamond, Green Smiley). Tests: "Dr. ..." name, lower-case name, INACTIVE member with a count (absent), the profile display-name branch, a member with no company, the designation fallback branch. Green Smiley still balanced (18 gives 6+6+6) | R2a | Revert MR |
| 04B | Champions order TYFCB, Referrals, 1-2-1s, Visitors. Visitors title in title case: "For Adding Value To The Chapter" (no month). Other titles keep the month | D | `rules-based.ts` (champions block), `champion-pages.mjs` | **PowerPoint PNGs of the four champions slides in that order**, plus text read of titles. Designation-role fallback branch tested | R2a | Revert MR |
| 04C | Weekly and R&T photo ring **6 pt** (was 12). Photo size and position unchanged. Ring, timer and orange artwork must not touch (measured), on both slide families, all four ring colours, and the No Photo rectangles | E | `ppt-service/templates_weekly.py` (`_status_ring_pt` and timer/artwork positions) | **PowerPoint PNGs of at least 3 Weekly and 3 R&T cards in amber (most common), green, red, grey, plus a No Photo card.** python-pptx: every member picture AND every No Photo rectangle has a 6 pt (`76200`) outline; photo off and ext identical to the production deck; measured gap from the ring's OUTER edge (photo edge + 6 pt) to the timer, artwork and text is at least 0.05 in | R2a | Revert MR |
| 04D | Visitor slide: 4 columns Name, Company Name, Category, Invited By. Up to 4 per page. Editable in Slide Manager and PPT Builder. Nothing truncated (font shrinks) | F | `templates_misc.py` (visitor part), `meeting_config.py`, `VisitorListEditor.tsx`, `VisitorListField.tsx`, `fields/types.ts` | **PowerPoint PNGs for 1, 4, 5 and 10 visitors (1, 1, 2, 3 pages) on BOTH welcome-visitor slides, very long values in all four columns, empty company or category.** **Editor screenshots in Slide Manager and PPT Builder.** All four fields saved, reloaded and shown in both editors and on both slides. Old two-field rows still render (blank cells) | R2a | Revert MR |
| 04E | Membership tenure on Weekly and R&T member slides only: bottom, right of the timer, "5 Years In BNI" (exactly one year: "1 Year In BNI"; **members under one year show nothing**). One chain: migration, payload, drawing, import code | D (data, migration, payload, import route) and E (drawing) | `prisma/schema.prisma` + one new migration (`Member.bniTotalMonths`, optional), formatter, `types.ts`, `seating-members.ts` projection, `build-chapter-generated-slides.ts`, `auto-generate/route.ts` member selects, `rules-based.ts` payload, new admin import route, `templates_weekly.py` | **PowerPoint PNGs of several Weekly and R&T slides** showing "5 Years In BNI", "1 Year In BNI" and no text (under one year, unmatched, no timer); measured no overlap with timer, photo, ring, artwork; long text shrinks. Tenure shown for a SEATED member (proves the seating projection). Import dry run on staging: reviewed manifest. Migration up AND down on a scratch database; the previous release's code runs with the column present | R2b | Revert MR; down SQL tested |
| 04F | Tenure data import to production (exact-name match, Kronos rows only, no BNI fetch) | H | SQL APPLY, UNDO, before-image, reviewed manifest | Manifest rows: source line, member id, previous value, months; every unmatched or ambiguous row listed (for example "Dr.Ronak Patel", "JINAL SHAH."; no fuzzy matching). APPLY and UNDO both refuse if any row changed in between. After the write: rows set equals the manifest | W | UNDO SQL |
| 05 | K04: convert the existing slide copies on production (President x N, Visitors x2, Gold, Silver, Title, VP Report) to "follows the original" | H | SQL APPLY, UNDO, before-image, converter report | Fresh read-only capture (privacy-checked). SQL result equals the converter's own report. APPLY locks and hashes the full chapter state like the converter does. UNDO refuses if a descendant was added, reparented or edited. Propagation test: edit an original on staging, every follower changes. Pairs whose effective layout differs (expected for visitors) are listed, not converted. Complete group coverage including Silver and VP Report | W | UNDO SQL |
| 06A | Deepak seat fix: clear seat 15 (old INACTIVE record), seat the ACTIVE record; both the order the deck reads (published) and the order the page shows (draft) | H | SQL APPLY, UNDO, before-image | Read-only `deepak-seat.sql` verdict `OLD_INACTIVE_DEEPAK_SEATED_ACTIVE_DEEPAK_UNSEATED`, with the selected published and draft order ids and assignment hashes bound into APPLY and UNDO. After: verdict `ACTIVE_DEEPAK_SEATED_IN_DECK_ORDER`, `nonActiveSeatRows` 0. **Production deck: Deepak exactly once, at card 15, in BOTH the Weekly and the R&T section** | W (needs no new code; may run on your go even if 2b is not released) | UNDO SQL |
| 06B | Seating hardening: show inactive seat holders, warn when a seated member is dropped from the deck, say when the deck reads PUBLISHED but the page shows DRAFT, allow a save that carries an unchanged inactive holder (no HTTP 400) | G | `src/app/api/chapters/[chapterId]/seating/*`, `src/lib/seating/*`, `src/components/seating/*`, `seating/page.tsx`, `useSeating.ts`, `seating-members.ts` | **Screenshots of each warning and marker on staging** (Test member made INACTIVE and seated, then removed). Save with the unchanged inactive holder returns 200. State restored | R2a if merged before the R2a cut, else R2b | Revert MR |
| 07A | Read-only audits A1 to A6, K01 (default saved deck on production?), fetch-log read (T3), tenure match report, current default-deck order capture | H | `artifacts\...\sql\`, outputs in `prod-out\` | Outputs saved, first line `VERDICT: ...` | A1 and A4 by 02:00, rest by 03:30 | read-only |
| 07B | Traffic Lights checks: G03 first page order equals search rank; G04 player card scores equal table totals; G05 generator uses the chapter's own latest month | J | none (checks) | **Screenshots on staging** of the compared views | before 03:00 | none |
| 07C | Stats last-minute edit (N04, M12) and the empty "Average Value of one Referral" slide (L15) | J | none (checks) | **Screenshots: edit one stat, Saved, regenerate, new value in PowerPoint PNG.** Report whether slide 153 value is empty | before 03:00 | revert the edit |
| 07D | Close !403 and !405 (superseded by !406) | ORC | GitLab | MR state closed with comment | idle time | reopen |
| 07E | Expected-differences list from an old and a new deck (python-pptx), one section per release: club and Green Smiley order, champions order and title, ring, visitor pages, tenure line, deck order after Fix C (pinned manifest) | J | evidence file | File exists and is used in rehearsal and the gates | 04:15 | n/a |
| 07F | Tue 21:45 lock check, now stronger (section 11) | ORC + H | read-only SQL `tue-lock-check.sql` | Proves a successful lock for the RIGHT chapter and report types (PALMS and SLIPS_AUDIT) and the Slips Audit stamp, not just a COMPLETED roster job | Tue | none |
| 07G | Stretch: K03 linked-role status fix (redo small after Fix C) | B1 | status files, `assignments/page.tsx` | Screenshot of correct status | R2b only if merged by 04:15 | Revert MR |
| 07H | Stretch: L06 birthday photo crop fields | any idle lane | `birthdays.mjs` | unit test + PNG if a Test birthday exists | R2b only if merged by 04:15 | Revert MR |
| 07I | Conditional: departed names on role slide (FB-2 small) | A | `designation.ts`, sponsors route | Only if audit A1 shows a departed holder on a role slide that will print | R2a | Revert MR |
| 07J | Disk room on the production VM (A07), without SSH: read the `df -h` lines the `deploy` job prints before every deploy, from the job log (GitLab API read), after Release 1, 2a and 2b. Threshold: below 80 percent used and at least 8 GiB free (the app's own refusal level) | ORC | `prod-out\disk-*.txt` | Numbers recorded; a number over the threshold stops the next release and is shown to you. If a log has no disk lines it is recorded UNPROVEN | after each release | none |
| P01 | **Promotion tools**: the controller adapted to the current `main`, to a `next` that may be ahead of the candidate, to the real job list and to the authorisation kinds; the `play_rollback` tool; both independently reviewed | K | `artifacts\ppt-tuesday-20261013\tools\` | Admission dry run passes for the current state; refusal tests (wrong old main, wrong job set, deploy not armed, wrong tag); reviewer PASS with run id and hash. **No release starts without it** | before R1 | n/a |
| P02 | **RECOVERY-RUNBOOK.md** (section 9) | K | `artifacts\ppt-tuesday-20261013\RECOVERY-RUNBOOK.md` | Reviewer PASS; pins recorded; v1 (R1, R2a) before R1, v2 (R2b, migration down, data UNDO) before the R2b go | before R1 / before R2b go | n/a |
| P03 | Recovery self-tests: tool self-tests; `scripts/tests/test-deploy-helpers.sh` and `test-release-failure-paths.sh` (pinned-tag path, mocked docker); migration down script tested on a scratch database with data; registry presence of the pinned images. A real rollback rehearsal on staging is not possible (no staging rollback job) and is recorded as UNPROVEN | K, H | `evidence\P03\` | Outputs saved, reviewer PASS | before R1 (R1, R2a parts), before R2b go (migration part) | n/a |
| 08A | Production check deck right after Release 2a (Codex Chapter Admin account) | ORC | `tools\prod_deck.py` | Opens in native PowerPoint without repair; R2a items against `EXPECTED-DIFFERENCES.md` | after R2a | none |
| 08B | **Production acceptance deck AFTER the last successful data write** | ORC | `tools\prod_deck.py` | Both member sections (Weekly and R&T), Deepak once at card 15 in each, next-presenter text, tenure values, linked copies equal their originals, numbering and order against Slide Manager (default deck and "Current slide order"), no "Tbd" or "No Photo" except where your data is missing | after the last write | none |

## 6. Lanes, workers and files

### 6.1 Capacity and tools

- **At most 10 runs at once: 8 builders plus 2 reserved reviewer slots.** ORC never starts a builder when 8 builders are running. A reviewer takes a reserved slot immediately. Nobody has proved ten simultaneous Agent Hub calls work, so ORC starts wave 1 one minute apart, checks that each run produces events within three minutes, and lowers the cap if the hub throttles (order of giving up slots: G, H, C).
- **Every worker command carries an explicit `--timeout` in seconds** sized to the task (the default is 900 s and kills long runs): builders 5400 to 10800, reviewers 2400 to 3600. A run that needs more is restarted with a short resume brief. The stall rule matches: no new event in the run's `status.json` for 20 minutes means stalled.
- **Reviewers use `--access read`.** That is a read-only sandbox, so a reviewer cannot write `REVIEW.md`. The reviewer RETURNS its verdict text. ORC saves that text unaltered as `REVIEW.md` with the run id, the reviewed SHA, the evidence-folder hash and the SHA-256 of the verbatim text.
- Workers run in bounded sessions in their own worktree. ORC rebases a branch only when no run is alive in that worktree.

### 6.2 Waves

| Wave | Start | Lanes |
|---|---|---|
| 1 (8 builders) | 23:15 | K PROMOTE, A ASSIGN, J CHECKS-PROOF, B1 SMGR-CLIENT, B2 SMGR-SERVER, D DECK, E WEEKLY, F VISITOR |
| 2 | first free builder slot, in this order | C LOADER (when A ends, about 00:15), H OPS-SQL (when K ends, about 00:50), G SEATING (when E ends, about 01:30) |

Merge queue to `next` (one MR at a time): **Phase I, release 2a class:** 1 !404, 2 SMGR A+B, 3 DECK clubs + Green Smiley + champions, 4 WEEKLY ring, 5 LOADER, 6 VISITOR, 7 SEATING. **R2a cut at 02:30 (latest 02:45):** the cut commit S_a is the last Phase I merge that is deployed healthy and proven. Staging then stays on S_a for a capture window of at most 25 minutes (regression decks and exact-SHA evidence), then **Phase II, release 2b class:** 8 DECK tenure (with WEEKLY tenure drawing), 9 SMGR C with 02E (client and server branches joined by ORC into one MR; 02E is split into its own MR 10 only if Fix C is ready first), then the loader label MR, 11 stretch. A Phase I item that misses the cut is not lost; it joins Phase II and releases with 2b (UNMET for 2a). The reason for this order: the push to `main` is a fast-forward of one `next` commit, so nothing with a migration may sit under a 2a candidate. Nothing merges without green CI on the exact head, a reviewer PASS and the previous merge deployed and healthy.

### 6.3 Lanes and exact files (no two lanes share a file)

Dependency map: `docs/plans/2026-10-09-ppt-dependency-file-map.md`. A worker that needs another lane's file stops and tells ORC. Three declared hand-overs are listed after the table.

| Lane | Does | Exclusive files | MRs | Smaller slice if behind (recorded UNMET) |
|---|---|---|---|---|
| K PROMOTE | P01, P02, P03 | `tools\execute_hotfix_ff_v2.py` (copy adapted from the reviewed controller), `tools\play_rollback.py`, `tools\build_expected.py`, `RECOVERY-RUNBOOK.md`, their tests | none | None allowed for P01 and P02: without them no release |
| A ASSIGN | 01 (07I if triggered) | `src/lib/roles/*`, r11 test, new route test | 1 | None for N5 (mandatory) |
| B1 SMGR-CLIENT | 02A, 02B (MR 1); 02C screen part and 02E screen part (MR with B2); 07G | `slide-manager/page.tsx`, `SequencesPanel.tsx`, `resolveSlideRangeDisplay.ts`, `src/hooks/useSlideDefinitions.ts`, `src/lib/slide-manager/compute-drag-end-update.ts`, `section-block-handlers.ts`, `section-flatten.ts`, `group-slides-by-section.ts`, and their tests | 2 | Ship A+B alone |
| B2 SMGR-SERVER | 02C server part, 02E routes | NEW `src/lib/deck-order/deck-order.ts` (own directory, so no overlap), `src/app/api/ppt/auto-generate/route.ts` (except the tenure member-select hunk), `src/lib/ppt/apply-ppt-sequence.ts`, `src/app/api/chapters/[chapterId]/ppt-sequences/route.ts` and `[sequenceId]/route.ts`, `slide-definitions/route.ts`, `slide-definitions/reorder/route.ts`, `slide-sections/route.ts`, `src/lib/ppt/slide-numbering.ts` and `.mjs`, `deck-numbering-from-cache.ts`, `src/lib/ppt/jobs/numbering.ts`, `src/app/api/ppt/jobs/[jobId]/route.ts`, and their tests | 0 (its branch is joined by ORC into B1's Fix C MR) | "C-lite": generation follows Slide Manager order, numbers marked out of date until generation. UNMET: live numbers, 02E |
| C LOADER | 03; then the label MR for 02C | hooks `usePptGenerationJob.ts`, `usePptAutoGenerate.ts`; `GenerateDeckPanel.tsx`; `PptDownloadHeaderButton.tsx`; `MeetingBuildPanel.tsx`; `ppt-builder/page.tsx`; new progress files | 2 | "L0": no fake bar, elapsed time, error shown in header dialog, label fixes, deck type sent. UNMET: stages and percent |
| D DECK | 04A, 04B (MR 1); 04E data side (MR 2) | `rules-based.ts`, `champion-pages.mjs`, `templates_person.py`, `prisma/schema.prisma` + migration, `src/lib/ppt/types.ts`, `build-chapter-generated-slides.ts`, new tenure files | 2 | Drop MR 2 (tenure) |
| E WEEKLY | 04C (MR 1); 04E drawing (MR 2) | `ppt-service/templates_weekly.py` and its tests | 2 | Ring only |
| F VISITOR | 04D | `templates_misc.py` (visitor part), `meeting_config.py` (visitor fields), `app.py` if needed, `VisitorListEditor.tsx`, `VisitorListField.tsx`, `fields/types.ts`, visitor tests | 1 | Old layout stays. UNMET |
| G SEATING | 06B | seating routes, `src/lib/seating/*`, seating components, `seating/page.tsx`, `useSeating.ts`, `seating-members.ts` | 1 | Marker and save fix only |
| H OPS-SQL | 07A, then write scripts 06A, 04F, 05, 02D (+ order restore), `tue-lock-check.sql` | `artifacts\ppt-tuesday-20261013\sql\` and reviewed copies in `prod-checks` | none | Order of giving up: 02D, then 05, then 04F. 06A last |
| J CHECKS-PROOF | tools (staging deck, PowerPoint render with lock, python-pptx facts, staging lease, `prod_deck.py`), 07B, 07C, 07E; then the render queue | `artifacts\ppt-tuesday-20261013\tools\`, `evidence\` | none | n/a |

Hand-overs (hunk level, ORC enforces the order):
1. **Tenure projection in `seating-members.ts`:** lane G owns the file. The single added field (`bniTotalMonths` in the select and the mapping) is written by G if G is running 06B, otherwise by D after ORC declares G cut. Same contract either way.
2. **Tenure member selects in `auto-generate/route.ts`:** lane D owns exactly those select lines; B2 must not touch them. Whichever MR merges second is rebased by ORC.
3. **The loader hint label ("Order always follows Slide Manager")** is in `GenerateDeckPanel.tsx` (lane C) but belongs to Fix C: lane C ships it as its own small MR queued after Fix C. The loader MR itself must not contain it.

Tenure is ONE dependency group: migration, payload, drawing, import. If any link is cut, the whole of 04E and 04F is cut and recorded UNMET.

**Cut order if time or capacity runs short (first item cut first; every cut is recorded as an UNMET requirement, not as done):** stretch items (07G, 07H) and housekeeping; 06B seating hardening beyond marker and save fix; loader Level 1 down to L0; 02D saved-deck tidy and K04 (05); tenure (04E, 04F) as a whole; the four-column visitor slide (04D); full Fix C (02C, 02E). Kept longest: !404, Fix A and B, clubs/champions/Green Smiley, the ring correction, the promotion tools and the recovery runbook.

### 6.4 Staging lease

A PowerPoint lock only protects rendering. Staging itself (fixtures, order and settings, deploys) is also shared. `tools\staging_lease.py` gives staging to ONE lane at a time for anything that changes staging or depends on exactly which version it runs (fixtures, Slide Manager moves, deck generation, screenshots, restore). The lease records holder, purpose and the staging health version at start and end; if the version changed, the evidence is void and is retaken. Lease length at most 30 minutes. ORC does not merge to `next` while a lease is held, except that a lease older than 30 minutes is cancelled.

## 7. Timeline (Mon 23:10 to Tue 09:00)

The build times assume the chat starts at 23:15. If it starts later, the build steps slip and the release times (01:30, 06:00, 07:30) do not; ORC then applies the cut order of section 6.3 early and says so in STATE.md.

| Time | ORC and workers | You |
|---|---|---|
| 23:00 | Chat started. Preflight (15 min): re-verify `main`, `next`, !404 head, `PRODUCTION_DEPLOY_ARMED` (read), job lists of the latest `next` pipeline, no standing `ROLLBACK_TAG` variable. STATE.md, worktrees, worker briefs | Start the chat |
| 23:15 | Wave 1 starts (8 builders, one minute apart). ORC runs the reviewed `deepak-seat.sql` itself | |
| 23:45 | J's shared tools ready | |
| 00:15 | !404 branch pushed, CI running. Lane C starts | |
| 00:35 | !404 merged to `next` after CI green and reviewer PASS | |
| 00:50 | deploy-next healthy. !404 staging proof. Lane H starts | |
| 00:50 to 01:05 | Reviewer PASS on the promotion tools (P01) and RECOVERY-RUNBOOK v1 (P02) and the P03 self-tests | |
| 01:05 | **Release 1 SHA fixed. Message: "Ready: ... Reply 'go <sha>' to release."** It also says whether P01 and P02 are PASS. Without both, Release 1 waits | Read it |
| 01:15 to 01:30 | | **Type `go <sha>`. Send the pre-authorisation. Both received by 01:30** |
| 01:20 to 01:45 | Release 1 (8.1) | |
| 01:45 | Disk numbers from the deploy log (07J) | Remove the departed holder's row, then sleep |
| 01:00 to 02:30 | Phase I merge queue. Per-item staging proof and reviewer PASS | asleep |
| 02:30 (latest 02:45) | **R2a cut (S_a).** Capture window on staging, at most 25 minutes: regression decks at S_a, exact-SHA evidence | |
| 02:55 to 03:45 | Phase II merges: tenure, Fix C and label, 02E, stretch. **Target: everything on staging by 03:45** | |
| 03:00 | No new features | |
| 04:15 | **Proof-complete cutoff.** Every item has evidence and a reviewer verdict, or is cut. Anything unproven is reverted off `next` (new SHA, re-proof) | |
| 04:15 to 05:00 | Reserved window for revert, redeploy, re-proof. If unused: full regression deck at the final `next` tip (the 2b candidate) | |
| 05:00 to 05:45 | Last reviewer verdicts for the R2a gates; recovery pins and disk number re-read; fill the gate table | |
| 05:50 | STATE.md says `R2A GATES: ALL PASS` or names the failed gate | |
| 05:55 and 06:00 | Controller dry run (admission), chat check for a stop message | |
| 06:00 to 06:30 | **Release 2a** if all gates pass (8.2) | |
| 06:30 to 07:10 | Post-release checks (8.6), disk number, **08A production check deck** | |
| 07:10 to 07:25 | Release 2b preparation: dry runs of the four data steps, hashes, recovery pins for 2b, runbook v2 reviewed | |
| 07:25 | Message: `Ready R2b: ...` (8.5) | |
| 07:30 | Interim `MORNING-SUMMARY.md` (what is live, what is waiting) | **Back at the desk. Type `go R2b <sha>` plus the data steps you approve** |
| 07:35 to 08:05 | Release 2b (8.3): migration, deploy, checks | |
| 08:05 to 08:40 | Data steps in order 06A, 04F, 05, 02D, each with dry run, before-image, write, read-only verification | |
| 08:40 to 08:55 | **08B production acceptance deck** after the last write | |
| 09:00 | Target: everything live. Final `MORNING-SUMMARY.md` by 09:15 | |

## 8. Releases and gates

### 8.1 Release 1 (about 01:30, with your go)

- Contents: **!404** plus every item merged to `next` in queue order after it AND with complete, reviewed evidence by 01:05. All of it code only. The Release 1 SHA is the highest `next` commit such that everything up to it is proven.
- Message to you: `Ready: <items> on staging, proof at <path>. Reply 'go <sha>' to release.`
- Your `go <sha>` covers exactly: temporary `main` protection change, fast-forward push of that SHA, protection restored at once, deploy watch, +15 minute compare. Nothing else.
- Same gates as 8.2 (G1 to G9), with G10 = your typed go. Recovery target for Release 1 is `ec3e9d07`, recorded and checked before the push (section 9).
- Steps (ORC): the 8.2 pre-push checks; baseline with `r2-active-members.sql` (read-only); push through the reviewed adapted controller; the post-push checks of 8.6; at +15 minutes run `r2-active-members.sql` again and compare with the baseline. A difference: stop and report; touch nothing else.

### 8.2 Release 2a (06:00 to 06:30, automatic, only if all ten gates are green)

**Valid only** with your pre-authorisation received by 01:30 (section 8.5) and not cancelled by a later message. The candidate S_a contains NO database migration and NO rewrite of stored data. **All gates must pass:**

| Gate | Test | Evidence in STATE.md |
|---|---|---|
| G1 | S_a is on `next` (equal to the tip or an ancestor of it; commits above S_a are listed); `gitlab/main` is an ancestor of S_a; `main` tip equals the Release 1 SHA (or `ec3e9d07` if Release 1 did not happen) | `ls-remote` lines, ancestor checks |
| G2 | **Code only:** `git diff --name-only <main>..S_a` touches nothing under `prisma/`; no new SQL file runs at deploy or startup; a reviewer confirms no code path in the diff rewrites stored data by itself | diff name list, reviewer verdict |
| G3 | **CI evidence, exact jobs.** Pipeline on S_a's own `next` push: `unit-tests`, `ppt-service-pytest`, `build-next`, `deploy-next`, `semgrep-sast`, `secret_detection` (the list recorded in `GATE-JOBS.md`) all success; `seed-modules-next` and `cleanup-next-disk` untouched (manual); no retried job except one known voucher-timeout retry. **For every MR inside the candidate, the MR pipeline on that MR's exact head:** `lint-and-typecheck` and `build-verify` success (plus `unit-tests`, `semgrep-sast`, `secret_detection`; `ppt-service-pytest` where `ppt-service/**` changed). **Local run in a clean worktree at S_a:** `npm ci`, `npx eslint`, `npx tsc --noEmit`, `npm run build`. A job missing from a pipeline is a RED gate, never a pass | pipeline ids, job lists, local outputs |
| G4 | `deploy-next` succeeded on S_a's pipeline; staging health showed `ok`, `connected` and S_a (first 8 characters) when the regression deck was generated | health JSON, time |
| G5 | **Every item in the candidate has its evidence pack** (native-PowerPoint PNGs, screenshots, python-pptx facts) AND a fresh reviewer's verbatim `VERDICT: PASS` (run id and hash). No open FAIL or BLOCKED item inside the candidate | item table with links |
| G6 | Regression deck generated on staging at S_a: no new warnings (the two known media warnings may remain); R2a section of `EXPECTED-DIFFERENCES.md` matched | `evidence\regression\R2a\` |
| G7 | **Promotion tools:** the adapted controller and `play_rollback` have a reviewer PASS (run id, hash); admission dry run at 05:55 passes; the live read shows `PRODUCTION_DEPLOY_ARMED` is `true` (receipt saved) | reviewer files, dry-run receipt |
| G8 | **Recovery readiness:** `RECOVERY-RUNBOOK.md` v1 reviewer PASS; the pinned recovery tag (the `main` tip before the push) has all three registry images present with digests recorded; no standing `ROLLBACK_TAG` variable; the `rollback` job exists in the main pipeline as a manual job | runbook, pin file, API reads |
| G9 | **Pre-push live checks, right before the push:** production health `ok`, `connected`, version equals the old main's first 8; `main` protection push No one, merge Maintainers, force-push off; `main` tip equals the expected old main; no running or pending pipeline on `main`; the time is between 06:00 and 06:30; last disk number below the threshold (07J) | health JSON, protection reads |
| G10 | Pre-authorisation received by 01:30, quoted verbatim, not cancelled; chat checked at 05:55 and 06:00 for stop, hold or wait | quoted message |

Any gate not met: **no release**. ORC writes the failed gate in STATE.md and waits for you at 07:30. There is no fix-in-place after 05:50. The post-push checks are not gates (the push has happened): they are the required results in 8.6.

### 8.3 Release 2b (about 07:35, on your typed go)

- Contents: everything not in Release 2a: the tenure migration and code (04E), Fix C and its label (02C), 02E, any Phase I item that missed the cut, stretch items. Candidate S_b = the final proven `next` tip.
- Your message: `go R2b <full sha>` and optionally `writes <list>` (section 8.5). Without `writes`, only the code is released.
- Gates: G1 to G9 as in 8.2 with "S_b" for "S_a" and these additions: **M1** migration up and down tested on a scratch database with data; **M2** the previous release's code (the S_a image tag) runs with the column present; **M3** the deploy script's own pre-migration dump is expected, a read-only `_prisma_migrations` baseline is saved before the push, and the last restore-proven backups are cited (restoring a backup is NOT proven tonight: recorded UNPROVEN); **M4** RECOVERY-RUNBOOK v2 reviewer PASS; **M5** each data step has its APPLY and UNDO hashes recorded. G10 is your typed go.
- Release 2b has **no unattended rollback**. If it fails you are present and decide.

### 8.4 Production data steps (after Release 2b is healthy; on your go)

Order: **06A** Deepak seat, **04F** tenure import (needs 2b live), **05** K04 conversion, **02D** saved-deck tidy (needs 2b live). 06A needs no new code: if 2b is not released you may still approve it. Each step runs only when: its fresh read-only dry run matches the reviewed expectation exactly (same ids, counts and hash); a before-image file is saved; the UNDO was proven on a scratch database and independently reviewed; the SHA-256 of the file in `prod-checks` equals the hash you approved (the wrapper prints the same hash on stderr). Each is verified by a read-only query afterwards and the result is saved. Any mismatch or error: that step stops and waits for you; later steps that depend on it are skipped and named. The "production acceptance deck" (08B) is made only after the last successful write.

### 8.5 The two texts you send

**Release 2a pre-authorisation (copy, edit, send before 01:30):**

> PRE-AUTHORISED R2A. I authorise Codex to release to `main`, between 06:00 and 06:30 IST on Tue 13 Oct 2026, the `next` commit that passes all ten gates G1 to G10 of section 8.2 of the final plan, using the temporary main-protection change and a fast-forward push of that exact commit, restoring protection at once. That commit must contain no database migration and no rewrite of stored data. After that release I authorise Codex, once only, to start the `rollback` job with ROLLBACK_TAG set to the pinned recovery tag in the reviewed RECOVERY-RUNBOOK.md, and only for the triggers listed there. [Strike this sentence if you prefer to decide yourself.] I also authorise Codex to sign in to production as the Codex Chapter Admin account and to generate and download check decks. This does NOT authorise Release 2b, any production data write or any migration. If any gate fails, do nothing and wait for me. A later message from me saying stop, hold or wait cancels this. Written at HH:MM.

**Release 2b go and data steps (at 07:30, after the "Ready R2b" message):**

> go R2b <full sha>. writes: 06A <12 characters>, 04F <12 characters>, 05 <12 characters>, 02D <12 characters> (delete any you do not approve; the hashes are in the Ready message).

### 8.6 Post-release checks (after each release)

Required results, in order. A failure of a SERVICE check (items 1 to 4) may trigger the pinned rollback after Release 2a (section 9). Everything else is a STOP-and-report.

1. `main` protection is back to push No one and read back; `git ls-remote gitlab refs/heads/main` equals the released SHA.
2. Main pipeline: `unit-tests`, `build` (promoted digests equal the `next` digests), `semgrep-sast`, `secret_detection` and `deploy` all success. If `deploy` shows manual (deploy not armed) ORC does not start it: status `PUSHED-NOT-DEPLOYED`, stop and report.
3. Production `GET /api/health` two readings three minutes apart: `ok`, `connected`, version equals the released SHA. **No data write of any kind before this holds.**
4. Service smoke: login page returns 200; Codex Chapter Admin sign-in works; `/kronos/slide-manager` and `/kronos/ppt-builder` return 200.
5. Read-only SQL: active member list compared with the pre-release baseline (no difference); `r2-schedule.sql` sane; audit A1 again; `_prisma_migrations` has no unfinished row (and after 2b exactly the one new migration finished).
6. Disk numbers from the deploy log (07J).
7. After 2a: **08A** production check deck against `EXPECTED-DIFFERENCES.md`: opens without repair; the 2a items. After 2b and the last write: **08B** (item table).

### 8.7 Completion states

STATE.md and the summaries use only these words. A fallback or a skip is never "done".

| Level | States |
|---|---|
| Release | `R1-LIVE`, `R2A-LIVE`, `R2A-NOT-LIVE (gate or reason)`, `R2A-ROLLED-BACK`, `R2B-LIVE`, `R2B-WAITING`, `PUSHED-NOT-DEPLOYED` |
| Item | `LIVE-ACCEPTED` (in production and seen in the 08A or 08B deck), `LIVE-UNCHECKED`, `STAGING-ONLY`, `CUT-UNMET (requirement, why)`, `FALLBACK-UNMET (requirement not met by the slice shipped)` |
| Data step | `DONE (verified)`, `SKIPPED (reason)`, `WAITING (for you)`, `UNDONE` |

Rules: Release 1 stays live if Release 2a fails. A data step is `DONE` only after its read-only verification. The morning summary starts with the list of every item that is not `LIVE-ACCEPTED`.

### 8.8 Morning summary

`MORNING-SUMMARY.md` and the top of STATE.md. Plain English, in this order: every item that is not LIVE-ACCEPTED and why (fallbacks and cuts named as unmet requirements); what is live (full SHA, time, health); item table with PASS or FAIL and links; gates result; data steps with their states; anything that needs your decision now; what to look at in rehearsal; unmatched tenure names; disk numbers; what was NOT verified (including: backup restore, a real rollback, Showrunner/LT login). First version at 07:30, final at 09:15.

## 9. Recovery plan

The file `artifacts\ppt-tuesday-20261013\RECOVERY-RUNBOOK.md` is a Codex task (P02) and must have a fresh reviewer's PASS before Release 1. This section is its specification.

**What the runbook contains, per release (R1, R2a, R2b) and per data write:** the pinned recovery tag and the three image digests; the exact triggers; the exact commands; the migration down script (tested on a scratch database with data); the UNDO scripts with their SHA-256; the verification after recovery; the stop conditions; who may run what; the message to send you.

**Pinned targets.** Recovery tag = the full SHA and 8-character image tag of the `main` tip immediately before the push: Release 1 recovers to `ec3e9d07`; Release 2a recovers to the Release 1 SHA (or `ec3e9d07` if Release 1 did not happen); Release 2b recovers to the Release 2a SHA. Before each push ORC checks that all three images (`app`, `ppt-service`, `worker`) exist in the registry for that tag and records their digests in `recovery-pin-<release>.json`. The `rollback` job is only ever started with `ROLLBACK_TAG` set to that tag. **Never started with an empty tag**: `rollback.sh` then rolls back to the receipt's previous release, which after a failed 2a would remove Release 1 as well. If the job cannot be started with the variable, ORC does not start it and reports.

**Triggers.**

| Trigger | After Release 2a (unattended, once) | After R1 or R2b |
|---|---|---|
| Deploy job failed, production health not ok, `db` not connected, or the served version is neither the old tag nor the candidate | pinned rollback | you decide |
| Deploy job failed but health is ok and the version equals the OLD tag (the deploy script keeps the old containers serving) | no rollback needed: status `R2A-NOT-LIVE`; stop; message | you decide |
| Deploy job succeeded but the served version is not the candidate after the second reading three minutes later | pinned rollback | you decide |
| Health not ok at +5 minutes and at +8 minutes after the deploy job finished | pinned rollback | you decide |
| Service verification failed (login page not 200, Codex sign-in fails, `/kronos/slide-manager` or `/kronos/ppt-builder` not 200) | pinned rollback | you decide |
| Migration failure | cannot happen unattended: 2a has no migration (G2). If `_prisma_migrations` shows a new or unfinished row after 2a, STOP and report | you decide. Inspect read-only first. A failed migration row blocks later deploys until it is resolved. Image rollback does not undo a migration. The tested down script applies only on your go |
| Visual or data defects, a member-list difference, a failed check deck | **no rollback**: list first in the summary, you decide at 07:30 | you decide |

**After a recovery:** health version equals the recovery tag (two readings); main pipeline job result recorded; a check deck generated and opened in PowerPoint; the rehearsal deck is regenerated. If the rollback itself fails: `RECOVERY-FAILED`, stop, message you, do nothing else.

**Honest limits.** A real rollback has never been run on this project (the `rollback` job was never started in pipelines 2288 and 2291), and there is no staging rollback job, so a staging rehearsal is not possible. What is proven instead is in P03 (tool self-tests, the deploy-helper test harness with the pinned-tag path, registry presence, the migration down script on a scratch database). That is why unattended use is limited to Release 2a, once, for service failures only.

## 10. Proof standard

Evidence folder per item: `artifacts\ppt-tuesday-20261013\evidence\<item>\`. Every folder holds `PROOF.md` (what was done at which SHA), the files (PNG, JSON, CSV), and `REVIEW.md` saved by ORC from a fresh read-only reviewer's returned text (first line `VERDICT: PASS`, `FAIL` or `NEEDS-MORE`, then run id, hash and the verbatim text).
- Visible slide change: staging deck generated through the app, downloaded, opened in **native PowerPoint** (`DispatchEx("PowerPoint.Application")`, `Slides(i).Export(png, "PNG", 1600, 900)`), **one PowerPoint driver at a time** (lock file).
- UI change: screenshots in light and dark where the item has both, before Save, after Save, after reload where relevant.
- Logic change: real behaviour through the staging app or API. A mock is never the only proof.
- Staging data is `Test ` records and is removed afterwards. Staging order and settings are restored after the Slide Manager tests.
- Fix C detail: the order differences you will see are pinned in a manifest. The counts "7 definition-order differences", "9 rendered-position differences" and "17 post-move differences" are different observations and are not interchangeable acceptance numbers.

## 11. Tuesday: rehearsal, lock, freeze

Two real runs on the production site, the way the team works (browser, PPT Builder). Open each deck in native PowerPoint on the meeting machine. Budget 45 minutes each. You plus Khushi if free.
- **Rehearsal 1:** Tue 17:30 to 19:00 (before the 20:00 freeze). **Last push for any must-fix found: 19:15** (Codex pushes on your `go <sha>`).
- **Tue 21:30 data lock.** **Tue 21:45 to 22:00** ORC runs the read-only `tue-lock-check.sql`. It must prove, for Kronos and the Wednesday meeting date: a lock job that finished successfully, with the PALMS and SLIPS_AUDIT imports for THIS chapter successful, and the Slips Audit stamp (`rtLock.slipsMeetingDate`) equal to the meeting date. A COMPLETED roster job alone is not a lock. If the proof is missing, you trigger one fetch from the app screen; ORC rechecks by 23:00. No deploy.
- **Rehearsal 2:** Tue 21:45 to 22:45 after the lock. Recovery may still be running until 23:00, so **regenerate both decks after any successful recovery fetch, even if the member list did not change** (R&T values can change independently). Offline copies of both decks on the meeting machine and a second device. Wed 08:00: `r2-active-members.sql` and `r2-schedule.sql`; regenerate if the roster or any R&T value changed.

Check sheet (must pass): M1 to M10 from the 19:15 plan (generation 6 minutes or less and no repair prompt; Jinal on Silver Club; Champions even; Weekly and R&T in seating order, Deepak at his seat once; role slides; Welcome Visitors and President copies equal; Speaker Rotation and Renewals; result panel; no cut-off text; Download link visible) plus:

| Row | Check |
|---|---|
| M11 | Under-photo text: name first, then role or category/company, three lines at most, photo size unchanged |
| M12 | Edit one stat, Saved, regenerate, new value on slide 41, 42 or 44 |
| M13 | Search the deck for `Tbd` and `No Photo`. Only the two Power Slot placeholders may remain once you have entered Deepak and Ronak |
| M14 | Ahmedabad Stats slide: photo does not touch the stat cards |
| M15 | Clubs and Green Smiley: A to Z by name, names only, photos present |
| M16 | Champions in order TYFCB, Referrals, 1-2-1s, Visitors; Visitors title "For Adding Value To The Chapter" |
| M17 | Visitor slides (both): four columns, pages of four, nothing cut off |
| M18 | Ring 6 pt in all four status colours and on No Photo cards; ring, timer and artwork do not touch |
| M19 | Tenure line bottom right of the timer on Weekly and R&T, "N Years In BNI"; none for members under one year or unmatched |
| M20 | Move one slide in Slide Manager, Save, generate: it is in the new place and its number matches |
| M21 | Loader shows stages and percent in the header dialog and Slide Manager; a failure shows a message |
| M22 | Play slides 2 (anthem), 38 (Title Sponsor), 58, 75, 93 (Weekly media) and start one Weekly and one R&T timer |
| M23 | Deepak once at his seat in both sections; next-presenter text correct |
| M24 | Linked copies (President, Visitors, Gold, Silver, Title, VP Report) equal their originals; pairs left unconverted are named |

Decision rule for rows that fail: as in the 19:15 plan (data fix and regenerate; manual PowerPoint edit on the offline copy; late code fix only if it is a must-pass failure, ten lines or fewer with a test, and pushed by 19:15).

## 12. After Wednesday (in order)

1. Security (B01 to B12, B11 PIN before the public R&T page, D09, F05, H07) and the Postgres port B12.
2. Delete the Codex production Chapter Admin account (after Wed 14 Oct, Users page or `DELETE /api/users/{id}`).
3. Loader Level 2 (real per-slide percent) and header resume (add-on b, acceptance A18) after Level 1 has recorded real durations.
4. Slide Manager follow-ups; K03 if not done; Showrunner/LT login check (C02, MR !393).
5. FB-1 follow-ups to !406 (shared lifetime parser, manual import keeps raw data, balanced Champions for designation roles, CI database job). FB-2. FB-3 (do not deactivate a role holder until two reports agree). FB-4 duplicate members. F07 and FB-6 sponsor parser and fetch causes. F11, F08, FP-H-B.
6. Deck robustness: N01, N05, K02, M04, FB-7 deck size and speed (163 MB, 213 s), N03.
7. Traffic Lights depth: F09 Evolution page, E04 to E07.
8. Seating depth: I04 archive inactive members, I02 rest, !390 Add Member decision.
9. Housekeeping: close or rebase old MRs (!373, !374, !348, !318, !309, !390, !393, !402 and the ten old ones), commit the plan files to a docs branch, A04, A05 (backup of `layout_assets` and `ppt_data`), A06, SA-GUARD tests, SA-DOC, staging test accounts, calendar for the GitLab token expiry (11 Nov 2026), a staging rollback job so rollback can be rehearsed, a real disk-check wrapper, extend the K04 converter groups for Silver and VP Report in the repo.
10. UX queue (W1 to W10, J-series rebuild) each through the TDS UI/UX process and your "build" word.
11. Process: one purpose per release where possible; per-SHA go; plans always name the freeze.
12. Pointers so nothing is lost: `2026-10-12-pending-ledger.md`, `2026-10-12-large-items-discussion.md`, `2026-10-07-consolidated-task-list.md`, `inputs\inventory-all.md` (245 items).

## 13. Decisions, defaults and the open questions

**Accepted (your 23:00 message): the 28 doubtful items of v2 stand on their stated defaults**, with these updates:
- Visitors champion title: **title case**, "For Adding Value To The Chapter" (was: your exact lower-case text). Visitor column header: "Invited By".
- Saved deck on/off versus Slide Manager on/off: Slide Manager's own on/off applies when no saved deck is chosen; a chosen saved deck can switch a slide OFF but cannot switch ON a slide that is off in Slide Manager. This is exactly what happens today, so every saved deck keeps the same on/off set. Only the ORDER changes: Slide Manager order wins everywhere (your option a). Default deck and Slide Manager differ in 7 slides today; after Fix C the Slide Manager order wins.
- Tenure: **members under one year show nothing**; one year or more shows completed years only ("1 Year In BNI", "5 Years In BNI"). Never months. Source = the Cumulative Length column. Stored as months (`Member.bniTotalMonths`, optional) so the rule can change later without another import. A snapshot: it does not advance by itself.
- Tenure names: exact match after trimming outer spaces, case kept. Variants such as "Dr.Ronak Patel" or "JINAL SHAH." do not match and are listed, never guessed.
- Post-release deck on production: done by Codex with the Chapter Admin account (08A, 08B).
- A07 free disk: from the deploy job logs (07J), not skipped.
- Overnight rollback: only Release 2a, once, pinned tag (section 9). You may strike the sentence.
- Garba Announcement media: left out until you supply media. Photo ring: 6 pt final, outside the photo in PowerPoint; clearance now measured (04C). Departed role holder row: you remove it at 01:45; if you are asleep it stays.
- Unchanged defaults: E08, F03, G02, L13, P02, G50 (skip or unit tests), !113, !258, !286, !300 (close), A05, MR !393 and C02 (after Wednesday), F09, FB-3, N01 to FB-7 (after Wednesday), K03 and L06 (stretch).

**Three open questions** (none blocks tonight; the default applies if you do not answer):
1. **K04 copies whose layout differs** (expected for the two Visitors copies): convert them anyway after Codex aligns the follower's layout, or leave them unconverted? **Default: leave them unconverted and list them.**
2. **Tenure name variants** ("Dr.Ronak Patel", "JINAL SHAH." and any others in the manifest): approve a mapping to a member id for each, or leave them without tenure? **Default: no tenure for them.** A mapping is by member id, never by guessing.
3. **The rollback sentence in the 2a pre-authorisation:** keep it (Codex may run the pinned rollback once for a service failure, at about 06:30) or strike it (you decide at 07:30)? **Default: keep.**

## 14. Review disposition

Two adversarial reviews (S = Sol 6.1, A = Astra) of v2. Both: NO-GO for the unattended release as written. Result of this rewrite: **accepted everything except what is marked changed or disputed.**

| Finding | Disposition |
|---|---|
| S1 `--timeout` default 900 s; read-only reviewers cannot write; reserve reviewer capacity; ten-call capacity unproven | Accepted. Explicit timeouts, reviewers return text that ORC saves with run id and hash, 8 builders + 2 reviewers, capacity probe (6.1) |
| S2 / A1 G2 names jobs that do not exist on `next`; no deployment-armed check; G8 mixes before and after | Accepted. G3 lists the real jobs and the MR-pipeline and local evidence; G7 proves the deploy arm; G9 is pre-push only, protection and pipeline results are post-push checks (8.6). **Changed:** the CI file is not edited tonight (a CI change would need its own proof and breaks "no new CI work"); the gate and the controller are changed instead |
| S3 controller hard-codes `ff7eb9bb` | Accepted. Lane K adapts it (old main, `next` ahead, job set, authorisation kinds); independent review before Release 1 (P01) |
| S4 / A2 recovery misses wrong-version and migration cases; rollback default picks the wrong release | Accepted. Pinned tags and digests, trigger table, migration state read, down scripts (section 9). **Changed:** migrations only in Release 2b with you present, so no unattended migration recovery exists |
| S5 / A4 schedule underbudgets integration; lane estimates | Accepted. 04:15 proof-complete, reserved revert window, cut order adopted (6.3), staging target 03:45. The 7 to 12 and 9 to 16 lane-hour estimates are acknowledged: loader and Fix C may end as UNMET fallbacks and are recorded as such |
| S6 / A5 ownership gaps (tenure files, directory overlap, shared worktree, staging) | Accepted. Exact files, three hand-overs, separate worktrees for B1 and B2, quiescence rule, staging lease (6.3, 6.4) |
| S7 / A6 Fix C needs a membership and numbering contract; label belongs to Fix C | Accepted. Contract and decision table first, revision-aware cache, old jobs cannot overwrite, pinned manifest, before-images, label moved into Fix C |
| S8 Fix A leaves a lost-update path | Accepted. 02E transactional save with revision check. **Changed:** if it cannot be built, the limit is written explicitly (permitted by the reviewer) |
| S9 / A9 tenure manifest; months label; singular forms | Accepted. Manifest, refuse-on-change APPLY and UNDO, parser covers year(s) and month(s). Months removed: you answered "hide under one year" |
| S10 / A8 K04 SQL, UNDO, groups, layout differences | Accepted. Fresh capture, SQL equals converter, descendant and concurrency refusal tests, propagation test, Silver and VP Report coverage, layout differences listed. The Monday K04 material is not reused as proof |
| S11 Deepak diagnosis | Accepted. Order ids and hashes bound; deck proof in both sections. Also (A11) **changed:** 06A needs no new code and may run on your go even if 2b is not released |
| S12 ring already touches the timer | Accepted. 6 pt kept; clearance measured; photo geometry unchanged; four colours, both families, No Photo rectangles |
| S13 / A10 proof gaps (Green Smiley, visitors, !404 mocks, loader A18, clubs, loader deck type) | Accepted. Green Smiley added to 04A; visitor save and reload; N5 mandatory; A18 removed (A1 to A17); loader deck type proven by the downloaded deck's content |
| S14 / A3 / A7 authorisation, completion states, production proof timing, disk check | Accepted. One receipt deadline (01:30), explicit states, `run-write.bat` exists, named secret file authorised, acceptance deck after the last write, disk numbers from deploy logs. **Disputed in part:** a backup restore cannot be proven tonight (recorded UNPROVEN; the deploy dump, the 12 Oct restore-proven backups and the tested down script are cited) |
| A11 scope reductions, A07, Showrunner/LT login, lock check, rehearsal timing | Accepted: lock check proves right chapter and report types; rehearsal regenerated after recovery. **Disputed in part:** the Showrunner/LT login test stays after Wednesday (the Codex account is a Chapter Admin) and is listed as not verified |
| "Everything live by 09:00 is not defensible" (both) | **Disputed as a promise, accepted as a risk:** 09:00 stays your target; the staging-first order, cut order and completion states make a shortfall explicit |
| Recommended cut order (both) | Accepted: stretch, optional seating, loader to L0, K04 and saved-deck tidy, tenure, visitors, Fix C. Kept first: !404, Fix A+B, clubs/champions/Green Smiley, ring |
