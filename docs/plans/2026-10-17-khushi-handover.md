# Handover to Khushi: Kronos staging work from Sat 17 Oct 2026

Written Fri16Oct2026 by the coordinator; Friday bounded close-out reconciled by Codex at18:47 IST.

From Saturday you run the Kronos work: building, and the first level of verification. Sasha will only step in when you're blocked on something you can't resolve yourself (see section 6).

## 1. Where things stand

- **Status:** the live tracker is `docs/plans/2026-10-16-staging-tracker.md` on branch `docs/plans-20261013`. It is the single source of truth. Update a row every time a task changes state, and push to that branch only (no MR, no pipeline).
- **Staging** (`next`) = `https://staging.letsdoitsmartly.com`, currently `740df5cf` (pipeline2540/deploy10788 successful; same-SHA health).
- **Production** (`main`) = `https://bni.letsdoitsmartly.com`, owner-released `64dea749` at17:41, pipeline2528. It carries the first-profile fix, 524 fix and K3.6. **You never touch `main` or production.**
- **Plans and rules:** `docs/plans/2026-10-14-pathway-K-khushi-antigravity.md` (your tasks and success criteria), `docs/plans/2026-10-14-pathway-S-sasha-codex.md` (backend tasks), and `docs/plans/2026-10-14-shared-rules-wed-fri.md` (rules). All three are on the same branch.
- **Test chapter on staging:** `qa-test` ("QA Test"). It has20 synthetic members, retained qualifying club data/photos, roles, seating and a public PIN; OTP is restored on. The tracker inventories retained proof data. Do all your data-changing tests there, never on Kronos.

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
| K5.1 | Friday group finished partial: failure light/dark, reconnect, Header/PPT Builder running/Ready and strict resume passed on21ae30b2. Complete four-screen state/theme matrix remains; !458 note3525 / !470 note3527. |
| K1.1 | All23 omissions explained as expected; no small bug found. Emitted order passed; literal definition-to-output equality is false and manual acceptance remains. !463 note3541. |
| K3.3 | Automatic PASS on740df5cf: populated slides26?31, active-only/A?Z/names-only/photos. Retained fixtures are ready; only manual F5/real-photo identity remains. !463 note3547. |
| K2.3 | Member submit/approve works after !472. Actual mismatch: Birthday132 applies Aster crop; Weekly57 ignores it. Fix/re-prove that difference; !456 note3536. |
| K2.4 | Actual product-photo MP4 exists. Black padding on an actual black panel is nondiscriminating; nonblack panel case and render-time SC2 remain. !453 note3537. |
| K4.3 | Actual740df5cf app image OCI revision label is null; approved private-v2 lock tooling requires observed full SHA. No lock applied. See !464 note3543 and local K43-OWNER1745-PREP.md. |
| K4.4 | The R&T end-to-end flow is unproven. The real proof is possible after the **Tue 20 Oct 21:30** R&T lock (Kronos on staging). Plan the run for Tuesday night or Wednesday morning. |
| K6.2 | !474 merged/deployed; sole-SR menu hide/API denials pass. Original QA has showrunner+extended-lt and still sees Settings/Profile; Connect Now still targets/settings. Restricted pages redirect; limited grants also redirect Assignments/Roles/Profile Reviews. !474 note3546. |

### P2: new work
- **K6.1:** central Global/India stats (large; nothing built yet).
- **K1.5:** convert existing slide copies (deferred).
- **K2.6:** deck size and speed measurement (deferred).

### Backend (S tasks): not yours unless Sasha says so
S2.1, S2.2/S5.1, S3.1 and S1.2 are blocked on a review finding or an owner decision; see the tracker. The 22 deferred tasks stay deferred until Sasha picks them.

## 3. One manual F5 checklist

Use [the final Windows PowerPoint checklist](2026-10-16-manual-powerpoint-checklist.md). It contains only playback, full-screen readability and real-person/photo identity checks that automation cannot establish, with retained exact deck hashes/physical slides. Preserve bundled directories when sharing the owner-PC files. Fresh decks require their own SHA/data binding; they do not replace the retained proof fixtures automatically.

All eight owner17:45 items have final dispositions in the tracker. K3.3/S4.3 passed live; K1.1 diagnosis is complete; the other incomplete criteria are named. All proof leases are released. qa-test OTP=true/PIN preserved, all20 members ACTIVE, zero pending submissions, original roles/assignments/page grants restored. Email delivery remains disabled. No production/seed/cleanup action or !466 merge occurred.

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
| First-profile production fix | Owner released64dea749 at17:41, pipeline2528; no further Codex production action |
| PALMS name-matching: 5 differences (!457) | Recommendation: reject, fix name normalisation first |
| Arpit Shah sponsor identity | Parked |
| Showrunner Settings navigation | !474 narrow case passed; mixed-designation/banner/page-grant gaps remain in K6.2 |
| Remove Zoho from the project | Only when Sasha asks |
| K4.1 release note: production Kronos has no public PIN | Staging change keeps no-PIN chapters' pages open; R&T upload still needs a PIN |
