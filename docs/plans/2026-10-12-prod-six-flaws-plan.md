# Plan: fix the six production flaws by Mon 12 Oct 06:00 IST

Written Mon 12 Oct 2026, 00:15 IST. For the owner. Plain English. All times IST.
Builder instructions for Codex: `G:\Projects\GoGreen\artifacts\ppt-monday-20261012\CODEX-BRIEF.md`.

## 1. Bottom line

- Production (bni.letsdoitsmartly.com) runs `main` = `35d44b3b` (R1). Verified 00:00 IST.
- `next` = staging = `ff7eb9bb` (R2). GO is given. It is not pushed yet.
- Releasing R2 fixes flaws 2 and 4. It also puts the "copy" feature in production (needed for flaw 6).
- Flaws 3 and 5 need no code. They are data steps you do in the web pages.
- Flaw 1 (Jinal) needs one reviewed data fix in the database, after you confirm her true count.
- Flaw 6 (visitors) needs a small build (Codex, tonight) and then one reviewed data step (you, after R2 is live).
- What I could not verify: the current production data for flaws 1, 3, 5, 6. The first thing we do after R2 is live is a read-only look at production. The plan below is built to survive surprises. If the data says something else, the step stops and nothing is written.
- Honest risk: flaws 1 and 6 depend on Codex finishing and on you doing the steps at about 05:30. If one slips, the rest are still live. Nothing here is needed before the Wed 14 Oct meeting except the final deck.

## 2. The six flaws (one table)

| # | Flaw | Cause (confidence) | Fix type | Who | When | Evidence of done in production |
|---|---|---|---|---|---|---|
| 1 | Silver Club has no Jinal Shah | Silver = this month's `lifetimeSponsorships` is 4 or more. Her 2026-10 value is empty (NULL) on both of her member records. The daily BNI sponsor fetch has been failing since 4 Oct. She also has two member records. Code is correct. (High for "value empty" on staging; production unverified.) | Data step: one reviewed database update on her ACTIVE record, after you confirm her true count from BNI Connect. Plus a small build only to stop a related bug (see T3 in the brief). | Codex writes the SQL. You run it. | Diagnosis ~01:40. Apply ~05:35. | Production deck: Silver Club slide shows Jinal Shah. If her true count is 6 or more she shows on the Gold slide instead (that is correct). Re-run the Jinal diagnosis file: the ACTIVE row shows the new number. |
| 2 | Champions: one slide with 1 member, another with 8 | Pages were filled 8 at a time (9 winners gave 8 + 1), and a lone member got a huge photo. Fixed by !387 and !400. | Release R2 | You (push) | Push ~00:50 | Production deck, "Most Visitors" pages: split is balanced (for 9 winners: 5 + 4), all photos the same size, no page with a lone member. |
| 3 | Mani Gupta, Sanjeev Shroff, Manish Desai are in Weekly and R&T but not on Seating | By design since R1: active members with no seat are added at the end of Weekly and R&T. The Seating page never shows them. Staging suggests the saved seating has 87 seats and they were re-activated after it was built. (Medium; production unverified.) | Data step: seat them on the Seating page (seats 88, 89, 90). Clear inactive Deepak's seat first if he is still seated, or every save fails with HTTP 400. | You, in the browser | After R2 is live, ~01:45 | Seating page shows the three at seats 88 to 90. Re-run the seating diagnosis: `unseatedActive` is empty. Deck: the three sit in seat order, same places as before. |
| 4 | Renewals tables overlap | Text boxes were pushed back into old stored positions. Fixed by !401. | Release R2 | You (push) | Push ~00:50 | Production deck, "Upcoming Renewals" slide (about slide 251): both frames separate, every heading and name box inside its own frame. Note: the string "Members who already renewed" is not in code; it is a heading on your slide. The fix works for any heading. Unverified: it assumes production uses the LT20 layout for this slide. The deck check confirms. |
| 5 | Speaker Rotation is in Slide Manager but not in the PPT | The code is fine: it has a builder, no "off" switch and no skip rule. Every deck we hold has it except one old deck. Most likely the row is switched off or is missing from the saved deck in production. Our last production capture (10 Oct 16:44) showed it ON and in the saved deck. (Medium; production unverified.) | Data step in Slide Manager (switch on, or add to the saved deck). No code. | You, in the browser | After diagnosis, ~01:50 | Production deck has a "Speaker Rotation" slide with four dates. The diagnosis file's first line reads `VERDICT: OK_IN_DECK`. |
| 6 | Visitors must be typed twice (Welcome Visitors 1 and 2) | Production copies are frozen snapshots. "Full copy" = the R2 feature "Use This Slide Again" (copy follows the original). But R2 does not convert the existing second slide (it differs from the first only by layout). | Small build plus data step: convert only `slide_69_welcome_visitors_2` into a follower of `slide_51_welcome_visitors`. Backup file and one-command undo. | Codex builds and rehearses. You run it on production after R2. | Build ready 05:00. Run ~05:40. | Slide Manager shows "Follows Welcome Visitors" on the second slide. Deck: both Welcome Visitors slides identical. The real proof comes when an admin types next week's visitors once, on the first slide only. |

