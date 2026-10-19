# Khushi: work order from Monday 19 October 2026 (afternoon)

Approved by Sasha on 19 Oct 2026. Do the steps in this order. Your test steps for every check are in `KHUSHI-STAGING-CHECKLIST.md` (read its section 1, "What counts as proof", before you start).

**Where things stand:** staging and production both run `60feeb11` (check `/api/health`). Five items were fixed and checked on a production deck today: BNI Years on Weekly and R&T, four-column Welcome Visitors, A to Z on club/Champions/Green Smiley slides, Deepak Dholakia (photo, category, company), Dr. Ronak Patel (category, company). Last night's work (`dea2127b`) is NOT on staging yet.

---

## Step 1 - Test what is already on staging (start now)

Run **Part B** of the checklist (26 cards, K1.1 to S7.1). Everything in Part B is merged into `next`, is on staging, and since today is also on production, so a NOT OK here is a live problem: tell Sasha the same day.

- Start with the P0 health picture (checklist section 2). It must show `60feeb11`.
- Skip a card and mark it BLOCKED if it needs one of Sasha's answers (checklist section 3, Q1-Q11) that you do not have yet. Do not guess.
- Save pictures in `proof-2026-10-19\` with the card ID in the file name.

**Done when:** every Part B card is OK, NOT OK (with picture and one line saying what was wrong) or BLOCKED (with the question number).

---

## Step 2 - Merge last night's work into `next` (one merge request)

The agents pushed the combined branch `integration/staging-candidate-20261018` (head `2982cee2` (dea2127b plus one CI test fix)) to GitLab and opened **MR !481** into `next`: https://gitlab.letsdoitsmartly.com/tds/kronos/-/merge_requests/481 . Nothing is merged. You do the merge.

One merge request, not five: several fixes exist only on the combined branch, and merging the lanes one by one would leave `next` in states whose tests fail (the CI build for staging would then stop).

1. Open MR !481. Check the head commit is `2982cee2` (or newer, if the agents tell you they pushed another fix) and the target is `next`.
2. Wait for its pipeline to pass. **If any job fails, do not merge**: send Sasha the job name and the last 30 lines of its log.
3. Read the description (what changes for users; one additive database migration).
4. Merge in a merge window (first 10 minutes of the hour, 09:00-22:00 IST). Do not delete the source branch.
5. Wait for the `next` pipeline to build and deploy staging, then confirm `https://staging.letsdoitsmartly.com/api/health` shows the new `next` SHA.

**Done when:** staging health shows the new SHA. Send Sasha the merge request link and the SHA.

---

## Step 3 - Test last night's work on staging

Take a new health picture (`P0b_health-sha.png`) showing the new SHA, then run **Part A** in this order, one group at a time. Finish and report each group before starting the next:

| Group | Cards | What it covers |
|---|---|---|
| 1. Deck | A1, A2, A3, A4, A4b, A5, A6 | Fresh deck; stats, visitor, Champions, Green Smiley, ring and tenure slides |
| 2. Stats editor (K6.1) | A7, A8, A9, A10, A11 | Central and chapter stats; reserve QA Test first |
| 3. Slide Manager Save (02E) | A12, A13, A14, A15, A16, A17 | Saving, reload, two browsers, drag, Undo |
| 4. Showrunner (K6.2) | A18, A19, A20, A20b, A21 | Pages a Showrunner can and cannot open |
| 5. Progress card (K5.1) | A22, A23 | Generation progress on every screen |

Then repeat **K6.1, K6.2 and K5.1 from Part B** on the new SHA. They now include last night's changes.

**Done when:** every Part A card has OK / NOT OK / BLOCKED with pictures, and Sasha has your list of NOT OK cards.

---

## Step 4 - Build the profile and fetch fix in `next` (only after Step 3, and only when Sasha says go)

Why: Ronak's and Deepak's details went to their inactive duplicate records, and tenure had to be loaded by hand from a CSV. The agents prepare the exact task brief when Sasha says go. In short:

1. Settings > Automation > Fetch Reports offers Chapter Roster and Member Training as well as PALMS, Sponsor and Slips Audit.
2. The profile fetch updates the ACTIVE member when an ACTIVE and an inactive/archived record share a name or email, and never writes to the inactive one.
3. Membership length ("N Years In BNI") is filled from a BNI report or upload, not a hand-run CSV script.
4. The photo frame on Weekly Presentation and R&T slides becomes a **thin ring outside the photo** (today a thick 6pt frame is drawn over the photo edge). It must not touch the number box or the arrows.

**Done when:** it is merged into `next`, staging shows it, and a staging deck shows the right category, company and years for a member who has an inactive duplicate.

---

## After you finish

Sol, Argon and Sonnet repeat the checks independently on the final `next`. Then Sasha decides the production release. You do not merge into `main` or deploy production.
