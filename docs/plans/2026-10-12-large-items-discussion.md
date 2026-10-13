# Large items: what cannot safely land before Wednesday (discussion list)

Written Mon 12 Oct 2026, 22:10 IST (PowerShell clock). For the owner. Plain English. All times IST.
Read-only analysis. Nothing was built, merged, pushed or run on production. One `git fetch gitlab` was done. Code facts come from commit `ec3e9d07` (= `main` = `next` = production).

## 0. The short version

- Your decisions of tonight (about 22:15) move a lot of code into Tuesday: five display changes, the loader, Slide Manager fixes A, B and C, the K04 copy conversion and !404.
- Before this, the plan allowed exactly one code change (!404). Now there are about ten. All of them ride in the same `next` to `main` push.
- Six of the moved items are large or risky. They are in section 2. Two of them (full tenure report, full Fix C) do not fit in the time left. Each has a smaller slice that does.
- Section 3 lists the large items that really cannot be done before Wednesday. For all of them the meeting works without the item. Where Wednesday could show wrong data, the table says so.
- Section 4 is the capacity check. Short answer: the core set fits only with four Codex lanes. Everything as moved does not fit.
- Section 5 lists smaller items that can be done before Wednesday and are not yet in any plan. The most useful one takes five minutes: ask production whether Kronos has a default saved deck.

How to read sizes: S = under 2 hours. M = under 1 day. L = more than 1 day. "Lane-hour" = one Codex lane working for one hour, including tests, CI wait and staging proof. All estimates are mine. Nothing was measured.

Impact words used below: **none** (Wednesday looks the same), **cosmetic** (looks different, nothing wrong), **admin effort** (someone does extra manual work), **wrong data on slides** (a slide could print something false).

## 1. Rules applied (your decisions)

| Rule | Effect on this list |
|---|---|
| Skip UX and REBUILD, except the items you moved in | W5-B/C/D, T3 to T8, J-series and others stay out. Listed in section 6 for completeness |
| Skip vouchers, buying, signup, payment | D01 to D10 and F06 are not listed |
| Skip the Visitor report import | X-VISITOR not listed. Visitors are typed by hand |
| Security fixes after Wednesday | B01 to B12 (including the B08 audit log), D09, F05, H07 are not listed |
| Departed role holder: no successor | The row is removed or left. Role stays vacant. See question 7 |
| 45 blank lifetime counts: probably really 0 | No data fix. The A2 audit still looks for junk values |
| You supply Deepak and Ronak profile data and Gold and Silver sponsor videos | Owner dependencies. Deadline suggested in section 5 |
| Release: Codex proves on staging, then pushes on your explicit "go" (10 to 15 min) | Changes the earlier plan, where only you pushed. Section 4 suggests two releases |

## 2. Moved before Wednesday, but large or risky

These are your decisions. They are here because each one needs a second look before Tue 20:00.

