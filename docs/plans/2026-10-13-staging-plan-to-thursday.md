# Plan to Thursday: today's finish, then three pathways for Wed–Thu

Written Tue 13 Oct 2026, 15:12 IST. For the owner (Sasha) and Khushi. All times IST.

**Who does what:** builders are **Codex only** (no Claude building lanes). Today the owner and Khushi close what is already under way. From Wednesday, Khushi runs the work (with Codex) from the pathway the owner picks.

**Base for "correct":** the V1 deck already sent to the client (`main-with-years.pptx`, 280 slides). Comparison: `artifacts/ppt-tuesday-20261013/RECONCILIATION-V1-20261013.md`.

**Out of scope until the owner says otherwise:** design and rebuild work (UX, J-series, themes), vouchers/buying/signup/payment, and the BNI visitor report import (visitors stay typed by hand).

---

## 1. Today, Tue 13 Oct: finish what is already under way (owner + Khushi)

Freeze: no production deploy after **20:00**. R&T lock runs at **21:30**.

| # | Time | Step | Who | Done when |
|---|---|---|---|---|
| 1 | 15:30 | Stand down the Claude lane session (gogreen-ed). Close !422 (countdown tidy, not needed). Leave !420 open until step 4. | Owner | Lane says "stopped"; !422 closed |
| 2 | 15:30 | Merge **!421** (524 fix; pipeline 2326 green, mergeable) into `next`. Then **wait** for that one `next` pipeline to finish and deploy to staging. Merge nothing else meanwhile, because a second merge cancels the deploy. | Khushi | `staging…/api/health` shows the new `next` SHA |
| 3 | ~16:00 | Generate **one** Kronos deck on staging for 14 Oct. Open it in **PowerPoint**, not a viewer, and check it against the V1 checklist (section 4). Save screenshots of every row to a folder. | Khushi | Every row PASS or a named defect |
| 4 | ~16:45 | Tenure look: compare the staging deck's "N Years In BNI" (Khushi's !423) with the approved mock-up `claude-lane/E2/mockup/A-centred-closeups.png` (!420). Owner picks one. Default: keep !423 and close !420. | Owner | Decision written in the MR |
| 5 | ~17:00 | **Release `next` to production** on the owner's `go <sha>`. Steps: main protection to Maintainers, fast-forward `main` to the exact SHA, confirm with `git ls-remote`, protection back to No one, watch the deploy, check `bni…/api/health` shows the SHA. Rollback: CI rollback job with `ROLLBACK_TAG=ec3e9d07`. This replaces Release A (5eee9b8d) and adds tenure, Deepak's photo and the 524 fix. | Codex on the owner's go (or the owner) | Prod health = SHA |
| 6 | ~17:20 | Production tenure import: APPLY the reviewed script (SHA-256 starts `7704919c`, aborts on any id mismatch). | Codex on the owner's go (or the owner via `run-write.bat`) | Read-back count matches the dry run |
| 7 | ~17:20 | Production data in the app: Deepak Dholakia's photo, category and company. Dr. Ronak Patel's category. Fix the typos "Edu co-oridnator", "Mentot Coordinator", "Shreeji Dentail Clinic". Fill the 11 Nov Speaker Rotation slot if known. If Silver Club still shows company names in step 3, set the role's "Fields under each photo" to name only. | Owner | Values saved |
| 8 | ~17:40 | Generate the **production** deck. Run the same V1 checklist in PowerPoint. Keep an offline copy. | Khushi | Checklist PASS; copy saved |
| 9 | 21:45 | R&T lock check: job history shows a COMPLETED fetch after 21:30. If none, trigger one fetch from the app screen and recheck by 23:00. No deploy. | Owner (read-only query) | COMPLETED row seen |

**If step 3 fails**, fix only what blocks the meeting (timer, tenure, photos, seating). Anything else waits. The fallback is the V1 deck the client already has.

**After the 21:30 lock (Tue ~22:00, or Wed early morning):** regenerate the production deck. The 17:40 copy and the V1 deck both carry **pre-lock** R&T numbers (1-2-1s, Referrals, CEUs), so they are only a fallback. Check the R&T numbers changed, then re-add anything that was added by hand to V1 and is not in the app. No merges or deploys to production until the meeting is over.

