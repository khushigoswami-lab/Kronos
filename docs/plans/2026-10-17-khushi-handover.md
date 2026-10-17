# Handover to Khushi: Kronos staging work from Sat 17 Oct 2026

Written Fri 16 Oct 2026 by the coordinator. Codex reconciled it at 18:47 IST. The coordinator rechecked it against GitLab, staging and production on Sat 17 Oct at 09:40 IST and reordered the queue.

From Saturday you run the Kronos work: building, and the first level of verification. Sasha will only step in when you're blocked on something you can't resolve yourself (see section 6).

## 1. Where things stand (Sat 17 Oct, 09:40)

- **Status:** the live tracker is `docs/plans/2026-10-16-staging-tracker.md` on branch `docs/plans-20261013`. It is the single source of truth. Update a row every time a task changes state, and push to that branch only (no MR, no pipeline).
- **Staging** (`next`) = `https://staging.letsdoitsmartly.com`, currently `740df5cf`. It's healthy and no pipeline is running.
- **Production** (`main`) = `https://bni.letsdoitsmartly.com`, currently `64dea749`. It carries the first-profile fix, the 524 fix and K3.6. `main` is already merged back into `next`. **You never touch `main` or production.**
- **Tracker totals:** ✅ 21 · 🟡 7 · ⛔ 7 · 🚀 2 · 🚫 1 · ⏸️ 22 · ⬜ 4. Codex has stopped, so nothing is running.
- **Plans and rules:** three documents, all on the same branch:
  - `docs/plans/2026-10-14-pathway-K-khushi-antigravity.md`: your tasks and success criteria;
  - `docs/plans/2026-10-14-pathway-S-sasha-codex.md`: backend tasks;
  - `docs/plans/2026-10-14-shared-rules-wed-fri.md`: rules.
- **Test chapter on staging:** `qa-test` ("QA Test"). It has 20 synthetic members (all ACTIVE), club data, photos, roles, seating and a public PIN. Profile OTP is **on**. Synthetic proof data is deliberately left in place; the tracker section "Retained synthetic QA data" lists it. Do all your data-changing tests there, never on Kronos.

## 2. Your priorities, in order

Work top to bottom. Don't start a lower block while a higher one has an item you can still move.

### P0: Saturday (today)

1. **Close MR !466 without merging.** Comment: "Superseded: the K1/K3 commits landed through !452/!454/!456/!463, and the Showrunner change was replaced by K3.6 (already on production)." It targets `main` from the old `batch-k3-members-roles` branch. **Never merge it.**
2. **Get your QA Test logins from Sasha privately** (Chapter Admin, LT, Showrunner).
3. **Manual PowerPoint F5 checklist** (`docs/plans/2026-10-16-manual-powerpoint-checklist.md`):
   - The decks it links are on Sasha's PC, not yours. Generate **fresh** decks on staging `740df5cf` instead: one for QA Test and one for Kronos.
   - For each row, find the same slide (by title if the number moved). Record the staging SHA, the deck file name, the slide number and PASS/FAIL.
   - Post one `EVIDENCE` comment per MR (section 5). Set `status::proven` only when the automatic and the manual proof both pass.
   - An F5 check can never turn an automatic FAIL into a PASS. K2.3 is an automatic FAIL; see P1.

### P1: bugs found on Friday (small fix MRs, Sat–Mon)

| # | Task | What to do | Why it matters |
|---|---|---|---|
| 4 | **K2.3 Weekly crop** | **Real bug.** The Birthday slide (132) applies the member's saved photo crop, but the Weekly member slide (57) ignores it (`srcRect` all 0). Fix Weekly to use the same crop as Birthday, then re-prove on Aster Fixture01, which still has a saved crop. Evidence: !456 note 3536. | Every member's Weekly photo is affected once this reaches production. |
| 5 | **K6.2 Showrunner settings** | A Showrunner who also has `extended-lt` still sees Settings/Profile. The "Connect Now" banner links to `/settings`. Limited page grants also redirect Assignments, Roles and Profile Reviews. Fix as one small MR. It touches permissions, so it needs a second, security-focused review. Evidence: !474 note 3546. | Neeraj and Bhagyesh on production are Showrunners. |
| 6 | **K5.1 loader matrix** | Proof only, unless something fails. These already passed: failure (light and dark), reconnect, Header/PPT Builder running and Ready, resume. Still needed: every state on all four screens, light and dark, including a fresh Showrunner "running" capture. Evidence: !458 note 3525, !470 note 3527. | |
| 7 | **K2.4 photo-video colour** | Proof only. The product-photo video works, but the only test used a black panel, so it proves nothing about colour. Set a **non-black** panel colour on a QA layout, generate, and check that the video padding matches it. Also record the render time (SC2). Evidence: !453 note 3537. | |
| 8 | **K1.1 slide order** | Proof only. Diagnosis is done: all 23 skipped slides are expected skips (empty role, missing media, interleave-only, conditional). Do the manual acceptance in F5 and close the row. Evidence: !463 note 3541. | |

### P2: R&T public flow (time-bound)

