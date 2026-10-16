# Kronos staging tracker: pathways K and S

> Living tracker. Codex/coordinator update rows here and push to branch docs/plans-20261013 (never to main/next).

**Last updated:** Fri 16 Oct 2026, 14:30 IST, by the coordinator, from an independent check against GitLab, staging and production.
**Staging:** `f15bde61` (next), healthy. **Production:** `67f3b924` (main), healthy. Production carries the K3.6 Showrunner fix and the 524 fix.
**Plans:** `docs/plans/2026-10-14-pathway-K-khushi-antigravity.md`, `docs/plans/2026-10-14-pathway-S-sasha-codex.md`, `docs/plans/2026-10-14-shared-rules-wed-fri.md`. **Codex detail:** `artifacts/pathways-20261014/S-STATUS.md` and `KNOWN-GAPS-2026-10-15.md` (local to the owner's PC, not in git).

**How to update:** change a row's status and note when it changes. Bump "Last updated". Keep the totals in step.

## Legend

| Mark | Meaning |
|---|---|
| ✅ | Merged, on staging, task-level automatic proof passed. The manual PowerPoint (F5) check may still be pending; see the "Manual" column. |
| 🟡 | Merged and on staging, but the proof is incomplete or partial |
| 🔄 | Being worked right now |
| ⛔ | Blocked (the blocker is named) |
| ⬜ | Not started |
| ⏸️ | Deferred by the owner (not cancelled) |
| 🚫 | Do not merge, or cancelled |
| 🚀 | Released to production |

A generic whole-deck proof does not make a task ✅. A task is fully DONE only when both the automatic and the manual proof pass on the same staging SHA.

## K: PPT and UI (owner priority)

| | Task | What | MR | Manual | Note / blocker |
|---|---|---|---|---|---|
| 🔄 | K1.1 | Deck follows Slide Manager order; numbers update | !463 | pending | Live proof (K1-Final lease) running 14:10–14:40 |
| ✅ | K1.2 | Download PPT button matches the server rule | !463 | pending | SC1–SC3 pass |
| 🔄 | K1.3 | Linked role shown on custom slides | !463 | pending | Shows "Unmapped"; owner wants "No role linked". Fix MR to follow |
| ✅ | K1.4 | Delete copies, Undo, 30-day restore | !452 | pending | SC1–SC4 pass on f15bde61; screen recording pending |
| ✅ | K2.1 | Text never cut (Speaker Rotation, stats) | !456 | pending | SC1–SC4 pass |
| ✅ | K2.2 | Embedded PowerPoint launches; no fake .pptx | !456 | pending | F5 click on the embed slide is a manual check |
| 🔄 | K2.3 | Birthday photo crop | !456 | pending | Live crop pair next; QA OTP turned off for this |
| 🔄 | K2.4 | Photo-video background uses the slide colour | !453 | pending | Live capture next |
| ✅ | K2.5 | Media guard tests | !453 | n/a | Test-only task |
| ✅ | K2.7 | Skipped-slide warning shows the real cutoff | !453 | pending | Note 3460 |
| 🔄 | K3.1 | Departed holder doesn't block Assignments | !454 | pending | Live scenario next |
| 🔄 | K3.2 | Active members only on role and sponsor slides | !454 | pending | Live scenario next |
| 🟡 | K3.3 | Club slides: active, A→Z, names only | !463 | pending | Proven on real data (33 cards); QA clubs empty |
| 🔄 | K3.4 | Champions 2+2 / 4+3 / 4+4 | !454 | pending | Needs synthetic photos on QA |
| ✅ | K3.5 | Tenure look, R&T, under-1-year case | !454 | pending | !423 kept; !420/!422 closed |
| 🚀 | K3.6 | Showrunner manages assignments | !467, hotfix 67f3b924 | owner check | On production 16 Oct 12:51. Neeraj and Bhagyesh already have Assignments |
| 🟡 | K4.1 | R&T page PIN checked on the server | !464 | pending | QA PIN set; cookie, rate-limit and tamper checks not run |
| ⛔ | K4.2 | R&T number swap engine | !464 | pending | Fails on a real deck ("Patched XML differs"); fix MR not opened |
| ⛔ | K4.3 | R&T public page: upload, download, log | !464 | pending | Waits for K4.2 |
| ⛔ | K4.4 | R&T end-to-end (synthetic QA lock) | — | pending | Waits for K4.2; tooling reviewed |
| ⛔ | K5.1 | Loader on all four screens | !458 | pending | Failed/Ready wording off-spec; fix MR plus "Usually takes about 3 to 4 minutes." line to come |
| 🚫 | !466 | Khushi's Showrunner MR | !466 | — | Targets main, old branch, too broad. Close it; replaced by K3.6 |

## S: backend (waits until the UI work is proven)

| | Task | What | MR | Note / blocker |
|---|---|---|---|---|
| ✅ | S1.1 | CI protection, staging SHA receipt | !450 | Owner pipeline screenshot pending |
| ⛔ | S1.2 | Stabilise flaky test suites | !462 | Same review blocker (P1) as S3.1 |
| ✅ | S1.3 | Shared proof tools | !450 | Screenshot from Khushi's PC pending |
| ✅ | S1.6 | Hotfix route to production | !450 | Used for the K3.6 release |
| ✅ | S1.7 | Chapter creation fix and role defaults | !460 | QA Test created |
| ⛔ | S2.1 | Sponsor import works again | !465 | 3 review findings; depends on S3.1. Arpit Shah identity parked |
| ⛔ | S2.2 | Admin-removed members stay removed | !457 | Owner decision: 5 PALMS differences |
| ⛔ | S3.1 | Retry after a rejected submit | !461 | Review finding: import time can masquerade as download time across the cutoff |
| 🟡 | S4.1 | Database port closed to the network | !459 | Code merged; not switched on on staging |
| 🟡 | S4.3 | Block SVG uploads | !464 | Not exercised live |
| ✅ | S4.4 | LT page paths normalised | !455 | SC2 pass |
| ⛔ | S5.1 | Add Member with exact-name auto-link | !457 | Same as S2.2 |
| 🟡 | S5.5 | Super Admin lands on a live chapter | !455 | Needs the coordinator's Super Admin check |

## ⏸️ Deferred by the owner (Thu 15 Oct 22:00)

| Task | What |
|---|---|
| K1.5 | Convert existing slide copies |
| K2.6 | Deck size and speed measurement |
| S1.4 | Housekeeping (stale MRs, test accounts) |
| S1.5 | Database builds from empty (CI) |
| S2.3 | Role holders kept unless two reports agree |
| S2.4 | Duplicate members (Jinal) |
| S2.5 | Lifetime parser |
| S2.6 | Manual PALMS upload keeps totals |
| S2.7 | Strict dates |
| S3.2 | Automation follow-ups |
| S3.3 | 12 months of history |
| S3.4 | Fetch speed |
| S4.2 | Zoho credentials. Owner 16 Oct: remove Zoho entirely, only when the owner asks |
| S4.5 | Isolation checks |
| S5.2 | Photos replaced, never removed |
| S5.3 | Profile validation |
| S5.4 | Checks H01/H03/H06/H09/H11/O01 |
| S6.1 | Never free (₹1 minimum) |
| S6.2 | Setup service pre-ticked |
| S6.3 | Purchase text and trial |
| S6.4 | Membership fee required |
| S6.5 | Live card payment checks (owner) |

## ⬜ Friday scope (not started)

| Task | What | Waiting on |
|---|---|---|
| K6.1 | Central Global/India stats | — |
| K6.2 | Showrunner = Chapter Admin for presentation work | K3.6 covers assignments only |
| S7.1 | Hide inactive, archive after 30 days | — |
| S7.2 | Audit log | — |
| S7.3 | Chapter TLR module | Owner's list of reports |
| S7.4 | History completeness | Join-date source |

## Totals

✅ 12 · 🟡 5 · 🔄 7 · ⛔ 9 · 🚀 1 · 🚫 1 · ⏸️ 22 · ⬜ 6

## Next actions (in order)

1. **Codex:** finish K1-Final and post the K1.1/K1.3 evidence on !463.
2. **Codex:** open the K4 swap fix MR now, merge in the 16:00 or 17:00 window, then K4.4 and the K4.1 cookie/rate-limit/tamper proofs.
3. **Codex:** K2.3, K2.4, K3.1, K3.2, K3.4 live proofs. Then the coordinator turns QA OTP back on.
4. **Codex:** K1.3 ("No role linked") and K5.1 (spec wording plus the time line) fix MR.
5. **Codex:** merge `main` back into `next` (4 conflicts) so the next release can fast-forward.
6. **Coordinator:** S5.5 Super Admin landing check on staging.

## Owner decisions and actions

| | Item | Recommendation |
|---|---|---|
| ⬜ | K1.3 label | "No role linked" |
| ⬜ | K5.1 wording fix plus time line | Approve |
| ⛔ | PALMS 5 differences (!457) | Reject; fix the name normalisation first |
| ⏸️ | Arpit Shah sponsor identity | Parked until the rest passes |
| ⬜ | Khushi closes !466 | — |
| ⬜ | Manual F5 checks (`MANUAL-POWERPOINT-CHECKLIST.md`) | Khushi or owner |
| ⬜ | K3.6 production check with Neeraj or Bhagyesh | Save one assignment |
| ⬜ | Remove "Settings" from the two Showrunners | Optional; they can see the page but cannot save |

## Risks

- **main has diverged from next** after the hotfix (4 conflicting files). This must be merged back before the next production release.
- **K4 may not finish today:** the swap defect has no fix MR yet, and K4.4 needs the fix, the PIN, a lock and two decks.
- **No manual proof yet** on any row. Labels lag: only !467 is `status::proven`.
- **QA OTP is off** and synthetic fixtures are retained. Restore OTP after the photo proofs.
- **One shared review blocker (P1)** holds S1.2, S2.1 and S3.1. Stale MRs !440–!442, !373 and !404 are still open.