| ID | Area | What it is | Size and risk | Why it is risky before Tue 20:00 | If it slips, Wednesday has | Smaller safe slice |
|---|---|---|---|---|---|---|
| CX-4 | PPT slides + data feed | Years of membership next to the countdown on Weekly and R&T cards (completed years only, hide under 1 year). Your plan used a new BNI report, "Length of Membership" | L, 18 to 30 lane-hours. HIGH | (1) A new BNI scraper needs a saved sample of the report page. None exists. The sponsor and visitor fetches already fail daily. (2) Needs a database change. (3) Touches the worker report download (1,465 lines), job processor (870), scheduler (419) and the import route (1,440). Those files run the Tue 21:30 R&T lock. (4) Changes 87 Weekly and 87 R&T cards, the busiest slides. (5) "Normalised exact" name matching is not defined against the exact-match rule. (6) Staging proof needs a live BNI Connect login | **Cosmetic.** No years shown. Nothing wrong printed | Show years from the join date we already store (`MemberProfile.joinDate`, filled by the BNI Training report fetch, else `Member.joinDate`). No migration, no new fetch. 4 to 7 lane-hours. Caveat: it is the chapter join date, not the BNI total. Members who transferred in show fewer years. A wrong date format could be off by a year. Run a read-only count of ACTIVE members with a real join date first. This also settles L05 (joining year) |
| Fix C | Slide Manager + PPT generation | Deck generation and the "Slide N" numbers follow the live Slide Manager order, not the saved deck | M, 9 to 16 lane-hours. MED-HIGH | Changes how every deck is ordered. On staging the default saved deck and the Slide Manager order already differ in 7 slides. We do not know if production has a default deck (K01). If it does, Wednesday's deck order changes from the verified 17:58 deck. Touches the deck entry point (`auto-generate/route.ts`, 875 lines). The section re-flatten rewrites the saved order on every drag | **Admin effort.** Team picks "Current slide order" and reloads after Save (workaround, no code) | Ship Fix A and B (stale screen, drag off-by-one: UI only, no deck change). Add "C-lite" (2 to 3 lane-hours): fix the wrong tooltip "save the slide order to update", and dim the numbers with "out of date, generate to refresh". First run the read-only default-deck check. Generation change goes after Wednesday, or Tuesday only if the check says there is no default deck |
| K04 | PPT slides + Slide Manager | Convert the existing production slide copies (8 President, 1 Visitors) so they follow the original | L, 5 to 9 lane-hours. HIGH | A production data write. It was reverted once before. Production changed at 15:31 (new President Announcement copy), so the staging proof is stale. The tool already has dry-run, apply with backup, and rollback. Who runs a production write is still open (the 12 Oct rule said owner only) | **Admin effort.** Type each edit into every copy. Copies are identical today. A5 audit is the check | Run the dry-run report on production tonight (read-only). Convert last, after the final code release, in one batch, only the pairs the report calls identical, undo rehearsed. Leave any pair that differs |
| L1 | PPT generation (Slide Manager, Showrunner, header, PPT Builder) | Real progress bar and plain stages instead of "Rendering" and a fake 40/60/85 bar | M, 7 to 12 lane-hours. LOW-MED | One shared hook feeds four screens. About 11 files, 750 lines. Five existing tests mock the progress object. No deck bytes change, so it cannot change a slide | **Cosmetic / admin effort.** People watch "Rendering" for about 3.5 min. The header dialog shows no error when generation fails (defect D-1) | L0 (about 40 lines): remove the fake bar, show elapsed time, show errors in the header dialog. Use it if L1 is not proven by Tue 13:00 |
| CX-5 | PPT slides + Slide Manager | Visitor slide with 4 columns (Name, Company, Category, Invited By), up to 4 per page | M, 5 to 9 lane-hours. MED | Changes the visitor list editor the team uses Tuesday. 10 visitors become 3 pages, not 2. The slide count and the "Slide N" labels change. Existing visitors have no company or category. Welcome Visitors 2 is a copy, so K04 must wait for it | **Cosmetic.** Today's 3-column slide works | Build it so that if no visitor has company or category filled in, the slide renders exactly like today. Then nothing changes on Wednesday until the team types the new fields |
| CX-3 | PPT slides (Weekly, R&T) | Photo frame from 12 pt to 3 pt. Move two orange artwork pieces 0.23 in right | M, 3 to 6 lane-hours. MED | The frame is one constant (`templates_weekly.py`). But geometry and keep-out checks must be redone. The artwork lives in chapter layout data, so moving it is a production data edit. On 7 Oct you asked for thicker, more visible frames (M05). The frame colour is the status signal | **Cosmetic.** Current frames print as built | Change the constant only, after a native PowerPoint check on 5 cards in all status colours. Skip the artwork move unless it is clearly needed. Confirm you still want 3 pt (question 5) |

## 3. Large items that cannot be done before Wednesday

Grouped by area. Every item here is also required work. It is only a question of when.

### 3.1 Traffic Lights

No large Traffic Lights code change touches Wednesday. Wednesday's scores depend on the fetches (see 3.6).

