# Handover to Khushi: Kronos staging work from Sat 17 Oct 2026

Written Fri 16 Oct 2026, 17:40 IST, by the coordinator for Sasha.

From Saturday you run the Kronos work: building, and the first level of verification. Sasha will only step in when you're blocked on something you can't resolve yourself (see section 6).

## 1. Where things stand

- **Status:** the live tracker is `docs/plans/2026-10-16-staging-tracker.md` on branch `docs/plans-20261013`. It is the single source of truth. Update a row every time a task changes state, and push to that branch only (no MR, no pipeline).
- **Staging** (`next`) = `https://staging.letsdoitsmartly.com`, currently `21ae30b2`.
- **Production** (`main`) = `https://bni.letsdoitsmartly.com`, currently `67f3b924`. It carries the 524 fix and K3.6 (Showrunner can manage assignments). **You never touch `main` or production.**
- **Plans and rules:** `docs/plans/2026-10-14-pathway-K-khushi-antigravity.md` (your tasks and success criteria), `docs/plans/2026-10-14-pathway-S-sasha-codex.md` (backend tasks), and `docs/plans/2026-10-14-shared-rules-wed-fri.md` (rules). All three are on the same branch.
- **Test chapter on staging:** `qa-test` ("QA Test"). It has about 20 synthetic members, roles, seating and a public PIN. Do all your data-changing tests there, never on Kronos.

## 2. Your queue, in order

### P0: Saturday morning
1. **Close MR !466.** It targets `main`, sits on the old batch-k3 branch, and the permission it adds is too broad. K3.6 replaced it, and K3.6 is already live.
2. **Manual PowerPoint check** (Windows PowerPoint, slideshow F5) of everything marked ✅ in the tracker:
   - Generate one fresh deck on staging for Kronos and one for QA Test.
   - Check the items in section 3.
   - Post one `EVIDENCE` comment per MR (template in section 5) and set the label `status::proven` when both proofs agree.

### P1: finish the 🟡 / 🔄 / ⛔ K rows

| Task | What's left |
|---|---|
| K5.1 | Codex may finish the four-screen loader proof on Friday evening; check the tracker first. If not finished: failure, reconnect, resume, light and dark on all four screens. |
| K1.1 | 23 enabled slides produce no output, still unresolved. Find out why they are skipped and whether that's correct. |
| K3.3 | Club slides on QA Test are empty; add qualifying synthetic members and prove A→Z, names only. |
| K2.3 | No Chapter Admin crop editor exists, so the crop proof can't be run. Propose the simplest way (small MR or a different route) in the tracker before building. |
| K2.4 | No editor supports product photos for the photo-video. Same as K2.3: propose first. |
| K4.3 | Post-lock upload, results, log and download are unproven. |
| K4.4 | The R&T end-to-end flow is unproven. The real proof is possible after the **Tue 20 Oct 21:30** R&T lock (Kronos on staging). Plan the run for Tuesday night or Wednesday morning. |
| K6.2 | Showrunner can still see the Settings link; full presentation-only permissions are unproven. |

### P2: new work
- **K6.1:** central Global/India stats (large; nothing built yet).
- **K1.5:** convert existing slide copies (deferred).
- **K2.6:** deck size and speed measurement (deferred).

### Backend (S tasks): not yours unless Sasha says so
S2.1, S2.2/S5.1, S3.1 and S1.2 are blocked on a review finding or an owner decision; see the tracker. The 22 deferred tasks stay deferred until Sasha picks them.

## 3. Manual F5 checklist (generate fresh decks; don't rely on files from Sasha's PC)

| Task | Deck | Check |
|---|---|---|
| Common | Both | Opens with no repair prompt; F5 runs through the named slides |
| K2.1 | QA | Stats slide shows all six statistics with full labels; Speaker Rotation shows all dates and names; text complete, title case |
| K2.2 | Kronos | In F5, **Start Presentation** opens the bundled `.pptx` (record any security prompt) |
| K2.2 / K2.7 | QA | A slide with a missing attachment shows **No presentation uploaded**, with no dead button |
| K3.5 | Kronos Weekly and R&T | "N Years In BNI" shows the right value, stays clear of the timer and footer; timer plays |
| K3.1 / K3.2 | QA | A departed role holder does not appear; numbering matches the slide positions |
| K3.4 | QA | Champions pages split 2+2 / 4+3 / 4+4 with equal photo sizes |
| K1.4 | App | Delete a copy, Undo, then restore from "Deleted slides" (screen recording) |
| K3.3 | Kronos | Club slides (Silver, Gold, Vilfredo, Double/Four Diamonds, Green Smiley) are A→Z, names only |
| K4.1 / K4.2 | App + deck | QA public R&T page asks for the PIN; the swapped R&T numbers look right in F5 |
| K3.6 | Production | Ask Sasha to have Neeraj or Bhagyesh save one assignment |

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

Staging sends no emails (`DISABLE_EMAILS` is on purpose, because staging holds real member data). OTP codes can't be received there. Test profile flows on qa-test with OTP switched off; ask Sasha to switch it.

## 7. Open owner decisions (don't build around these; wait)

| Item | Status |
|---|---|
| First-profile fix for production (hotfix `64dea749`, built and proven on staging) | Sasha decides the release |
| PALMS name-matching: 5 differences (!457) | Recommendation: reject, fix name normalisation first |
| Arpit Shah sponsor identity | Parked |
| Showrunners Neeraj and Bhagyesh also have the Settings page | Optional removal |
| Remove Zoho from the project | Only when Sasha asks |
| K4.1 release note: production Kronos has no public PIN | Staging change keeps no-PIN chapters' pages open; R&T upload still needs a PIN |