## 3. Order of work

### Three options

| Option | What happens | Result by 06:00 | Verdict |
|---|---|---|---|
| A. Release R2 now, before sleeping (recommended) | You push R2 at about 00:50. You run the read-only diagnosis, fix flaws 3 and 5 in the browser, then sleep. Codex builds the rest. You do three short steps at 05:30. | All six, if Codex delivers. R2 monitoring is done while you are awake. | Recommended. Least work after you wake (about 30 min). |
| B. Sleep, then do everything at 05:00 | Push, watch the deploy (about 20 min), then all data steps. | Flaws 2 and 4 live at about 05:30. The rest after 06:00. R2 monitoring runs past 07:30. | Not recommended. Misses 06:00 and loads everything on you half-asleep. |
| C. Wait until after Wednesday | Nothing tonight. | None | Not acceptable for the 14 Oct meeting. |

Why A: R2 is already approved and tested. Its evidence does not depend on Codex. The deploy takes about 20 minutes. Flaw 6 cannot be run until R2 is live. The diagnosis SQL is read-only, so running it early lets Codex use the real data overnight.

Risk of A: R2 runs unattended while you sleep. Mitigations: (1) the after-push schedule check shows the next job times, and you do not sleep if any job falls in your sleep window; (2) the +2 hour member check runs by itself on a timer; (3) the reviewed recovery steps exist (section 6).

### Overnight timeline

| Time (IST) | Codex | You |
|---|---|---|
| 00:30 | Starts. Re-checks state. Launches T1 (diagnosis SQL), T2 (visitor tool), T3 (sponsor-import test). | Step A1: health check, pre-push re-capture, compare (about 15 min). |
| 00:45 to 00:55 | Writing the SQL files. | Steps A2 to A3: unlock `main`, push R2, lock it again, start the +2 hour timer. |
| 01:00 to 01:20 | T1 files reviewed and copied to `prod-checks`. STATE.md says "T1 ready". | Step A4: watch the deploy. Health shows `ff7eb9bb` when done. Then the after-push captures and the +15 minute check. |
| 01:25 to 01:40 | Reads the files you drop. Finishes the Jinal SQL and the visitor undo with real values. | Step A5: run the four diagnosis files (about 5 min). Step A6: look up Jinal's count in BNI Connect. |
| 01:40 to 02:10 | Continues T2, T3. | Steps A7 and A8: fix Seating (flaw 3) and Speaker Rotation (flaw 5). Step A9: re-run the two diagnosis files as proof. Then sleep. |
| 02:10 to 04:00 | T2 build and rehearsal on a scratch database. T3 test and fix on a branch. | Asleep. The +2 hour capture runs by itself at about 02:50. |
| 04:00 to 05:00 | T4 owner steps with real values. T5 STATE.md and final message. | Asleep. |
| 05:30 | Done. | Wake. Step B1: check the +2 hour file and STATE.md. Step B2: Jinal. Step B3: visitors. Step B4: generate the deck and check all six (about 30 min). |
| 06:00 | | Target. If B2 or B3 is not done, the other four flaws are still fixed. Finish by 07:00. Nothing breaks if it takes longer. |

Optional: if you are still awake at about 02:15 and Codex has the Jinal SQL ready (STATE.md says so), run Step B2 then, to take it off the morning.

## 4. Your production steps (cmd.exe)

Open Command Prompt. Rules for every step: if the output is not what is written under "Expect", stop and tell Claude or Codex. Do not improvise.

All output goes to one folder. Make it once:

```
cd /d C:\Users\Administrator\prod-checks
if not exist G:\Projects\GoGreen\artifacts\ppt-monday-20261012\prod-out mkdir G:\Projects\GoGreen\artifacts\ppt-monday-20261012\prod-out
set OUT=G:\Projects\GoGreen\artifacts\ppt-monday-20261012\prod-out
set SAT=G:\Projects\GoGreen\artifacts\ppt-saturday-20261010\prod
```

### Part A: before you sleep

**A1. Health, re-capture, compare (before the push)**

```
curl.exe -s https://bni.letsdoitsmartly.com/api/health
call run.bat r2-schedule.sql > %OUT%\prepush-schedule.txt 2>&1
call run.bat r2-active-members.sql > %OUT%\prepush-active-members.txt 2>&1
call run.bat r2-jobs-history.sql > %OUT%\prepush-jobs-history.txt 2>&1
call run.bat r2-catalog-prod.sql > %OUT%\prepush-catalog.txt 2>&1
call run-raw.bat r2-schedule-machine.sql > %OUT%\prepush-schedule-machine.json
(fc %SAT%\active-members-before.txt %OUT%\prepush-active-members.txt & fc %SAT%\schedule-before.txt %OUT%\prepush-schedule.txt & fc %SAT%\catalog-prod-before.txt %OUT%\prepush-catalog.txt & fc %SAT%\schedule-machine-before.json %OUT%\prepush-schedule-machine.json) > %OUT%\prepush-compare.txt 2>&1
type %OUT%\prepush-compare.txt
```

Expect:
- Health: `"status":"ok","db":"connected","version":"35d44b3b"`.
- Active members: `FC: no differences encountered`. Any difference in member IDs means stop.
- Schedule: only the `lastScheduledAt` and `nextScheduledAt` values may differ (Sunday jobs).
- Catalog: the slide list and saved-deck blocks must be the same. The last two blocks (latest imports, completed jobs) may differ.
- Anything else: stop and ask Claude to read `prepush-compare.txt`.

**A2. Push R2** (about 5 min, only if A1 is clean)

1. GitLab, project tds/kronos, Settings, Repository, Protected branches. For `main`, set "Allowed to push and merge" to Maintainers. Keep force push off.
2. Then:

```
git -C G:\Projects\GoGreen fetch gitlab
git -C G:\Projects\GoGreen merge-base --is-ancestor gitlab/main ff7eb9bb0e14688528788c013a499fc7d76dce67 && echo FAST-FORWARD-OK || echo STOP-NOT-FAST-FORWARD
```

3. Only if it printed `FAST-FORWARD-OK`:

```
git -C G:\Projects\GoGreen push gitlab ff7eb9bb0e14688528788c013a499fc7d76dce67:refs/heads/main
powershell -NoProfile -Command "Get-Date -Format 'yyyy-MM-dd HH:mm:ss'"
```

4. At once, set `main` back to "No one" (even if the push failed).
5. Check and write down the push time:

```
git -C G:\Projects\GoGreen ls-remote gitlab refs/heads/main
```

Expect: `ff7eb9bb0e14688528788c013a499fc7d76dce67 refs/heads/main`. Never force.

**A3. Start the +2 hour timer now** (do this right after the push; it runs while you sleep; the PC must stay logged in and awake)

```
start "r2-plus2h" cmd /c "timeout /t 7200 /nobreak >nul & cd /d C:\Users\Administrator\prod-checks & call run.bat r2-active-members.sql > %OUT%\plus2h-active-members.txt 2>&1"
```

**A4. Watch the deploy, then capture** (about 20 min)

Pipeline page: https://gitlab.letsdoitsmartly.com/tds/kronos/-/pipelines (do not start any manual job). To watch health once a minute for 40 minutes:

```
for /l %i in (1,1,40) do @(curl.exe -s https://bni.letsdoitsmartly.com/api/health & echo. & timeout /t 60 /nobreak >nul)
```

Expect `"version":"ff7eb9bb"` and `"db":"connected"`. Then (replace the time with the real push time from A2):

```
set "PUSH=2026-10-12 00:50:00+05:30"
call run.bat r2-schedule.sql > %OUT%\after-schedule.txt 2>&1
call run-raw.bat r2-schedule-machine.sql > %OUT%\after-schedule-machine.json
powershell -NoProfile -Command "(Get-Content r2-jobs-history.sql) -replace '2026-10-10 00:00:00\+05:30', $env:PUSH | Set-Content jobs-since-push.sql -Encoding ASCII"
call run.bat jobs-since-push.sql > %OUT%\after-jobs-since-push.txt 2>&1
```