| ID | What it is | Size | Why not before Wed | Wednesday without it | Safe smaller slice |
|---|---|---|---|---|---|
| F09 | Evolution page: fix averages, October row, fee colours, preview months, merge the two Jinal records | L | Fee colours need a stored fee for each month (new data in the database). Today a fee change re-scores every month. Two requirements are unclear: the October row and the preview months. The deck does not read this page | **None** for the deck. Admins may see odd averages on the page | You answer the two open questions. Read-only check for stored zero rows before a member joined. No code |
| E07 (with E06) | Make score history complete for every chapter. Fetch 12 months for new chapters | L (E06 is M) | Needs your decision E08 first: where join dates come from. Changes scoring and worker backfill. 12 months doubles fetch time and rate-limit exposure | **None** for Kronos | You decide E08 in one sentence. The Kronos Feb to Apr backfill stays your own data decision |

### 3.2 Seating

No large seating code touches Wednesday. The seating risks are data: inactive members still seated, and Deepak appended at the end.

| ID | What it is | Size | Why not before Wed | Wednesday without it | Safe smaller slice |
|---|---|---|---|---|---|
| I04 | Hide inactive members now, archive after 30 days, never hard-delete | L, MED | Database change (inactive-since and archived-at on Member). A daily sweep job in the worker. Changes to the BNI import route and the member list. Waiting members must never be archived | **None.** Decks, seating and Evolution already ignore inactive members. They still show in admin lists | Audit A4 (planned) shows inactive members who are seated. You clear those seats. No code |
| I02 (rest) | Members not yet in BNI: 45-day prompt, auto-link by exact name, Needs-review list, Add Member dialog (!390) | M | A new flow, plus your decision on !390 (the project rule says no manual member controls unless asked). BNI now lists Deepak, so there is no urgency | **Admin effort.** Deepak and Dr. Ronak Patel show "Tbd" and "No Photo" on slides 137, 144, 243, 250 until you fill their profiles | Your planned steps: fill both profiles, seat Deepak at the first free seat. Do not use Shuffle |

### 3.3 Assignments

| ID | What it is | Size | Why not before Wed | Wednesday without it | Safe smaller slice |
|---|---|---|---|---|---|
| FB-2 | After !404: show an "Inactive in BNI" tag. Role slide, sponsor slides and slide numbering use the same ACTIVE rule as the other generators | M, LOW | The slide part changes deck generation (`designation-core.mjs`, `slide-numbering.ts`). The final plan allows no deck-generation code beyond what you listed. It must follow the !404 proof | **Wrong data on slides**, only if a departed person still holds a role. Today there is one holder. Removing the row and checking the slide in rehearsal (M5) covers it | A small filter in the role slide code (S) only if rehearsal 1 finds a departed name on a role slide. See section 5 |
| FB-3 | Do not mark a role holder inactive until two BNI reports agree. Tell you | M, MED | Edits the member import route (1,440 lines), beside the R&T lock path. A wrong rule could block real departures or let a bad list through. The alert rules are not defined | **Admin effort.** With !404 the Assignments page no longer blocks. But a role can still go vacant silently | Audit A1 at Tue 09:00, Tue 18:00 and Wed 08:00 (planned) finds any new departed holder |
| C02 | Showrunner gets the same presentation rights as Chapter Admin | M, MED | A permission change. Your reading of it is still "to confirm". A wrong grant or a lock-out near a meeting is costly | **None**, if today's Showrunner rights are enough (read, edit and generate deck, edit seating) | The Showrunner signs in once on Tuesday and generates a deck. Read-only test |

### 3.4 PPT generation and slides