---

## 2. Wed 14 (after the meeting) and Thu 15: three pathways (Khushi + Codex)

About 1.5 working days. Realistically **one full pathway plus the top of a second**. The owner picks the order. Everything goes to `next` and staging first, with staging proof. Production release on the owner's go (proposed Thu evening or Fri).

### Pathway A: Meeting flow and PPT (recommended first)
What the chapter sees every week.

| ID | Item | Size |
|---|---|---|
| Fix C | Slide Manager order becomes the deck order; slide numbers update on move | M |
| HDR-403 | Header "Download PPT" shows for LT members but the server refuses them (403). Make the rule match. | S |
| K04 | Convert existing production slide copies (President x10, Visitors, sponsors) so they follow the original. Dry run first, undo ready. | M (prod write) |
| !404 / FB-2 | Assignments: departed role holder no longer blocks the page; role and sponsor slides use ACTIVE members only | M |
| FP-H-C | Club slides use ACTIVE members only | S |
| R&T tenure | Only if tenure is missing on R&T in the staging deck | S |
| K03 | Slide Manager shows the linked role for custom slides (redo of stale !373) | S |
| L1 | Loader Level 1: real progress stages on all four generate screens | M |
| N05 | Guard tests: text never cut; Speaker Rotation over 4 dates and stats over 4 not silently dropped | M |
| K02 | PowerPoint embed slides: force .pptx, no dead button | M |
| FB-7 | Deck size and speed: measure first (163 MB, ~3.5 min), then decide | S to measure |

### Pathway B: Correct data reaching the deck
Stops wrong numbers and wrong people on slides.

| ID | Item | Size |
|---|---|---|
| F07 + FB-6 | Sponsor import fails daily ("No recognized sponsor groups"); fix the parser so lifetime counts refresh. **Needs one saved Sponsor Report page from the owner.** | M |
| FB-3 | Never deactivate a role holder unless two BNI reports agree; notify the owner | M |
| FB-4 | Duplicate members (Jinal has two records): stop the matcher keeping the wrong one; merge into the active record | M |
| FB-1 | Shared lifetime parser (repairs junk values), balanced Champions pages for role slides | M |
| FP-H-B + F08 | Manual PALMS/Excel upload must not wipe lifetime totals; header-row bug | M |
| F11 | Strict date parsing in imports and the deck cutoff | M |
| I04 | Hide inactive members now, archive after 30 days, never hard-delete | L |
| !348 | Worker retry after rejected submissions (redo by hand; touches the R&T lock file, so not near a Tuesday) | M |

### Pathway C: Security and housekeeping
Postponed from before Wednesday by the owner's decision.

| ID | Item | Size |
|---|---|---|
| B11 | Public PIN pages: server-side check, hashed PIN, rate limit | M |
| B12 | Postgres port open to the network; bind to localhost | S |
| B10 | Zoho credentials in compose files; move to env and rotate (owner rotates) | M |
| B01, B05–B07, I03, H07 | Live isolation checks (two chapters, revoked user); block SVG uploads | M |
| !402 + CI | Flaky tests (5 s timeouts under load); cancel outdated pipelines | S |
| Ops | Delete the Codex prod test account; delete staging Codex test accounts; close stale MRs (!403, !405, !318, !286, !300, !258, !113, !416, !420/!422 if not done); fix the wrong rollback text in DEPLOYMENT.md; commit the plan files to a docs branch | S |

**Not in any pathway (need an owner answer first):** N03 central Global/India stats, M10 public R&T page (needs B11), D-series billing, E06/E07 history depth, C02/C03 Showrunner rights, H05 photo removal rule, F09 Evolution page, L13 Success Story wording.

---

