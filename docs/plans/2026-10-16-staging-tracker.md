# Kronos staging tracker: pathways K and S

> Living tracker. Codex/coordinator update rows here and push to branch docs/plans-20261013 (never to main/next).

**Last updated:** Fri 16 Oct 2026, 18:43 IST, by Codex, from current receipts and owner 14:45 steer.
**Staging:** `740df5cf` (next), healthy. **Production (owner release):** `64dea749` (main), pipeline2528, deployed17:41; includes first-profile fix. Codex performs no production action.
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
| 🟡 | K1.1 | Deck follows Slide Manager order; numbers update | !463 | pending | Owner17:45 diagnosis complete: all23 omitted definitions explained by historical inputs (8 empty roles/9 missing media/2 interleave-only/4 conditional). All3 actual decks emitted requested order; no small bug. Literal definition-to-physical-run comparison remains false; manual acceptance pending. !463 reconciliation evidence attached. |
| ✅ | K1.2 | Download PPT button matches the server rule | !463 | pending | SC1–SC3 pass |
| ✅ | K1.3 | Linked role shown on custom slides | !463, !470 | pending | 9bf62baf !470 note3508: populated linked badge+slide-health role exact, unlinked No role linked, correct Assignments links. Existing empty-role warning priority retained. UI-only/source-test SC3; no new deck. Fixtures restored/archived, lease valid; manual pending. |
| ✅ | K1.4 | Delete copies, Undo, 30-day restore | !452 | pending | SC1–SC4 pass on f15bde61; screen recording pending |
| ✅ | K2.1 | Text never cut (Speaker Rotation, stats) | !456 | pending | SC1–SC4 pass |
| ✅ | K2.2 | Embedded PowerPoint launches; no fake .pptx | !456 | pending | F5 click on the embed slide is a manual check |
| 🟡 | K2.3 | Birthday photo crop | !456, !472 | pending | Live21ae30b2 !456 note3536: approved synthetic Aster submission200; Birthday132 uses saved crop, Weekly57 emits zero crop (SC1 FAIL). OTP restored true/PIN/emails preserved; portrait/crop/DOB/product photo retained for handover. |
| 🟡 | K2.4 | Photo-video background uses the slide colour | !453 | pending | Live21ae30b2 !453 note3537: product photo movie verified alongside timer; black padding matches actual black panel, so nonblack theme case and render-time SC2 remain unproven. Aster approved synthetic media retained; layout restored CUSTOM; OTP on. |
| 🚀 | !472 | First-profile canonical names and schema alignment | !472; hotfix64dea749 | n/a | Owner released production64dea749, pipeline2528, deployed17:41. Staging first-profile proof PASS21ae30b2 note3520; canonical names persisted, submission rejected, pending0, photo not approved. qa-test OTP restored before owner17:45 steer. |
| ✅ | K2.5 | Media guard tests | !453 | n/a | Test-only task |
| ✅ | K2.7 | Skipped-slide warning shows the real cutoff | !453 | pending | Note 3460 |
| ✅ | K3.1 | Departed holder doesn't block Assignments | !454 | pending | Evidence !454 note3487: inactive-holder badge; ordinary assignment save200; owned inactive holder remove200. Kestrel ACTIVE restored and original IDs/fields exact. Manual recording pending. |
| ✅ | K3.2 | Active members only on role and sponsor slides | !454 | pending | Evidence !454 note3487: Kestrel absent entire146-slide deck; role/sponsor numbering stale=false and exact. Native16/20 checked; same f15bde61. Manual pending. |
| ✅ | K3.3 | Club slides: active, A→Z, names only | !463 | pending | Live740df5cf: all6 club slides26-31 populated; A-Z/names-only/photos PASS, qualified inactive Dune excluded; native PNGs inspected. Dune restored ACTIVE/exact fields; lease released. 20 synthetic activity rows/import batch/scores retained; manual F5 remains checklist. !454 evidence attached. |
| ✅ | K3.4 | Champions 2+2 / 4+3 / 4+4 | !454 | pending | Evidence !454 note3487: actual2+2/4+3/4+4,19equal-size photos, six native PNGs. Temporary holder/role/slide fixtures restored or archived; original assignment IDs/fields exact. Manual pending. |
| ✅ | K3.5 | Tenure look, R&T, under-1-year case | !454 | pending | !423 kept; !420/!422 closed |
| 🚀 | K3.6 | Showrunner manages assignments | !467, hotfix 67f3b924 | owner check | On production 16 Oct 12:51. Neeraj and Bhagyesh already have Assignments |
| ✅ | K4.1 | R&T page PIN checked on the server | !464, !471 | pending | 9bf62baf live browser/API PASS: !471 note3505/!464 note3506; wrong6th429, real601s wait then200, Secure/HttpOnly/Lax12h cookie,57 absent/tampered/removed denials; CA PIN preview masked. No-PIN legacy200, R&T401. Lease released valid. |
| ✅ | K4.2 | R&T number swap engine | !464, !468 | pending | Deployed engine PASS on9bf62baf: !468 note3501, HTTP200 real145-slide QA deck20 swaps/318 otherparts exact; duplicate+miss variant17 swaps/321 otherparts exact. Native102/104/105 inspected; F5 manual pending. |
| 🟡 | K4.3 | R&T public page: upload, download, log | !464 | pending | Final740df5cf app OCI revision label also null; approved private-v2 lock adapter requires observed full SHA. Existing-tool gate blocked; no fixture/lock applied, upload-results-log-download unproven (!464 note3543). K4.4 stays Khushi. |
| ⛔ | K4.4 | R&T end-to-end (synthetic QA lock) | — | pending | Existing-tool feasibility time-box closed: reviewed controller lacks implemented live-state observer, initialized run and two fresh READY deck bindings. No lock applied; full two-deck public flow unproven. |
| 🟡 | K5.1 | Loader on all four screens | !458, !470 | pending | [!458 note3525](https://gitlab.letsdoitsmartly.com/tds/kronos/-/merge_requests/458#note_3525), !470 note3527: 21ae30b2 failure light/dark, reconnect, Header/PPT Builder running/Ready, strict resume, ETA/ZIP wording PASS. Full state/theme matrix unproven; Showrunner reused READY; active dark capture too late. All jobs terminal, lease released valid17:33. |
| ⛔ | K6.1 | Central Global/India stats | ? | pending | No central store/edit API, override precedence or legacy-value migration implemented; cross-chapter proof unavailable. |
| 🟡 | K6.2 | Showrunner presentation parity | !467, !474 | pending | Live740df5cf !474: sole-SR Settings/Profile menu hidden, privileged APIs403 and presentation APIs200. Original mixed SR+extended-lt still shows menu; Connect Now targets/settings; page matrix302/307 and limited grants. Role/assignments/grants restored; lease released; evidence attached. |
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
| 🟡 | S4.1 | Database port closed to the network | !459 | Owner17:45 conditional check: latest Astra3297 has4 findings; revised local bundle lacks accepted closure/current seal and concrete reviewed rollback session. Prerequisite not established; no activation or DB recreation; runtime/LAN5433 proof unexecuted. |
| ✅ | S4.3 | Block SVG uploads | !464 | Live21ae30b2 !464 note3538: SVG400, disguised SVG-as-JPEG400, real JPEG200 and PNG200; actual scoped upload responses. Lease valid/released; OTP restored. Synthetic upload objects retained. |
| ✅ | S4.4 | LT page paths normalised | !455 | SC2 pass |
| ⛔ | S5.1 | Add Member with exact-name auto-link | !457 | Same as S2.2 |
| ✅ | S5.5 | Super Admin lands on a live chapter | !455 | Coordinator Super Admin proof: !455 note3523, SC1-SC5 PASS on staging21ae30b2. |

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

✅ 21 · 🟡 7 · 🔄 0 · ⛔ 7 · 🚀 2 · 🚫 1 · ⏸️ 22 · ⬜ 4

## Next actions (in order)

Owner17:45: finish only these merged partial items, 30?60minutes each, then final status, release leases, inventory retained synthetic data and stop. Blocked/deferred/unstarted work belongs to Khushi under `docs/plans/2026-10-17-khushi-handover.md`; do not start it.

1. K5.1 group closed partial with !458 note3525/!470 note3527; no jobs remain running. K1.1 diagnosis, K2.3/K2.4 authorized synthetic member submissions/approval, K3.3 qualifying synthetic members, K4.3 one approved synthetic-lock flow, K6.2 Settings-link fix and denial matrix, S4.3 upload MIME proof are the remaining bounded lane.
2. S4.1 conditional gate checked: no accepted closure/current sealed activation bundle and concrete reviewed rollback; stays yellow, no activation.
3. !473 main-to-next merged18:01 as503d49f1 (Argon OK/CI2532 green); !474 Settings navigation merged18:08 as740df5cf (Argon OK/CI2536 green). Final next deployment pending; confirm health before fresh proofs. Two merges in18:00 window.
4. Coordinator restored qa-test OTP=true after the synthetic submissions/proofs; PIN preserved and all member emails unchanged. Email delivery remains disabled.
5. S5.5 coordinator proof is green. First-profile fix is owner-released on production64dea749. Backend implementation stays paused; never merge !466.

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

## Retained synthetic QA data (owner handover)

- Aster Fixture01 (`ea10a820-303e-4336-abf0-49c49c3a9b1e`): approved submission `b35734f9-2b0a-4408-8f2c-6147d6b885ba`; synthetic portrait, crop x=0.35/y=0.6/zoom=1.4, DOB1990-10-24, one synthetic product photo, product video field null. These are intentionally retained for Khushi. No pending submission remains; email unchanged.
- Actual upload objects (portrait PNG, product PNG, unapproved JPEG) and submission/profile audit history remain. Full media paths and hashes are in `artifacts/pathways-20261016/k23/owner1745-live-21ae30b2/approved-fixture.json`; no cleanup job ran.
- Temporary layout probe was restored to CUSTOM. Coordinator confirms qa-test OTP=true, PIN preserved, member emails unchanged, and email delivery disabled. Lease443a267b31b24eec814e9f7f4663edda released valid on21ae30b2.
- Earlier synthetic fixtures and final club-proof additions will be reconciled below before stopping; no deletion is implied by this inventory.

## Risks

- **First-profile fix proven:** !472 on21ae30b2, note3520; first submit200/rejected/pending0/canonical names persisted and photo not approved. Coordinator confirms OTP=true, PIN and original email preserved. Main hotfix64dea749 has Argon OK, green CI2512/build-hotfix and all3 verified image tags. Production remains owner-only.

- **Staging OTP emails not delivered:** DISABLE_EMAILS is a deliberate safeguard; no provider attempt or readable OTP exists. Keep email disabled. The authorized OTP-off first-profile diagnostic and fixed-path proof are complete; no OTP-on live result is claimed.

- **Main ancestry reconciled:** !469 merged17:00:12 as a57ca7f5, exact-head CI2502 green and Argon R2 PASS; !472 then merged17:00:30 as final21ae30b2.
- **K4.1 staging release-blocker proof passed:** !471 note3505/!464 note3506: no-PIN legacy APIs200, R&T401; QA PIN/cookie/rate-limit/tamper/removal checks passed on9bf62baf.
- **K4 public-flow proof gap:** K4 proof SHA9bf62baf pipeline2500/deploy10712 succeeded. Engine proof passes; full K4.4 lacks implemented live observer and two bound fresh decks. Existing-tool feasibility time-box closed; no fixture/lock applied.
- **Manual acceptance remains pending.** The single Friday F5 checklist is ready with hash-verified retained decks. !472 is labelled `status::proven`; task rows and linked receipts are the authority for partial multi-task MRs.
- **QA OTP is restored on**, PIN preserved; eight synthetic photo fixtures retained. Coordinator confirmed staging Kronos temporary PIN removed and Viral original email restored; OTP remains false. Coordinator confirmed qa-test OTP=true and Indigo original email restored after the diagnostic.
- **One shared review blocker (P1)** holds S1.2, S2.1 and S3.1. Stale MRs !440–!442, !373 and !404 are still open.