| ID | What it is | Size | Why not before Wed | Wednesday without it | Safe smaller slice |
|---|---|---|---|---|---|
| FB-7 | Deck size and speed: 163 MB and 213 s | L | The cause is not proven. Fixes (compress media, cache) change the bytes of every deck | **Admin effort.** A 3.5 minute wait and a 163 MB download. Rehearsal row M1 caps the wait at 6 min | Measure only: read the ppt-service log lines (`render_started`, `render_finished`, `package_started`) on staging. L1 makes the wait readable |
| N03 | Stats and Education: Global and India numbers entered once centrally, with a chapter override | L, MED | Database change (one shared set plus a stored override). The entry screen is UX and skipped | **Admin effort.** Hand-edit slides 41, 42 and 44. That works today. Check it in rehearsal row M12 | None needed |
| N01 | Every failure path skips the bad slide with a plain warning that names the report cutoff | M, MED | Missing-media skips work today. A crashed slide still fails the whole deck with "generation failed". That path is only proven on a staging fixture. Changes the job model | **Admin effort.** If one slide crashes there is no deck. Fall back to rehearsal deck 1 plus manual edits | Rehearsal 2 and the Wed 08:00 regenerate catch it. Keep offline copies |
| N05 | Text is never silently cut. Title case. 0.1 in gaps | M, MED | Touches every template. Three guard tests are not on main. Silent limits exist: Speaker Rotation keeps 4 slots, stats keep 4 | **None** while there are 4 or fewer Speaker Rotation dates and 4 or fewer stats (today: 4 dates) | You confirm the counts. Retitle slides 153 and 160 in Slide Manager if you want |
| K02 | PowerPoint embed slides: force the .pptx extension, no silent dead button, ZIP test | M, MED | Changes the upload code and the ZIP builder (deck bytes) | **Admin effort.** Slide 161 reads "No presentation uploaded" until media is supplied. Embeds on slides 47 and 159 work today | Rehearsal: click slides 47 and 159 and confirm they launch |
| M04 | Photo-made product video uses the layout background colour | M, MED | The cache format must change. That forces a re-encode of all intro media and a longer render than 213 s. "Styling" beyond colour is undefined | **Cosmetic.** Padding colour only | None. Do it after FB-7 |
| M10 | Public R&T page: PIN, upload deck, swap numbers, download | L | Needs the PIN security fix B11 first (security, after Wed), the swap engine, your sample deck, and a proven 21:30 lock | **None.** R&T runs as it does today | The lock check F01 on Tue 21:45 |

### 3.5 Slide Manager

| ID | What it is | Size | Why not before Wed | Wednesday without it | Safe smaller slice |
|---|---|---|---|---|---|
| K03 | Show the linked role for custom slides (wrong "no role linked" status) | S, MED | MR !373 no longer merges. 16 files. It overlaps Fix A, K04 and !404 files | **Cosmetic.** The status is wrong, the deck is not | Redo only the small status fix after Fix A and !404 are on `next` |
| Fix A-extra | One request that saves section and order together and checks the section | M | Changes the reorder API and stored data. Fix A already removes what you see | **None** | Fix A and B only |
| Fix C part 2 | Group and flatten by the chapter's own section order. Section reorder renumbers slides | M | Rewrites stored order on every drag. Changes deck order | **Admin effort.** "Slide N" labels can run backwards down the page | Workaround and C-lite (section 2) |

### 3.6 Data feeds (what the deck reads)

| ID | What it is | Size | Why not before Wed | Wednesday without it | Safe smaller slice |
|---|---|---|---|---|---|
| F07 + FB-6 | Sponsor import: fix the parser so sponsor points and lifetime counts refresh. Give failing fetches a real cause | M + L, MED | Needs a saved real Sponsor Report page from someone with a BNI Connect login. The parser guesses BNI markup. The same import route is on the lock path. Today the sponsor fetch fails daily ("No recognized sponsor groups in the report"). The visitor fetch fails too ("Could not select BNI Connect chapter") | **Wrong data on slides, small risk.** Sponsor points stay 0. Club slides use carried-forward lifetime values. A member who just crossed a tier may be missing. You said blanks are probably 0, so expect none | Read-only log read (PL-21). FB-8: compare the BNI Connect total with the worker report. You send one saved sponsor page with names scrubbed |
| F11 | Strict date parsing in imports and the deck cutoff | M, MED | Touches the import route, the HTML parser and the cutoff code | **None / cosmetic.** A wrong month only if BNI sends an impossible date | None |
| F02 + MR!348 | Worker follow-ups: next-run ramp, lock status line, retry after rejected submits | M each. !348 is HIGH | Same files as the Tue 21:30 R&T lock (`processor.ts`, `scheduler.ts`, `rt-lock.ts`). `main` changed `processor.ts` by +206/-22 since !348 was written, so it must be redone by hand | **None**, if the lock works | F01 check: Tue 21:45 to 22:00 run the job-history query and look for a COMPLETED fetch after 21:30 |
| E04 | Make report fetching faster | L | Measure first. Parallel months raise rate-limit exposure. Worker change near the lock | **None.** Fetch is slower, nothing else | None |
| FB-4 | Stop duplicate members and merge them (Jinal has two records; the matcher keeps the last of two same-name rows) | M, MED | A merge changes records that seats, roles and scores point to. No merge before Wed | **Wrong data on slides**, only if the old Jinal record holds the data. A3 audit shows which | A3 audit (planned). You make sure the ACTIVE record holds the October row, roles and seat |
| FB-1 | Follow-up to !406: shared lifetime parser (repair junk values), manual import keeps raw data, balanced Champions pages for designation roles, CI database job | L, MED | Four parts. The CI job edits `.gitlab-ci.yml`, which is on the deploy path | **Wrong data on slides** only for junk lifetime values. A2 audit finds them. Blanks are probably 0 | A2 audit. Guarded SQL for 5 members at most |
| FP-H-B + F08 | Manual PALMS or PDF upload keeps lifetime totals. Excel header-row bug | M | Today a manual upload wipes lifetime totals for that month (data loss). Rule D6 forbids manual upload for 2026-10 | **None**, if the rule holds | The rule. Do not upload by hand |
| H05 | Photos and logos are replaced, never removed | M, MED | Your W8 decision and the code disagree (code allows clearing). Needs your decision and a database check constraint | **Wrong data on slides**, only if a member clears a photo ("No Photo" prints) | Your decision. No code |