### Owner answers (13 Oct ~15:50)
- Public R&T page (M10, with the server PIN check B11) is **in by Thursday**, as its own lane. The other large items (I04, B08, D07, N03, C02/C03, E07) start Friday.
- R&T page uploads are the app's own deck (like V1) with the user's edits: **yes**.
- Admins still see the chapter PIN on Traffic Lights: **yes** (store it encrypted, not one-way hashed).
- Add Member by hand before BNI lists them (!390): **yes**, with automatic linking when BNI later lists the exact name.
- Members may delete their photo: **no**, they can only replace it (H05).
- Sponsor report setup: BNI Connect > Reports > Chapter > Sponsor Report, Kronos, **Start 01/01/2000, End today**, View on screen. The layout is grouped rows: a sponsor row with the total, then one row per sponsored member (other chapters included), with dates as dd/mm/yy. Waiting on the saved page or Excel export for the parser fix.
- Proof: every MR needs automatic proof (lane) **and** manual proof (Khushi's screenshots) on the same SHA.

### Findings 13 Oct 16:00–16:30 (read-only)
- **R&T timers:** all production decks today (12:10, 15:34, 15:35, 15:59) have the timer on every R&T member slide. The owner confirmed they play on Windows and not on Linux, so this is a LibreOffice viewer limit, not a deck bug. **Deck checks must be done in Windows PowerPoint.**
- **Removed members come back:** the PALMS import marks every member in BNI's PALMS report ACTIVE (`submit/route.ts`, roster block). BNI still lists Manish Desai, Mani Gupta and Sanjeev Shroff, so every fetch re-activates them (seen in the 15:34/15:35 decks; gone again by 15:59). Re-check after the 21:30 lock fetch, before the final deck. Lane 5 fix: a "removed by admin" flag that the import respects (pairs with FB-3).
- **Sponsor report:** the fetch works (476,760 bytes of real sponsor content on every run today). The production reader **succeeds** on the owner's browser copy (`artifacts/inputs/sponsor-report.html`: 149 sponsors, 537 rows). So the production download differs from the browser copy in a way the reader rejects ("No recognized sponsor groups"). Only a hash of the download is stored, not the page. Lane 5: (1) save the next downloaded sponsor page (or its first part) on failure, (2) run the reader on it, (3) fix, (4) change the start date from 01/01/2010 to 01/01/2000.

## 3. Rules for Wed–Thu (lessons from Mon–Tue)

1. **One `next` pipeline at a time.** Merge, wait for the deploy to staging, then merge the next MR. Batch merges cancelled deploys on Tuesday.
2. **Review before merge.** Every MR gets a second reviewer (a different agent or person) before it goes into `next`. No self-merge within minutes of opening (!423 was merged 20 minutes after opening, with no review).
3. **Proof means pictures.** A PASS needs a staging deck opened in PowerPoint plus screenshots, or screen recordings for app changes. "Tests pass" alone is not a PASS.
4. **Production only on the owner's go**, per SHA for releases and per script for data writes. A question is not a go.
5. **One builder per file.** Before starting, Khushi lists the files each Codex task will touch. Two tasks never touch the same file at once (hot files: `slide-manager/page.tsx`, `auto-generate/route.ts`, `rules-based.ts`, `templates_weekly.py`, the import route).
6. **Worker and import changes never ship on a Tuesday** (the 21:30 lock runs from them).

---

## 4. V1 checklist (for today's steps 3 and 8)

| Check | Expect |
|---|---|
| Timer on every Weekly (30 s) and R&T (15 s) member slide | 87 + 87; same place as V1; countdown runs in Slide Show (F5) |
| "N Years In BNI" | Big red number, grey words, right of the timer. None for under 1 year. Weekly: about 70 of 87. R&T: present (new; V1 had none) |
| Deepak Dholakia | Photo, not "No Photo"; seat 15 order (after Tejas Shah) |
| Photo ring | Thinner than V1 (6 pt instead of 12 pt), colour visible |
| Welcome Visitors (2 slides) | Name, Company Name, Category, Invited By; nothing cut off |
| Silver Club | Jinal present; A→Z; photos with names only (no company) |
| Champions | Most Visitors pages evenly split, same photo size |
| Speaker Rotation | Present, right dates |
| Secretary/Treasurer renewals | Two boxes, no overlap |
| Search the deck for "Tbd" and "No Photo" | None, except Power Slot placeholders |
| Videos and embedded decks | Gold/Silver sponsor and KFL videos play (V1 slides 148, 162, 164, 257, 268); Networking Education and the two Feature Presentations launch (V1 slides 46, 158, 160). Missing ones are uploaded in the app or switched off |
| Slide count | Close to V1 (280); explain any difference |
