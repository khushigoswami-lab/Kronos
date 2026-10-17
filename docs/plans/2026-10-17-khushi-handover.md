# Handover to Khushi: Kronos K and S work

You now own both lanes: **K** (PPT and UI) and **S** (backend: data imports, fetch worker, security, members, billing, CI). You build, and you do the first level of proof. Sasha sets the deadlines and steps in only when you're blocked (section 7).

## 1. Where things stand

- **Tracker:** `docs/plans/2026-10-16-staging-tracker.md` on branch `docs/plans-20261013`. It's the single source of truth. Update a row every time a task changes state, and push to that branch only (no MR, no pipeline).
- **Staging** (`next`) = `https://staging.letsdoitsmartly.com`, on `740df5cf`, healthy.
- **Production** (`main`) = `https://bni.letsdoitsmartly.com`, on `64dea749`. `main` is already merged into `next`. **You never touch `main` or production.**
- **Success criteria for each task:**
  - K tasks: `docs/plans/2026-10-14-pathway-K-khushi-antigravity.md`
  - S tasks: `docs/plans/2026-10-14-pathway-S-sasha-codex.md`
  - Shared rules: `docs/plans/2026-10-14-shared-rules-wed-fri.md`

  All three are on the same branch. Ignore the dates written in them; Sasha gives you the deadlines.
- **Test chapter:** `qa-test` ("QA Test") on staging.
  - 20 synthetic members, all ACTIVE, with club data, photos, roles, seating and a public PIN.
  - Profile OTP is **on**.
  - Proof data from earlier work is deliberately left in place. The tracker section "Retained synthetic QA data" lists it.
  - Do every data-changing test here, never on Kronos.

## 2. How to start

1. Read this file, then the tracker.
2. Get your logins from Sasha, privately:
   - QA Test: Chapter Admin, LT and Showrunner;
   - Kronos on staging: Chapter Admin, for the R&T test.
3. **Close MR !466 without merging it.** Comment: "Superseded: the K1/K3 commits landed through !452/!454/!456/!463; the Showrunner change was replaced by K3.6."
4. **Start three agents in parallel**, one each on:
   - **K2.3** (lane A)
   - **K6.2** (lane B)
   - **S3.1** (lane D)
5. While they build, run the **R&T test** yourself (section 4a). It needs no agent.
6. Do the **manual F5 checklist** (section 6) for the rows already ✅ **after** Wave 1 is finished.

## 3. How to work in parallel

- **One agent = one task = one worktree = one branch = one MR.** Every branch starts from the latest `next`, and every MR targets `next`.
- **Up to 3 build agents at once, each from a different lane.** Lanes are grouped by code area, so agents in different lanes don't edit the same files. Inside a lane, take one task at a time, top to bottom.
- **Every agent's prompt contains:**
  - the task ID;
  - its success criteria, copied from the plan;
  - the line "branch from latest next, MR to next";
  - the rules in section 5.
- **Review:** a different agent reviews each MR before merge (section 5, rule 3).
- **You are the coordinator.** You merge, update the tracker and do the F5 checks.
- **QA Test data:** only one agent at a time may change it. Write in the tracker note who has it, and clear the note when they're done.
- **Wave 1 first:** keep the 3 agents on Wave 1 rows (section 4) until every Wave 1 row is ✅ or waiting on Sasha. When an agent finishes, give it the next Wave 1 row from a lane no other agent is in. Start Wave 2 only after that.
- **Stuck agents:** if one is stuck for 30 minutes on one success criterion, mark the row 🟡 with the reason and give it the next task.

## 4. The full list, by lane (top = do first)

### Wave 1: do these first (every open row that isn't deferred or Friday scope)