## 4. Capacity check

Question: can everything now marked BEFORE-WED be done in about 21 working hours with Codex lanes in parallel?

### 4.1 What is marked BEFORE-WED now

- The original 39 items are mostly not code. Only !404 (K07) is code. The other 38 are owner data steps, read-only checks, rehearsal rows and process items.
- Newly moved by you: CX-1 to CX-5, L1, Fix A, Fix B, Fix C, K04 conversion.
- Owner time on Tuesday is about 9 to 11 hours. Rehearsal 1 (17:30 to 19:00) and rehearsal 2 (21:45 to 22:45) are fixed. You also give GO decisions and run data steps.

### 4.2 Estimate

| Item | Lane-hours (low to high) | Notes |
|---|---|---|
| K07 / !404 plus S1 to S3 and tests | 4 to 7 | Hard gate Tue 12:00 |
| Fix A | 3 to 5 | Spec says about half a day |
| Fix B | 1 to 2 | Ships with A |
| CX-1 Clubs A to Z, names only (with FP-H-C) | 2 to 4 | One sort and one filter, same code block |
| CX-2 Champions order and Visitors title | 1.5 to 3 | |
| CX-3 Frame 3 pt | 3 to 6 | Visual proof in PowerPoint |
| CX-5 Visitor slide, with fallback | 5 to 9 | |
| L1 loader, core only | 7 to 12 | Spec: about 1 day build plus half a day staging |
| K04 conversion | 5 to 9 | Needs a fresh capture and an undo test |
| Codex overhead: audits A1 to A6, fetch log read, OWNER-STEPS, closing MRs | 5 to 7 | |
| **Core set** | **36.5 to 64** | |
| Fix C, full | 9 to 16 | |
| CX-4 tenure, full (new report) | 18 to 30 | |
| **Everything as moved** | **63.5 to 110** | |
| Core set plus the two slices (C-lite 2 to 3, tenure from join date 4 to 7) | 42.5 to 74 | |

Calibration: !406 (three fixes, 16 files, +1,154 lines) took about 1.6 hours from your request (15:37) to merge on `next` (17:12). But two of its three parts were already built as !403 and !405. New work with a deck proof will be slower.

### 4.3 Supply

- About 21 working hours left. Three lanes is 63 lane-hours. Four lanes is 84.
- Count about 70 percent as usable. Reasons: one CI runner (about 10 min per pipeline, plus a known flaky voucher test), one staging server (`next`), and shared hot files (Slide Manager `page.tsx` 1,601 lines, `auto-generate/route.ts` 875, `rules-based.ts` 713, the import route 1,440).
- Usable: about 44 lane-hours with three lanes, about 59 with four.
- Everything must be merged to `next` and proven before the rehearsal deck is built. Rehearsal 1 starts at 17:30. So the real build window ends Tue 14:30 to 15:30, not 20:00.

### 4.4 Verdict