| # | Task | What to do |
|---|---|---|
| 9 | **K4.3 upload, download, log** | **Blocked on one thing:** the existing proof tool checks the app image's `org.opencontainers.image.revision` label against the deployed SHA, but staging images have no such label. **Recommended fix:** a small CI MR that adds `--label org.opencontainers.image.revision=$CI_COMMIT_SHA` to the image builds. Get it reviewed, merge, then run the existing tool's one-upload flow on QA Test. Details: !464 note 3543 and `K43-OWNER1745-PREP.md` (Sasha can share it). **Fallback:** do K4.3 together with K4.4 after Tuesday's lock. |
| 10 | **K4.4 R&T end-to-end** | Run after the **Tue 20 Oct 21:30** R&T lock: lock, swapped numbers, public page with PIN, upload, download, log, F5 of the result. Plan Tuesday night or Wednesday morning. The engine itself (K4.2) and the PIN (K4.1) already pass. |

### P3: larger and deferred work (only after P0–P2)

- **K6.1 central Global/India stats (⛔):** nothing exists yet. Before writing any code, write a one-page design in the tracker and get Sasha's OK. It needs to cover:
  - where the central values live;
  - who can edit them;
  - how a chapter override wins over the central value;
  - how today's per-chapter values move across.
- **K1.5 convert existing slide copies (⏸️)** and **K2.6 deck size and speed (⏸️):** deferred by Sasha. Ask before starting.

### Not yours unless Sasha says so

- **S rows:**
  - S1.2, S2.1 and S3.1 share one review blocker;
  - S2.2/S5.1 wait on Sasha's PALMS decision;
  - S4.1 is a database/infra change.
- **The 22 deferred S tasks, and S7.1–S7.4.**
- **Old open MRs:** !440–!442, !373, !404 and the other stale ones. Leave them alone; Sasha decides housekeeping.

### End of each working day

Update the tracker rows and totals, and send Sasha three lines: what turned ✅, what's blocked and on what, and what's next.

## 3. Manual F5 checklist

Use the [Windows PowerPoint checklist](2026-10-16-manual-powerpoint-checklist.md) for **what** to check on each slide. As P0.3 says, use fresh staging decks rather than the files on Sasha's PC. If you need one of the exact retained decks, ask Sasha to share that whole folder (keep `presentations/` with it). The checklist only covers checks that need a person: playback, full-screen readability, and whether each photo belongs to the right member. It never overrides an API or generation failure.

## 4. How to build (rules that prevented the problems we had)

1. **Every branch starts from the latest `next`, and every MR targets `next`.** Never `main`.
2. **One task = one small MR.** Title starts with the task ID, e.g. `K6.1 Central stats`. Labels: `lane::K<n>` and `status::building`, then `status::ready-to-merge`.
3. **Review before merge** by a different agent: prompt it with "review this diff against the task's success criteria; find what's wrong". It writes `REVIEW <task>: OK` or its findings on the MR. Anything touching login, permissions, PINs, uploads or the database gets a second, security-focused review.
4. **Merge only in the first 10 minutes of an hour** (09:00–22:00), up to 3 MRs per window. Then **wait** until `https://staging.letsdoitsmartly.com/api/health` shows the new SHA before merging anything else.
5. **Database changes:** additive only (new nullable column, new table, index), one migration per MR, with a written down-SQL.
6. **Never** run the manual CI jobs `seed-modules-next` or `cleanup-next-disk`. Never push to `main`. Never use production logins.
7. House rules: never cut text in a deck (shrink the font); title case; Weekly and R&T follow seating order; exact-match member names only; pin dependency versions (`npm ci`).
8. **Time box:** if one success criterion isn't proven after 30 minutes, mark the row 🟡 with the reason and move on.

## 5. How to prove (first level)

A task is ✅ when it is merged, on staging, and its own success criteria pass. A generic "the deck generated" is not proof.

- **Automatic:** a green pipeline on the exact MR head, plus the task's check on staging after deploy. The checks are an API response, a browser screenshot, or deck facts plus a slide PNG, using the tools in `scripts/acceptance/` (see its README).
- **Manual:** Windows PowerPoint F5, with screenshots or a short recording for anything that moves.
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

## 6. When to ask Sasha (and only then)

Ask by MR comment plus a message, with what you tried and what you need.

- **Super Admin actions on staging:** chapter settings (for example profile OTP on/off for qa-test), module access, creating chapters or Super Admin-only pages. You don't have Super Admin.
- **Logins you need:** the QA Test Chapter Admin, LT and Showrunner logins. Sasha shares them privately; never post them in GitLab or chat.
- **Anything production:** releases, data fixes, logins. Sasha only.
- **Owner decisions:** listed in section 7.
- **A reviewer and you disagree** after 2 rounds.

Staging sends no emails (`DISABLE_EMAILS` is on purpose, because staging holds real member data). OTP codes can't be received there. Test profile flows on qa-test with OTP switched off: ask Sasha to switch it off, and say when to switch it back on.

## 7. Open owner decisions (don't build around these; wait)

| Item | Status |
|---|---|
| Next production release (all K work on `next`) | Sasha decides after the P0 checklist and the K2.3 fix pass. Before release, production Kronos needs a public PIN, or R&T upload will refuse (K4.1) |
| PALMS name-matching: 5 differences (!457) | Recommendation: reject, fix name normalisation first |
| Arpit Shah sponsor identity | Parked |
| Showrunner Settings navigation | !474 narrow case passed; mixed-designation/banner/page-grant gaps remain in K6.2 |
| Remove Zoho from the project | Only when Sasha asks |
| K4.1 release note: production Kronos has no public PIN | Staging change keeps no-PIN chapters' pages open; R&T upload still needs a PIN |