At push + 15 minutes:

```
call run.bat r2-active-members.sql > %OUT%\plus15-active-members.txt 2>&1
fc %OUT%\prepush-active-members.txt %OUT%\plus15-active-members.txt
```

Expect `no differences encountered`. Look at `after-schedule.txt`: if any `nextScheduledAt` falls before 05:30 today, tell Claude before you sleep. A failed deploy, a schedule problem or a member-set difference means the reviewed recovery (section 6). Report first, do not improvise.

**A5. Run the four diagnosis files** (read-only; Codex copies them into `prod-checks` by about 01:15; STATE.md says "T1 ready")

```
call run-raw.bat mon-flaw1-jinal.sql > %OUT%\diag-flaw1-jinal.txt
call run-raw.bat mon-flaw3-seating.sql > %OUT%\diag-flaw3-seating.txt
call run-raw.bat mon-flaw5-speaker-rotation.sql > %OUT%\diag-flaw5-speaker-rotation.txt
call run-raw.bat mon-flaw6-visitors.sql > %OUT%\diag-flaw6-visitors.txt
findstr /b VERDICT %OUT%\diag-*.txt
```

The first line of each file is `VERDICT: <word>`. These files also serve as the "before" backups. Codex reads them and builds the exact fix scripts from them.

**A6. Jinal's true count.** In BNI Connect, open the Sponsor report and read Jinal Shah's lifetime total (the total, not this month's). Save only the number:

```
> %OUT%\jinal-count.txt echo 5
```

(Replace 5 with the real number. The redirect comes first on purpose: in cmd, a digit right before `>` is read as a file handle.) Silver is 4 or 5. Gold is 6 or more. Under 4: stop, she is not in a club, nothing to fix.

**A7. Flaw 3: seat the three (browser, desktop, Kronos, Seating page).** First read `diag-flaw3-seating.txt`.

| What the file says | What you do |
|---|---|
| `VERDICT: THREE_UNSEATED` and no inactive person seated | Go to step 3 below. |
| `inactiveSeated` is not empty (for example Deepak) | Click that seat, "Clear seat" (it is a normal seat), then go to step 3. Default: clearing inactive Deepak is accepted. |
| Deck order is a PUBLISHED order and the page also shows a newer draft | Use "New draft" from the published order, add the three, then Publish. Editing only the draft changes nothing in the deck. |
| Only a draft exists | Edit the draft. Publishing is optional. |
| Any other verdict, or more than the three names unseated | Stop. Ask Codex or Claude. |

Step 3: click the first empty seats (the file lists `firstFreeSeats`, expected 88, 89, 90). In "Assign member" choose Manish Desai for 88, Mani Gupta for 89, Sanjeev Shroff for 90. Do not use Shuffle. Check that "Seated" in the At a Glance box equals the active member count.

**A8. Flaw 5: Speaker Rotation (browser, Slide Manager).** Read `diag-flaw5-speaker-rotation.txt` first line.

| Verdict | What you do |
|---|---|
| `ROW_OFF` | In Slide Manager, switch the "Speaker Rotation" row on. |
| `NOT_IN_SAVED_DECK` | Add the row to the saved deck in Slide Manager (Codex puts the exact clicks, or a reviewed SQL, in STATE.md). |
| `OK_IN_DECK` | Nothing to change. Step B4 will settle it: generate the deck and look. If the slide is there, the problem was an old deck or the wrong deck type. Tell Codex which deck you opened. |
| `ROW_ARCHIVED` or `NO_ROW` | Stop. Ask. |

Note: its four dates are 07 Oct, 14 Oct, 21 Oct, 04 Nov. Edit them in Slide Manager if they are stale for the 14 Oct meeting.

**A9. Prove A7 and A8**

```
call run-raw.bat mon-flaw3-seating.sql > %OUT%\after-flaw3-seating.txt
call run-raw.bat mon-flaw5-speaker-rotation.sql > %OUT%\after-flaw5-speaker-rotation.txt
type %OUT%\after-flaw3-seating.txt | findstr /b VERDICT
type %OUT%\after-flaw5-speaker-rotation.txt | findstr /b VERDICT
```

Expect `VERDICT: ALL_ACTIVE_SEATED` and `VERDICT: OK_IN_DECK`. Then sleep.

### Part B: about 05:30

**B1. Check.**

```
dir %OUT%\plus2h-active-members.txt
fc %OUT%\prepush-active-members.txt %OUT%\plus2h-active-members.txt
type G:\Projects\GoGreen\artifacts\ppt-monday-20261012\STATE.md
```

Expect a non-empty file, `no differences encountered`, and STATE.md showing T1 to T5 "DONE". If the file is missing, run the capture now and name it `late-active-members.txt`. If the member sets differ, do nothing else and call for help (section 6).

**B2. Flaw 1: Jinal (about 5 min).** Codex writes `OWNER-STEPS.md` with the exact file names, expected output and the hard-coded count from `jinal-count.txt`. Pattern (names are fixed by the brief):

```
copy /y run-raw.bat run-write.bat
call run-write.bat mon-flaw1-jinal-APPLY-WRITE.sql > %OUT%\flaw1-apply-output.txt
type %OUT%\flaw1-apply-output.txt
```

`run-write.bat` is a copy of `run-raw.bat`. You make it on purpose so you know this one writes. The script guards itself: it aborts and writes nothing unless exactly one ACTIVE Jinal Shah exists, her 2026-10 monthly row is found, and the row still matches what the diagnosis showed. Expect the last line `RESULT: UPDATED 1 ROW`. If it prints `ABORT`, nothing was written; stop and read the message.

Undo: `call run-write.bat mon-flaw1-jinal-UNDO-WRITE.sql`.

**B3. Flaw 6: visitors (about 8 min).**

```
call run-write.bat mon-flaw6-visitors-APPLY-WRITE.sql > %OUT%\flaw6-apply-output.txt
type %OUT%\flaw6-apply-output.txt
call run-raw.bat mon-flaw6-visitors.sql > %OUT%\after-flaw6-visitors.txt
type %OUT%\after-flaw6-visitors.txt | findstr /b VERDICT
```

Expect `RESULT: CONVERTED 1 SLIDE` and `VERDICT: ALREADY_LINKED`. If the script prints `ABORT: LISTS DIFFER`, the two visitor lists are not the same. Nothing was written. Decide which list wins (default: Welcome Visitors 1) and ask Codex for the adjusted script.

Undo: `call run-write.bat mon-flaw6-visitors-UNDO-WRITE.sql`.

**B4. One production deck check for all six.** In the PPT Builder page, generate the 14 October deck the normal way. Click download once, only after generation finishes. Open it in PowerPoint and use Ctrl+F:

| Flaw | Search for | Pass |
|---|---|---|
| 1 | `Silver Club` (or `Gold Club` if her count is 6 or more) | Jinal Shah is on the slide with her photo. |
| 2 | `Most Visitors` and the other "Most ..." champion slides | No page with one member when that category has more than one winner. For 9 winners: 5 and 4. Photos are the same size on both pages. (A 4-member page can leave one card alone on the last row. That is by design.) |
| 3 | `Manish Desai`, `Mani Gupta`, `Sanjeev Shroff` | They appear in Weekly Presentation and Referrals and Testimonials in seat order (after seat 87's member). The Seating page shows them at seats 88 to 90. |
| 4 | `Upcoming Renewals` | Two separate frames. Headings and names are inside their frames. Nothing overlaps the subtitle. |
| 5 | `Speaker Rotation` | A slide with four date pills exists. |
| 6 | `Welcome Visitors` | Two slides with the same names. Slide Manager shows "Follows Welcome Visitors" on the second. |

Write the result in the same STATE.md or tell Claude. Khushi's production check at 10:00 stays as planned.

## 5. Rollback for each step

| Step | If it goes wrong | How to go back |
|---|---|---|
| A1 compare differs | Do not push. | Nothing was changed. |
| A2 push / deploy | Deploy fails, schedule or worker problem, or member sets differ. | Hold `next`. Stop the worker first. Follow the reviewed `checks/FINAL-RECOVERY-COMMANDS.md` and `checks/FINAL-RECOVERY-BINDINGS.md` in the Saturday folder. Explicit recovery image tag is `35d44b3b`. Report the failure before any improvised action. Image recovery does not undo migrations; the reviewed inverse does. |
| A5 diagnosis, A9 proof | Read-only. | Nothing to undo. |
| A7 seating | Wrong seats. | Clear the three seats on the Seating page. They return to the end of the deck, as before. If you cleared Deepak's seat and want him back, assign him again (default: he stays out). |
| A8 speaker rotation | Wrong state. | Switch the row back off, or remove it from the saved deck. The diagnosis file you saved is the "before" copy. |
| B2 Jinal | Wrong number or wrong row. | `mon-flaw1-jinal-UNDO-WRITE.sql` restores the old value. A later successful BNI sponsor fetch also overwrites it with BNI's own number. |
| B3 visitors | Slide 2 looks wrong. | `mon-flaw6-visitors-UNDO-WRITE.sql` restores slide 2 exactly from the diagnosis backup. |
| B4 deck check | A flaw is still there. | Nothing to undo. Write down which row failed and why. |

## 6. Deferred until after Wed 14 Oct (and why)

| Item | Why it waits |
|---|---|
| Seating page banner "N active members have no seat" (W5-A second half) and the `MEMBERS_NOT_SEATED` deck warning | UI work. `next` is frozen until R2 is live. UX changes stay off `next` until after Wed. The data step already closes the flaw. |
| Merge Jinal's two member records (F09) | Not built. Wider than one row. Needs its own review. |
| Fix the daily BNI sponsor fetch that has failed since 4 Oct (F07 second part) | Cause not diagnosed yet. Tonight we only record the error. It does not block Wednesday because Jinal's value is set by hand. |
| Excel sponsor import counts the month, not lifetime (found by code reading) | Codex proves it with a test and, if real, prepares a fix as release R2.1 on a branch. It merges only after R2 is live. Target R2.1 live by Tue 12:00 (before the Tue 20:00 freeze). **Until then, nobody uploads a sponsor Excel file on production.** It could overwrite correct lifetime values. |
| Convert all 15 repeated slides to followers (President, Gold, Title Sponsor) | Risk is higher. Needs your review of the six that differ. Do after Wed. |
| Fill visitors automatically from the BNI visitor report | New feature (large). Not a Monday fix. |
| New Speaker Rotation design (one slide per speaker with photos) | Large design change. Only if you want it after you see the current slide. |
| Optional test that Speaker Rotation always renders when on | Cheap, but not needed to fix the flaw. Add with R2.1. |
| Ahmedabad photo-box SAVE and CUSTOM APPLY, and the Video Slide choice (`artifacts\ppt-friday-20261009\night-freeze\PRODUCTION-STEPS.md`) | Part of R2 acceptance, not one of the six flaws. About 20 minutes and exact. Do in daylight with Khushi. The official production deck for her review is generated after this step. |
| Staging W2 follow-up (Mon 10:00) | Already planned. |

## 7. Open decisions (owner), with defaults

| # | Decision | Default if you say nothing |
|---|---|---|
| 1 | Release R2 now (before sleeping) or at 05:00 | Now. |
| 2 | Seat the three at 88, 89, 90 (Manish, Mani, Sanjeev), or remove them from Weekly and R&T | Seat them in that order. Removing them contradicts your 8 Oct decision and they are active members. |
| 3 | Clear inactive Deepak's seat if he is still seated | Yes. It is required for any save to work. |
| 4 | Jinal's true count: where it comes from | BNI Connect, Sponsor report, lifetime total. Under 4: no fix. 6 or more: she belongs on Gold. April's Silver status is not proof. |
| 5 | Which Jinal record to fix | The ACTIVE one only. No merge tonight. |
| 6 | Visitors: which slide is the original | Welcome Visitors 1 (`slide_51`). If the two lists differ, the script stops and you choose. |
| 7 | +2 hour member check | Runs on a timer while you sleep (A3). If the PC sleeps and the file is missing, take it at 05:30 and name it late. |
| 8 | If the deck check shows Speaker Rotation is fine | Tell us which deck type you opened when you saw it missing. |
| 9 | Ahmedabad photo-box step | Daylight, with Khushi, not at 05:30. |
| 10 | Staging has no database route for the K04 tool (D10) | Production conversion uses a reviewed SQL script, proven identical to the tool on a scratch database. The tool flag is still built and merged after R2 for later use. |

## 8. Who does what

| Who | What |
|---|---|
| You | All production reads and writes. The push. The browser steps. The deck check. |
| Codex (Astra or Codex orchestrator, Sol 6.1 HIGH workers) | Builds everything: SQL files, the tool flag, tests, MRs (not merged), the owner steps. Never touches production. Never pushes `main`. |
| Claude | Read-only: reads the compare and capture files when you ask and says GO or STOP. |
| Khushi | Production deck review from 10:00. |