| Scenario | Demand | Fits? |
|---|---|---|
| Everything as moved | 64 to 110 lane-hours | **No.** Not with three lanes. Not with four except at the very low end |
| Core set only | 37 to 64 | Four lanes: yes unless estimates land in the top third. Three lanes: only near the low end |
| Core set plus the two slices | 43 to 74 | Four lanes: borderline. Three lanes: no |

Highest risk to Wednesday, in order: CX-4 full, Fix C full, K04, CX-3, CX-5, L1. The first two take about 40 percent of the load. Both also touch files that run the R&T lock or the deck entry point.

### 4.5 Suggested order

1. **Tonight, read-only, 30 minutes** (nothing to deploy). K01 default saved deck check on production. K04 dry-run report on production. Count of ACTIVE members with a real join date (tenure slice). Start the fresh Codex chat and the A1 to A6 audit files.
2. **!404 first and alone.** Plan stands: staging proof by Tue 11:30, GO at 12:00. Suggest **Release 1** = !404 only (push about 14:00). The Assignments blocker is your "major setback". It should not wait for anything else.
3. **Low-risk bundle, merged early.** Lane 2: Fix A and B in one MR (no deck change), then L1. Lane 3: CX-2, then CX-1 with FP-H-C, then CX-3. Lane 4 (if you have one): CX-5.
4. **Gate Tue 10:00.** If a lane is free, start C-lite and the tenure slice. If not, they go after Wednesday.
5. **Freeze the Release 2 candidate at Tue 14:30.** Anything not proven on staging by then is cut. Push by 16:30. +15 minute compare.
6. **K04 conversion after Release 2**, 16:30 to 17:30, one batch, undo ready, A5 check. Then rehearsal 1 at 17:30.
7. **19:15** stays the last push, for fixes found in rehearsal only.

Cut order if behind: full tenure, full Fix C, tenure slice, CX-3, CX-5 (or keep it with the automatic fallback), L1 (use L0), K04 (type the copies by hand). Never cut: !404, Fix A and B, CX-1 and CX-2.

Process rules this needs:

- Merge to `next` only what is proven. Anything on `next` rides in the push. Taking one item back out means a new commit and a new proof.
- Write an "expected differences" list from the python-pptx read of the old and new deck: club order and captions, Champions order and Visitors title, frames, Visitors pages, tenure years. Without it, rehearsal cannot tell damage from intent. Row M1 (slide count within 3) must be updated for the extra Visitors pages.
- Do not ship a worker change (CX-4 full, F02, !348) in either release. The worker runs the Tue 21:30 lock.
- Check disk (A07): the production VM needs more than 8 GiB free, or generation stops with a 507.

## 5. Can be done before Wednesday, not yet planned

Small or medium. Low risk. In the four areas.

| ID | What | Size | Who | Why do it |
|---|---|---|---|---|
| K01 | Read-only: does Kronos have a default saved deck on production? | S, 5 min | You (saved-decks query) | **Do this first.** If yes, Slide Manager moves made Tuesday are ignored by "Auto Generate" unless the team picks "Current slide order". It also decides if Fix C changes Wednesday's deck |
| FP-H-C | Club slides use ACTIVE members only | S | Codex, with CX-1 | One filter and one test in the same code block. Stops departed members on Silver and Gold for good |
| CX-1 (no-code half) | Names only on club slides through the existing "Fields under each photo" role setting (Member name mode) | S | You, on staging first | Silver Club already follows that setting (L04 note). Leaves only the A to Z sort as code |
| C-lite | Fix the wrong tooltip and dim stale "Slide N" numbers | S to M | Codex | UI only. Removes most of the confusion without changing a deck |
| L0 | Loader fallback: no fake bar, elapsed time, error shown in the header dialog (D-1) | S | Codex | A failed header download shows nothing today. Real defect, small fix |
| G03, G04 | Traffic Lights: first-page order matches search rank. Player card scores match table totals | S, 5 min | You | On main but never checked by a person |
| L15 | Slide 153 "Average Value of one Referral" has no value. Confirm 4 or fewer Speaker Rotation dates and stats | S | You | The slide prints an empty value today |
| FB-8 | Compare the BNI Connect sponsor total with the worker's report. Send one saved sponsor page (names scrubbed) | S | You, read-only | Unblocks F07 after Wednesday. Explains the club data |
| PL-21 and F01 | Read the failing fetch logs. Tue 21:45 job-history check for the 21:30 lock | S | Codex, you | F01 is in the ledger but not yet in the final plan |
| A07 | Read-only `df` on the production VM | S | Codex | A full disk stops every deck |
| MR!393 and C02 | Sign in as the Showrunner or LT login once and generate a deck | S, 5 min | You | Confirms access if a Showrunner works on Wednesday |
| FB-2 (small) | Filter departed holders out of the role slide code | S | Codex, conditional | Only if rehearsal 1 shows a departed name on a role slide |
| K03 | Linked-role status fix, redone small | S to M | Codex | Only after Fix A and !404 are on `next`. Skip if behind |
| L06 | Birthday photo crop fields | S | Codex | Zero Wednesday value (no birthday in the window). Only if a lane is idle |