| Lane | Rows |
|---|---|
| A: PPT generation | K2.3 (bug fix), K2.4 (proof), K1.1 (proof) |
| B: UI and permissions | K6.2 (fix), K5.1 (proof), K6.1 (design for Sasha's OK first) |
| C: R&T | K4.3 + K4.4: your own test, section 4a |
| D: worker and imports | S3.1, then S1.2 and S2.1. S2.2 + S5.1 wait on Sasha's PALMS decision |
| G: platform | S4.1 (close review findings, write the rollback plan; Sasha switches it on) |

That's 14 rows.

### Wave 2: only after Wave 1

- **Deferred (⏸️):** 22 rows.
- **Friday scope (⬜):** S7.1–S7.4.
- **Manual F5 checklist** for the rows already ✅.

The lane tables below list every row with what's left. Marks: 🟡 partly proven · ⛔ blocked · ⬜ Friday scope (Wave 2) · ⏸️ deferred (Wave 2).

### Lane A: PPT generation (deck generator, ppt-service)

| | Task | What's left |
|---|---|---|
| 🟡 | **K2.3** Birthday/Weekly photo crop | **Real bug.** Birthday slides use the member's saved crop. Weekly member slides ignore it (`srcRect` all 0). Make Weekly use the same crop, then re-prove with Aster Fixture01, who has a saved crop. Evidence: !456 note 3536. |
| 🟡 | **K2.4** Photo-video background colour | Proof only. Give a QA layout a **non-black** panel colour, generate a deck, and check that the video padding matches it. Record the render time too (SC2). Evidence: !453 note 3537. |
| 🟡 | **K1.1** Deck follows Slide Manager order | Proof only. All 23 skipped slides are expected skips. Do the F5 acceptance and close the row. Evidence: !463 note 3541. |
| ⏸️ | K1.5 | Convert existing slide copies |
| ⏸️ | K2.6 | Deck size and speed measurement |

### Lane B: app UI and permissions

| | Task | What's left |
|---|---|---|
| 🟡 | **K6.2** Showrunner presentation parity | One small fix MR. It touches permissions, so it also needs a security review. Three gaps (evidence: !474 note 3546):<br>• a Showrunner who also has `extended-lt` still sees Settings and Profile;<br>• the "Connect Now" banner links to `/settings`;<br>• limited page grants also redirect away from Assignments, Roles and Profile Reviews. |
| 🟡 | **K5.1** Loader on all four screens | Proof only. These already pass: failure, reconnect, running/Ready and resume. Still needed: every state on all four screens, in light and dark, including a fresh Showrunner "running" capture. Evidence: !458 note 3525, !470 note 3527. |
| ⛔ | **K6.1** Central Global/India stats | Nothing is built yet. First write a one-page design in the tracker, then get Sasha's OK. It must cover:<br>• where the central values live;<br>• who edits them;<br>• how a chapter override wins over them;<br>• how today's per-chapter values move across. |

### Lane C: R&T public page

| | Task | What's left |
|---|---|---|
| 🟡 | **K4.3** Upload, download, log | Prove it with a real lock you trigger yourself: section 4a. No new tooling needed. |
| ⛔ | **K4.4** R&T end to end | Same run as K4.3: section 4a. K4.1 (PIN) and K4.2 (swap engine) already pass. |
| | (optional) | The old proof tool for K4.3 checks the image label `org.opencontainers.image.revision`, which staging images don't carry. Fix it with a small CI MR adding `--label org.opencontainers.image.revision=$CI_COMMIT_SHA`. Only needed if you want that tool; section 4a doesn't use it. |

### Lane D: fetch worker and data imports (in this order; each one unblocks the next)

| | Task | What's left |
|---|---|---|
| ⛔ | **S3.1** Retry after a rejected submit (!461) | Fix the review finding: across the cutoff, the import time can pass for the download time. |
| ⛔ | **S1.2** Flaky test suites (!462) | Same review finding as S3.1. Re-review after the S3.1 fix. |
| ⛔ | **S2.1** Sponsor import (!465) | Three review findings. Needs S3.1 first. Arpit Shah's identity is parked with Sasha. |
| ⛔ | **S2.2 + S5.1** Admin-removed members stay removed; Add Member with exact-name auto-link (!457) | Waits for Sasha's PALMS decision (section 8). |
| ⏸️ | S2.3 | Role holders kept unless two reports agree |
| ⏸️ | S2.4 | Duplicate members (Jinal) |
| ⏸️ | S2.5 | One lifetime-count parser |
| ⏸️ | S2.6 | Manual PALMS upload keeps totals |
| ⏸️ | S2.7 | Strict dates |
| ⏸️ | S3.2 | Automation follow-ups |
| ⏸️ | S3.3 | 12 months of history for new chapters |
| ⏸️ | S3.4 | Fetch speed (measure only) |

### Lane E: members and profiles

| | Task | What's left |
|---|---|---|
| ⏸️ | S5.2 | Photos replaced, never removed |
| ⏸️ | S5.3 | Profile validation at submit and approval |
| ⏸️ | S5.4 | Checks H01/H03/H06/H09/H11/O01 |
| ⬜ | S7.1 | Hide inactive members, archive after 30 days, never hard-delete |
| ⬜ | S7.4 | History completeness. Needs a join-date source; ask Sasha |

### Lane F: billing

| | Task | What's left |
|---|---|---|
| ⏸️ | S6.1 | Never free (₹1 minimum, maximum discount 99 %) |
| ⏸️ | S6.2 | Setup service pre-ticked |
| ⏸️ | S6.3 | Purchase screen text and trial setting |
| ⏸️ | S6.4 | Membership fee required for new chapters |
| ⏸️ | S6.5 | Live card payment checks. **Sasha does these**; you prepare the steps |

### Lane G: platform, CI and security

| | Task | What's left |
|---|---|---|
| 🟡 | **S4.1** Database port closed to the network (!459) | The code is merged. Before it can be switched on:<br>• close the 4 open findings from the Astra review;<br>• write a reviewed rollback plan.<br>Switching it on is a staging server change, so **Sasha runs that step**. |
| ⏸️ | S1.4 | Housekeeping: stale MRs and test accounts. Ask Sasha before closing anyone else's MR |
| ⏸️ | S1.5 | Database builds from empty (CI check) |
| ⏸️ | S4.5 | Isolation checks on staging |
| ⬜ | S7.2 | Audit log |
| ⬜ | S7.3 | Chapter TLR module. Needs Sasha's list of reports |
| ⏸️ | S4.2 | Remove Zoho from the project. **Only when Sasha asks** |

### Already done (most still need the manual F5 check)

- **K, on staging:** K1.2, K1.3, K1.4, K2.1, K2.2, K2.5, K2.7, K3.1–K3.5, K4.1, K4.2.
- **S, on staging:** S1.1, S1.3, S1.6, S1.7, S4.3, S4.4, S5.5.
- **On production:** K3.6 (Showrunner manages assignments) and the first-profile fix.

## 4a. How to test R&T (K4.3 + K4.4) without waiting for Tuesday

You don't have to wait for the normal Tuesday 21:30 lock. Move the lock to today in the app, let it happen, and test the whole flow.

**Where:** **Kronos on staging** (`https://staging.letsdoitsmartly.com/kronos/...`), with the Kronos staging Chapter Admin login (Sasha shares it privately).
- A real lock needs a BNI fetch, and QA Test has no BNI account, so it can't take one.
- Sasha has approved this one change to Kronos staging data, provided you undo it afterwards (step 9).
- Production is not affected.

**Before you start:** write down the current values on two Settings tabs:
- Scheduling: normally "1 day before meeting", 21:30;
- Chapter Info: Kronos staging has **no** public PIN.

1. **Set a temporary public PIN.** Go to Settings → Chapter Info. R&T pages refuse chapters without a PIN (K4.1). Keep the PIN private.
2. **Move the lock to today.**
   - Go to Settings → Scheduling.
   - Pick the "N days before meeting" option that lands on **today**. Set the time about **15 minutes from now**.
   - Save, then check the "next cutoff" shown on screen says today at that time.
3. **Before the cutoff, open the public page.** Open `https://staging.letsdoitsmartly.com/public/kronos/rnt` in a private window.
   - A wrong PIN is refused.
   - The right PIN opens the page.
   - The page says R&T isn't locked yet and shows the cutoff time. Upload is not offered or is refused.
   - Take a screenshot.
4. **Let the lock happen.**
   - After the cutoff, the scheduled lock fetch should run within a few minutes.
   - If no job appears within 15 minutes, press **Fetch** on the BNI automation page.
   - Wait until the job is **Completed**. For it to count as a lock, it must import the Slips Audit for this meeting.
   - If the fetch fails because BNI isn't connected, or completes without locking, stop and send Sasha the job message.
5. **Check the public page again.** It must show **Locked** with the lock time. Take a screenshot.
6. **Generate a fresh Kronos deck** on staging. Wait for Ready, then download it.
7. **Upload that deck** on the public R&T page.
   - Record the result summary: swapped, not found, unchanged, duplicates.
   - Download the swapped deck.
   - Check that the upload shows in the log.
   - Negative check: upload a non-PowerPoint file. It must be refused.
8. **Check the swapped deck in Windows PowerPoint.**
   - It opens with no repair prompt.
   - On the R&T slides, compare at least 3 members' 1-2-1s, referrals and CEUs with the locked report numbers. They must match.
   - Other slides are unchanged.
   - In F5, the timers play and the numbers are readable.
9. **Undo.** Do this the same day:
   - Settings → Scheduling: back to the values you wrote down ("1 day before meeting", 21:30).
   - Settings → Chapter Info: remove the temporary PIN.
   - Note both in the tracker.
10. **Post `EVIDENCE K4.3` and `EVIDENCE K4.4`** on !464, with the screenshots, the swap summary and the deck file names.

**Known side effect (staging only):** the test lock stays the lock for this week's meeting on Kronos staging.
- Until that meeting day ends, staging refuses further PALMS and Slips Audit imports for Kronos, and Tuesday's normal lock won't replace it.
- This is expected on staging; record it in the tracker.
- Don't run this test on the day of the meeting itself.

## 5. How to build (rules that prevented the problems we had)

1. **Every branch starts from the latest `next`, and every MR targets `next`.** Never `main`.
2. **One task = one small MR.** The title starts with the task ID, e.g. `K6.1 Central stats`. Labels: `lane::K<n>` or `lane::S<n>`, plus `status::building`, then `status::ready-to-merge`.
3. **Review before merge** by a different agent. Prompt it with "review this diff against the task's success criteria; find what's wrong". It writes `REVIEW <task>: OK` or its findings on the MR. Anything touching login, permissions, PINs, uploads, payments or the database gets a second, security-focused review.
4. **Merge only in the first 10 minutes of an hour** (09:00–22:00), up to 3 MRs per window. Then **wait** until `https://staging.letsdoitsmartly.com/api/health` shows the new SHA before merging anything else.
5. **Database changes:** additive only (new nullable column, new table, index). One migration per MR, with a written down-SQL.
6. **Never** run the manual CI jobs `seed-modules-next` or `cleanup-next-disk`. Never push to `main`. Never use production logins.
7. **House rules:**
   - never cut text in a deck (shrink the font);
   - title case;
   - Weekly and R&T follow seating order;
   - exact-match member names only;
   - pin dependency versions (`npm ci`).

## 6. How to prove (first level)

A task is ✅ when it's merged, on staging, and its own success criteria pass. A generic "the deck generated" is not proof.

- **Automatic:** a green pipeline on the exact MR head, plus the task's check on staging after deploy. The check is an API response, a browser screenshot, or deck facts plus a slide PNG, made with the tools in `scripts/acceptance/` (see its README).
- **Manual (F5):** Windows PowerPoint slideshow, with screenshots, or a short recording for anything that moves.
  - The [F5 checklist](2026-10-16-manual-powerpoint-checklist.md) says what to check on each slide.
  - Generate **fresh** decks on staging (one for QA Test, one for Kronos); the decks linked in the checklist are on Sasha's PC.
  - Find each slide by title if its number has moved.
  - An F5 check never turns an automatic FAIL into a PASS.
- **Evidence comment** on the MR:
```
EVIDENCE <task-id>
Staging SHA: <from /api/health>
MR pipeline: <link> (green)
Auto proof: <what you ran>, result PASS/FAIL, files: <attachments>
Manual proof (Windows F5): <steps>, result PASS/FAIL, screenshots: <attachments>
Success criteria: SC1 PASS/FAIL, SC2 ...
Notes / known gaps:
```
- **Label:** set `status::proven` only when the automatic and the manual proof both pass.

## 7. When to ask Sasha (and only then)

Ask by MR comment plus a message, with what you tried and what you need.

- **Super Admin actions on staging:** you don't have Super Admin. This covers:
  - chapter settings (for example profile OTP on or off for qa-test);
  - module access;
  - creating chapters;
  - Super Admin-only pages.
- **Staging server changes:** for example switching on S4.1.
- **Logins:** never post them in GitLab or chat.
- **Anything production:** releases, data fixes, logins, live payments. Sasha only.
- **The decisions in section 8.**
- **A reviewer and you disagree** after 2 rounds.

Staging sends no emails (`DISABLE_EMAILS` is on purpose, because staging holds real member data), so OTP codes can't be received there. To test profile flows on qa-test, ask Sasha to switch OTP off, and say when to switch it back on.

## 8. Decisions that are Sasha's (don't build around them; wait)

| Item | Status |
|---|---|
| Next production release | Sasha decides. Production Kronos has no public PIN. With K4.1, R&T upload refuses chapters without a PIN, so set one before release |
| PALMS name matching: 5 differences (!457) | Recommendation: reject, and fix name normalisation first |
| Arpit Shah sponsor identity (S2.1) | Parked |
| S7.3 list of reports, S7.4 join-date source | Waiting for Sasha |
| Remove Zoho (S4.2) | Only when Sasha asks |

## 9. End of each working day

Update the tracker rows and totals. Then send Sasha three lines: what turned ✅, what's blocked and on what, and what's next.
