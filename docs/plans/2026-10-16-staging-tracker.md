# Kronos staging tracker: pathways K and S

> Living tracker. Codex/coordinator update rows here and push to branch docs/plans-20261013 (never to main/next).

**Last updated:** Fri16Oct2026, 17:35 IST, by Codex, final K dispositions and manual handoff.
**Staging:** `21ae30b2` (next), healthy. **Production:** `67f3b924` (main), healthy. Production carries the K3.6 Showrunner fix and the 524 fix.
**Plans:** `docs/plans/2026-10-14-pathway-K-khushi-antigravity.md`, `docs/plans/2026-10-14-pathway-S-sasha-codex.md`, `docs/plans/2026-10-14-shared-rules-wed-fri.md`. **Status authority:** this git tracker. Local evidence files remain receipts; local status copies are no longer updated.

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
| 🟡 | K1.1 | Deck follows Slide Manager order; numbers update | !463 | pending | [Evidence note3466](https://gitlab.letsdoitsmartly.com/tds/kronos/-/merge_requests/463#note_3466): emitted current/saved order exact;23 enabled zero outputs unresolved; time-box closed; effective sections restored, explicit list retained. |
| ✅ | K1.2 | Download PPT button matches the server rule | !463 | pending | SC1–SC3 pass |
| ✅ | K1.3 | Linked role shown on custom slides | !463, !470 | pending | 9bf62baf !470 note3508: populated linked badge+slide-health role exact, unlinked No role linked, correct Assignments links. Existing empty-role warning priority retained. UI-only/source-test SC3; no new deck. Fixtures restored/archived, lease valid; manual pending. |
| ✅ | K1.4 | Delete copies, Undo, 30-day restore | !452 | pending | SC1–SC4 pass on f15bde61; screen recording pending |
| ✅ | K2.1 | Text never cut (Speaker Rotation, stats) | !456 | pending | SC1–SC4 pass |
| ✅ | K2.2 | Embedded PowerPoint launches; no fake .pptx | !456 | pending | F5 click on the embed slide is a manual check |
| 🟡 | K2.3 | Birthday photo crop | !456, !472 | pending | CA crop/DOB editor absent; member-submission path excluded for crop proof. Separate first-profile !472 PASS21ae30b2 note3520: submit200/rejected/pending0/canonical names/photo not approved. OTP=true/PIN set/original email readback confirmed. Main hotfix64dea749 CI2512+3 images ready; owner release only. |
| 🟡 | K2.4 | Photo-video background uses the slide colour | !453 | pending | No direct CA editor/API supports productPhotos; productPhotos-only PUT400 after unsupported fields are stripped. CA portrait save200 is supported, but cannot establish product-video background; member submission path excluded by owner. |
| ✅ | !472 | First-profile canonical names and schema alignment | !472; hotfix64dea749 | n/a | PROVEN21ae30b2, [note3520](https://gitlab.letsdoitsmartly.com/tds/kronos/-/merge_requests/472#note_3520): first submit200, rejected, pending0, canonical names stored, photo not approved; OTP=true/PIN preserved/original email confirmed. Hotfix64dea7496b33769cd866708be09b71401ca9931a, Argon OK, CI2512/build-hotfix green, app/ppt-service/worker tags64dea749 verified; owner production decision only. |
| ✅ | K2.5 | Media guard tests | !453 | n/a | Test-only task |
| ✅ | K2.7 | Skipped-slide warning shows the real cutoff | !453 | pending | Note 3460 |
| ✅ | K3.1 | Departed holder doesn't block Assignments | !454 | pending | Evidence !454 note3487: inactive-holder badge; ordinary assignment save200; owned inactive holder remove200. Kestrel ACTIVE restored and original IDs/fields exact. Manual recording pending. |
| ✅ | K3.2 | Active members only on role and sponsor slides | !454 | pending | Evidence !454 note3487: Kestrel absent entire146-slide deck; role/sponsor numbering stale=false and exact. Native16/20 checked; same f15bde61. Manual pending. |
| 🟡 | K3.3 | Club slides: active, A→Z, names only | !463 | pending | Proven on real data (33 cards); QA clubs empty |
| ✅ | K3.4 | Champions 2+2 / 4+3 / 4+4 | !454 | pending | Evidence !454 note3487: actual2+2/4+3/4+4,19equal-size photos, six native PNGs. Temporary holder/role/slide fixtures restored or archived; original assignment IDs/fields exact. Manual pending. |
| ✅ | K3.5 | Tenure look, R&T, under-1-year case | !454 | pending | !423 kept; !420/!422 closed |
| 🚀 | K3.6 | Showrunner manages assignments | !467, hotfix 67f3b924 | owner check | On production 16 Oct 12:51. Neeraj and Bhagyesh already have Assignments |
| ✅ | K4.1 | R&T page PIN checked on the server | !464, !471 | pending | 9bf62baf live browser/API PASS: !471 note3505/!464 note3506; wrong6th429, real601s wait then200, Secure/HttpOnly/Lax12h cookie,57 absent/tampered/removed denials; CA PIN preview masked. No-PIN legacy200, R&T401. Lease released valid. |
| ✅ | K4.2 | R&T number swap engine | !464, !468 | pending | Deployed engine PASS on9bf62baf: !468 note3501, HTTP200 real145-slide QA deck20 swaps/318 otherparts exact; duplicate+miss variant17 swaps/321 otherparts exact. Native102/104/105 inspected; F5 manual pending. |
| 🟡 | K4.3 | R&T public page: upload, download, log | !464 | pending | SC1 live PASS9bf62baf: opening time shown and actual PPTX upload409 before lock (!464 note3506). Post-lock upload/results/log/download still unproven; approved fixture observer/run bindings unavailable. |
| ⛔ | K4.4 | R&T end-to-end (synthetic QA lock) | — | pending | Existing-tool feasibility time-box closed: reviewed controller lacks implemented live-state observer, initialized run and two fresh READY deck bindings. No lock applied; full two-deck public flow unproven. |
| 🟡 | K5.1 | Loader on all four screens | !458, !470 | pending | [!458 note3525](https://gitlab.letsdoitsmartly.com/tds/kronos/-/merge_requests/458#note_3525), !470 note3527: 21ae30b2 failure light/dark, reconnect, Header/PPT Builder running/Ready, strict resume, ETA/ZIP wording PASS. Full state/theme matrix unproven; Showrunner reused READY; active dark capture too late. All jobs terminal, lease released valid17:33. |
| ⛔ | K6.1 | Central Global/India stats | ? | pending | No central store/edit API, override precedence or legacy-value migration implemented; cross-chapter proof unavailable. |
| 🟡 | K6.2 | Showrunner presentation parity | !467 | pending | K3.6 proves assignments; full presentation parity and Settings/Users/Billing/BNI denial matrix unproven; Settings link still exposed. |
| 🚫 | !466 | Khushi's visitor-cell fitting MR | !466 | — | Owner: never merge. Actual title is visitor-cell fitting; targets main from old batch branch. Khushi owns closure. |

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
| S7.1 | Hide inactive, archive after 30 days | — |
| S7.2 | Audit log | — |
| S7.3 | Chapter TLR module | Owner's list of reports |
| S7.4 | History completeness | Join-date source |

## Totals

✅ 19 · 🟡 10 · 🔄 0 · ⛔ 7 · 🚀 1 · 🚫 1 · ⏸️ 22 · ⬜ 4

## Next actions (in order)

1. **Khushi/owner:** run the single manual checklist at `artifacts/pathways-20261016/MANUAL-POWERPOINT-CHECKLIST.md`. It contains exact deck paths/hashes/slides for F5 playback, full-screen readability and real member/photo identity only. All active K rows now have an automatic result or explicit yellow/blocked disposition; no proof lease is active.
2. **Owner:** decide production release of first-profile hotfix `64dea7496b33769cd866708be09b71401ca9931a`. [CI2512](https://gitlab.letsdoitsmartly.com/tds/kronos/-/pipelines/2512), build-hotfix and all three image tags are green/verified; Argon OK. !472 is proven on21ae30b2; qa-test OTP=true, PIN/original email preserved. Codex does not push main or deploy production.
3. **Codex:** owner checkpoint reports at18:30 and20:00 remain scheduled. No additional code/fixture work is running. Backend remains paused; !466 must not merge.

## Owner decisions and actions

| | Item | Recommendation |
|---|---|---|
| ✅ | K1.3 label | Approved14:45: "No role linked" |
| ✅ | K5.1 wording fix plus time line | Approved14:45 |
| ⛔ | PALMS 5 differences (!457) | Reject; fix the name normalisation first |
| ⏸️ | Arpit Shah sponsor identity | Parked until the rest passes |
| ⬜ | Khushi closes !466 | — |
| ⬜ | Manual F5 checks (`MANUAL-POWERPOINT-CHECKLIST.md`) | Khushi or owner |
| ⬜ | K3.6 production check with Neeraj or Bhagyesh | Save one assignment |
| ⬜ | Remove "Settings" from the two Showrunners | Optional; they can see the page but cannot save |

## Owner 14:45 execution rules

By20:00 each active K row must be ✅ or 🟡/⛔ with one-line reason. Maximum4 workers;30minutes per unresolved criterion; simplest actual evidence; no further proof-tool expansion. Argon high reviews except Astra for K4, maximum2 rounds/MR. Merge up to3 per16:00/17:00 window; confirm served SHA after deployment. No production, seed/cleanup jobs, or !466 merge. Backend remains paused. Owner status at16:10,17:10,18:30,20:00.

## Risks

- **First-profile fix proven:** !472 on21ae30b2, note3520; first submit200/rejected/pending0/canonical names persisted and photo not approved. Coordinator confirms OTP=true, PIN and original email preserved. Main hotfix64dea749 has Argon OK, green CI2512/build-hotfix and all3 verified image tags. Production remains owner-only.

- **Staging OTP emails not delivered:** DISABLE_EMAILS is a deliberate safeguard; no provider attempt or readable OTP exists. Keep email disabled. The authorized OTP-off first-profile diagnostic and fixed-path proof are complete; no OTP-on live result is claimed.

- **Main ancestry reconciled:** !469 merged17:00:12 as a57ca7f5, exact-head CI2502 green and Argon R2 PASS; !472 then merged17:00:30 as final21ae30b2.
- **K4.1 staging release-blocker proof passed:** !471 note3505/!464 note3506: no-PIN legacy APIs200, R&T401; QA PIN/cookie/rate-limit/tamper/removal checks passed on9bf62baf.
- **K4 public-flow proof gap:** K4 proof SHA9bf62baf pipeline2500/deploy10712 succeeded. Engine proof passes; full K4.4 lacks implemented live observer and two bound fresh decks. Existing-tool feasibility time-box closed; no fixture/lock applied.
- **Manual acceptance remains pending.** The single Friday F5 checklist is ready with hash-verified retained decks. !472 is labelled `status::proven`; task rows and linked receipts are the authority for partial multi-task MRs.
- **QA OTP is restored on**, PIN preserved; eight synthetic photo fixtures retained. Coordinator confirmed staging Kronos temporary PIN removed and Viral original email restored; OTP remains false. Coordinator confirmed qa-test OTP=true and Indigo original email restored after the diagnostic.
- **One shared review blocker (P1)** holds S1.2, S2.1 and S3.1. Stale MRs !440–!442, !373 and !404 are still open.