Owner dependencies with a deadline (suggest Tue 12:00 so they are in rehearsal deck 1): Deepak Dholakia and Dr. Ronak Patel profile data; Gold and Silver sponsor videos. If a file is missing, switch the slide off in Slide Manager instead.

## 6. Skipped by your rule, in these areas

Listed so nothing disappears. None of these is planned before Wednesday.

| ID | One line | Touches a moved item |
|---|---|---|
| W5-B, W5-C, W5-D | Publish seating separately. Spacing for extras. Numbered Weekly and R&T order list | |
| T3, T2, K09 | Generation reads the live order. Saved decks removed | Fix C is part of T3 |
| T4, T5, T6, T7, T8 | Server-side deck result. One Generate and one Download. Warnings that stay. Readiness checks. No silent errors | L1 overlaps T5 and T8 |
| K05, K06, K08, K10, K11, L10 | Manual Edit on every slide. One member editor. Bulk linking. Welcome photo. Section order. Sorting rules | CX-1 does one A to Z case |
| M01, M05, M07 | Weekly and R&T layout system. 12 pt status borders. Even spacing for Power Slot | CX-3 reverses M05 |
| J01 to J13, P3-00, X1 | Live-linked layouts, themes, rebuild tools | |
| C01, T13, N03 UX part | Role home pages. Showrunner permission model. Stats entry screen | C02 and N03 above |

## 7. Questions for you

1. **Tenure (CX-4).** Accept the join-date slice (chapter years, not BNI total) for Wednesday? Or move tenure after Wednesday?
2. **Fix C.** Ship A, B and C-lite now and the generation change after Wednesday? Run the K01 check first. If production has no default deck, the full change is safer.
3. **Two releases.** Release 1 = !404 alone at about 14:00. Release 2 = everything else by 16:30. Yes or no?
4. **K04.** Who runs the production conversion: you with the wrapper, or Codex on your "go"? Is a dry-run report on production tonight fine? Cut time Tue 17:30?
5. **CX-3.** Still 3 pt, given the 7 Oct ask for thicker borders? Is the artwork move needed, since it is a production data edit?
6. **CX-5.** OK with the automatic fallback to the 3-column slide until the new fields are filled?
7. **Departed role holder.** No successor. Remove the row (one minute on the Assignments page after !404), or leave it? If it stays, the role slide may still print the name (FB-2).
8. **Lanes.** Three or four? It decides whether the core set fits.

## 8. Sources and limits

- Read: `scratchpad\inventory-all.md` (245 items), `slide-manager-test.md`, `hotfix-extract.md`, `docs/plans/2026-10-12-ppt-generation-loader-spec.md`, `2026-10-12-hotfix-final-plan.md`, `2026-10-12-pending-ledger.md`.
- Checked in code at `ec3e9d07` with `git show` and `git grep` only: visitor template, club and champions code, frame constant, join-date fields, worker and import file sizes, the K04 conversion tool.
- Not done: no production access, no staging run, no tool timing. Lane-hour figures are estimates.
- Not verified: how many Kronos members have a real join date (needs the read-only count). Whether production has a default saved deck (K01).
- Memory note: the project memory says no new Codex lanes since 6 Oct. The 12 Oct plans use Codex. I followed your message and assumed Codex lanes.
