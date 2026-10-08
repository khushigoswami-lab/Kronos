# GoGreen / BNI: delivery roadmap, phase by phase (8 Oct 2026)

**For:** the developer who builds this, phase by phase, and the owner (Sahil), who approves the gates.

**Built from:**
- [2026-10-07-consolidated-task-list.md](2026-10-07-consolidated-task-list.md): every task, its ID, and the owner's decisions.
- [docs/ux/workflows/](../ux/workflows/README.md): ten UX journey drafts, W1–W10.
- [2026-10-07-environment-swap-plan.md](2026-10-07-environment-swap-plan.md) and [2026-10-07-ci-speed-plan.md](2026-10-07-ci-speed-plan.md): platform work.

Task IDs (A01, K04, …) refer to the task list. Owner decisions recorded there are binding.

## How to work a task (every phase)

1. **Check before building.** Many items were worked on between 1 and 6 Oct, but none counts as done until it is verified. For each task, first check the current state on staging. If it already works, record the evidence and close it. If it doesn't, fix it.
2. **Test first.** Write a failing test, fix the code, and the test passes. Run the gates in [AGENT_EXECUTION_GUIDE.md](../AGENT_EXECUTION_GUIDE.md): lint, tsc, unit tests, build.
3. **One merge request per concern,** to `next`. A merge to `next` deploys to **staging** (staging.letsdoitsmartly.com, behind the @technodoc.in login, with a scrubbed copy of production). A merge from `next` to `main` deploys to **production** (bni.letsdoitsmartly.com).
4. **Three-part verification. A task passes only when all three are done:**
   - (a) **Technical evidence:** test output, logs, database state, a rendered deck.
   - (b) **Testing by people in each real role:** the owner's team, logged in as admin, VP, Showrunner or member.
   - (c) **The developer's own visual walkthrough on staging.**
5. **UX-shaped tasks wait for Gate 1.** A task marked 🧭 changes a user journey. Its workflow (W1–W10) must first pass the UX council and owner approval. Bug fixes don't wait.

## Phase overview

| Phase | Goal | Starts when | Main tasks | Gate to finish |
|---|---|---|---|---|
| **0 Platform** (agents, in parallel) | Safe staging, fast CI, real backups | Now, partly done | A01–A08, B09–B12 | Swap verified; CI targets met |
| **1 Stop the bleeding** | The weekly deck never fails; data is correct; forms work | After the swap's Phase 4 (production on `main`) | N01, N02, F02, F07, F08, H01–H04, L04–L06, L11, L12, L15, G03, G04, F09, F10, I02 (basic), K01, K03, M08, the Wednesday-morning date default | Two Wednesday decks in a row with zero failures |
| **2 One way to do each thing** 🧭 | Remove duplicated settings and concepts so the later work has one foundation | Gate 1 approved for W3, W6 and W7 (**all approved 8 Oct**) | K09 (one deck order), W2 settings consolidation, C02 (one approval gate; W7 approved 8 Oct), a single Generate button, error messages | Every "two homes" item has one home |
| **3 The slide master** 🧭 | Layouts work like PowerPoint slide masters, with no code needed for LT21 | Gate 1 approved for W1, W2, W3 and W5 (**all approved 8 Oct**) | J01–J07, J09–J13, K04–K06, K10, K11, L01–L03, L07–L10, M01–M05, M07 | A new theme can be set up by an admin without code |
| **4 Roles, onboarding and billing** 🧭 | A new chapter can buy, set up and run on its own | Gate 1 approved for W4, W7–W10 (**all approved 8 Oct**) | C01–C04, E01–E08, D01–D10, B08, H05–H08, I02 (full), I04, M10 (after B11) | A test chapter goes from sign-up to its first deck without help |
| **5 Hardening and polish** | The rest of the backlog | Rolling | O01, O02, SW items not covered above, Q items | Backlog reviewed with the owner |

### Gate 1 status (UX council and owner approval), 8 Oct 2026

All ten workflows are approved. The UX gate is met for every phase that waited on one.

| Workflow | Gate 1 | Council run and tie-break |
|---|---|---|
| W1 Theme setup | **Approved 8 Oct** | 20261008-160052-council-ux-w1-theme-setup-ba78, First-Timer (4 of 5 critics; the accessibility critic is folded in separately) |
| W2 Layouts | **Approved 8 Oct** | 20261008-154337-council-ux-w2-layouts-6777, First-Timer (owner removed the per-role grouping override) |
| W3 Slide Manager | **Approved 8 Oct** | 20261008-154337-council-ux-w3-slide-manager-ddd0, First-Timer |
| W4 Assignments | **Approved 8 Oct** | 20261008-160052-council-ux-w4-assignments-507b, First-Timer (owner widened the Showrunner permissions) |
| W5 Seating | **Approved 8 Oct** | 20261008-160528-council-ux-w5-seating-9ae0, First-Timer |
| W6 Weekly deck prep | **Approved 8 Oct** | 20261008-153648-council-ux-w6-deck-prep-638a, Power User |
| W7 Profile review approval | **Approved 8 Oct** | 20261008-160528-council-ux-w7-profile-review-f87e, Power User |
| W8 Profile submission | **Approved 8 Oct** | 20261008-160528-council-ux-w8-profile-submission-7bca, First-Timer (4 of 5 critics; the accessibility critic is folded in separately) |
| W9 First connection | **Approved 8 Oct** | 20261008-160052-council-ux-w9-first-connection-be79, First-Timer |
| W10 Member lifecycle | **Approved 8 Oct** | 20261008-154337-council-ux-w10-member-lifecycle-b081, First-Timer |

Phases 1 and 2 can overlap: Phase 1 is bug work, Phase 2 is consolidation work.

---

## Phase 0: Platform (agents run it; the developer only needs to know the outcome)

| Item | What | Status on 8 Oct |
|---|---|---|
| A01 Swap | bni becomes production (`main`); the old kronos VM becomes staging (`next`, staging.letsdoitsmartly.com); kronos.letsdoitsmartly.com redirects to bni | Phases 1–2 done; Phase 3 (CI repoint + first staging deploy) running; Phase 4 (production on `main`) next |
| A02 CI speed | Unit-test job 17.5 → about 10 min (draft MR !376), then parallel shapes, Dockerfile fixes, shards, caches, disk policy | S1 built; merges after the swap |
| A05 Backups | Production database hourly, files every 4 h, plus a staleness alert | Planned in swap Phase 6 |
| A06 Housekeeping | Remove scratch volumes; clean up after each deploy | Planned |
| B09–B12 Security | Token rotation declined (B09); Zoho credentials out of git (B10); PIN pages checked server-side (B11); database port closed (B12) | Open |

**Why the developer cares:** from Phase 1 onwards every change goes to staging first, so nobody tests on production.

---

## Phase 1: Stop the bleeding (bugs, no UX redesign)

**Goal:** the Wednesday deck generates every time, the data on it is right, and members can submit their profiles.

| Order | Task | What "done" means |
|---|---|---|
| 1 | **N01** One bad slide must not stop the deck | Generation keeps going and the bad slide is left out with a plain warning (**decided 8 Oct:** no placeholder slide; the warning names the slide, the reason and the report cutoff). A test shows one corrupt slide in, a whole deck out. |
| 2 | **F02** Automation: "next run" jumping to 1 Nov | **Before the 14 Oct meeting.** The next run shows the correct date and the 21:30 lock runs (F01 verified). |
| 3 | **Visitor import** (found in W9/W10: the submit route rejects Visitor) | Visitor reports import, or the fetch stops asking for them |
| 4 | **F07** Sponsor import failing since 4 Oct; **F08** Upload page misreads PALMS Excel | Daily fetch stores sponsors; uploading a PALMS file gives correct numbers |
| 5 | **H01–H04** Profile form | Approving never errors (H01). Field-level error messages, never a bare "Validation error" (H02). Rejected edits come back pre-filled (H03). Submissions appear in Profile Reviews (H04). |
| 6 | **N02** Deck downloads twice | One click, one download. **Decided 8 Oct (W6):** one explicit Download button on a persistent result, no automatic download. |
| 7 | **N09** Wednesday-morning date default (bug fix, moved into Phase 1 by the owner on 8 Oct; found in the W6 draft) | On a Wednesday morning the Generate date is today's meeting, not next week's, and the meeting date used is shown beside Generate. The R&T lock lookup uses the same meeting. A test covers Tuesday, Wednesday morning and Thursday. The exact time the default moves on is still to be fixed in this task. |
| 8 | **K01 / K03** New slides missing from the deck; "no role linked" shown wrongly | Every enabled slide is in the deck with the right number; links display correctly |
| 9 | **M08** Weekly/R&T timers lost in some orders | Timers present in every order |
| 10 | **L04 / L05 / L06** Display Category, joining year, birthdays | All three show from the form data |
| 11 | **L11 / L12 / L15** Renewals boxes, Total Annual Investment overlap, slide-specific fixes | Rendered deck shows no overlaps |
| 12 | **G03 / G04** Traffic lights: Viral Shah not on page 1; card vs total mismatch | Ranking and totals consistent |
| 13 | **F09 / F10** Evolution and Green Smiley calculations | Verified against the history backfill |
| 14 | **I02 (basic)** Hand-added members (e.g. Deepak) are not switched off by the BNI fetch | The fetch leaves them alone until BNI lists them |

**Exit:** two consecutive Wednesday decks generated by the chapter admin with zero failures, plus all rows above verified (three-part).

---

## Phase 2: One way to do each thing 🧭

**Goal:** remove the duplicated concepts the UX drafts found. These are the foundation for Phase 3.

| Task | From UX drafts | Decision needed first |
|---|---|---|
| **One deck order** (K09): the Slide Manager order is the deck, and "saved decks" are removed | W3, W6 | **Decided 8 Oct (Q2): saved decks removed.** First check on staging whether any chapter has a saved deck set as default. |
| **One home per setting:** a slide's layout (3 places), subtitle under names (3), max per slide (3) | W2, W4 | **Decided 8 Oct (Q3): single vs multi is chapter-wide, with no per-role override.** Fields under photos move into the layout; the per-role subtitle setting is retired. W4 is approved: Assignments drops the subtitle and per-role capacity controls. |
| **One approval gate** (C02): server rules, button and Showrunner pages agree | W7 | **Decided 8 Oct (W7, Q4):** several approver roles are allowed (VP and/or Showrunner; admin always), with one shared queue that stops two people acting on the same profile. Approving your own profile is allowed, logged and labelled. The server's authority governs the page list and the Approve button. |
| **One Generate button** on the Showrunner page, and one download | W6 | **Decided 8 Oct:** one Generate and one persistent Download; Showrunner is the weekly home; the deck uses the live Slide Manager order; build status follows from the job (no Start build, no manual Ready or Reviewed). |
| **Errors are never silent:** copy, delete and create toasts; warnings for skipped media and unseated members | W3, W5, W7 | — |

**Gate 1:** W3, W6 and W7 are approved (8 Oct). The saved-deck removal needs the staging check first; the engineering for it (retiring saved decks, generation reading the stored Slide Manager order and each slide's enabled state) belongs to this phase, but migrating existing slides to live layouts comes first in Phase 3 (see below).

**Exit:** each item above has a single home, and the old paths redirect or are removed.

---

## Phase 3: The slide master 🧭

**Goal:** the owner's 5 Oct direction. Layouts work like PowerPoint slide masters, every member slide uses fixed positions, and themes switch without code.

**Gate 1:** W1, W2, W3 and W5 are approved (8 Oct).

**Do first (decided 8 Oct):** migrate existing slides and member settings to live layout references, with one authoritative configuration, and retire saved decks (see Phase 2 and W6). The short Layouts path (open, adjust fields, Save) cannot work while slides still hold frozen copies. The migration must surface unresolved mappings and conflicting legacy settings, preserve existing output where it maps cleanly, and be recoverable. Retire Apply, target selection, the fixed member field sets and the per-role subtitle setting. Migrating the overlapping Slide Manager sections (K11) also needs a recoverable mapping, using the most recent good deck.

**Decided 8 Oct (W2, W3):** single vs multi is chapter-wide only (no per-role override); multi covers 2 to 8, default 8. Save is explicit and live on every slide that uses a layout, with lasting Undo. Copies follow the original live (content, layout, role, people) and keep their own position and on/off switch (K04). Deleting an original with copies is blocked and lists the copies with links; a separate recoverable "Delete all" exists. A Showrunner can select roles on slides (the W4 decision gives the Showrunner the same presentation permissions as the Chapter Admin; owner's words, interpretation to confirm). Still to approve: the exact starter inventory and field mix (J10), and that the four video designs do not overlap the header or footer (J07).

**Decided 8 Oct (W1, themes):** edits are drafts, including edits to the active theme; the live theme changes only through "Use this theme", with durable recovery of the previous version and no browser confirm. Every theme has one public-logo field (prefilled; warn, do not block, if absent) used on the scoreboard, PIN page and profile form (J13). An admin builds an LT20-style theme alone, with the developer-only controls under "More options" (J03, J09). The status border is thickness first, optional per-status colours under "More options", traffic-light defaults, 12 pt for Theme B-style starting defaults, and Theme A output byte-identical (M05). Preview is automatic samples (welcome, single, group, Weekly, R&T) plus the full trial through the normal Generate and Download. The Settings "Presentation Layout Theme" card is retired. The accessibility points for the theme editor are folded in (W1 section 10).

**Decided 8 Oct (W5, seating):** active members who have no seat are appended automatically and departed members leave effective seating at once. The published order stays until replaced. Publish is separate from Generate, with persistent status, Undo and history. Extras (Power Slots, Fastest Finger First, any enabled slide) stay on the Seating page with remembered settings, calculated spacing by nearest rounding (never after the last member) and a per-extra Weekly, R&T or both choice (M07). The unused Power team marker is removed (I03). The whole page works by keyboard and assistive technology.

| Area | Tasks |
|---|---|
| Live layouts | **J01** (replace the frozen per-slide copy with live links), **J04** layout library and naming, **J07** category library (video layouts) |
| Member slides | **J05** single vs multi only, **J06** fields under photos (Name required plus any of Category, Role, Company), **L01–L03** fixed positions and sizes, 1–8 members |
| Themes | **J02/J03** themes switchable with preview and Undo, **J09** LT20 look rules, **J13** logos from the theme, **J10** default slides and layouts, **J11** LT20 follow-ups |
| Slide Manager | **K04** read-only copies (edit blocked), **K05** Edit on every other slide, **K06** one editing screen, **K10** Welcome photo, **K11** sections |
| Rule slides | **L07** Champions, **L08** even distribution, **L09** Clubs and Recognition, **L10** sorting (A–Z, Z–A, custom) |
| Weekly and R&T | **M01** own layouts, **M02–M04** media (video cut to timer, photo slideshow, themed), **M05** border thickness customisable, **M07** Power Slot spacing |

**Exit:** an admin sets up a new theme (an LT21 rehearsal) and generates a correct deck without code changes.

---

## Phase 4: Roles, onboarding and billing 🧭

**Gate 1:** W4, W7, W8, W9 and W10 are approved (8 Oct).

**Member removal rule (decided 8 Oct, W10, I04):** a member who leaves is hidden now, archived after 30 days, and their history is kept forever. A member is never hard-deleted. "Recently removed" allows undo during the 30 days. Every importer applies the 50% guard before deactivating anyone, Waiting members are protected, and historical backfills never change current membership. A Waiting member gets one non-blocking prompt at 45 days (default Keep waiting). BNI rows are linked automatically only on a unique exact match; anything else goes to "Needs review" with no preselected answer.

**Showrunner permissions (decided 8 Oct, W4; owner's words, interpretation to confirm):** the owner said most of this work will later be done only by Showrunners, so they need the same permissions as the Chapter Admin for everything presentation-related. For presentation work (Slide Manager, Assignments including all role holders and term changes, slide linking and picking roles on slides, Layouts, Themes, Seating, Generate) the Showrunner has the same permissions as the Chapter Admin. Not covered: adding, removing or merging members (Chapter Admin and Super Admin, per W10) and billing. Profile approval stays under the W7 setting. The build has to turn this into a concrete permission mapping first.

**Profile review (decided 8 Oct, W7):** several approver roles are allowed, with one shared queue and protection against two people acting on the same profile. Approving your own profile is allowed, logged and labelled. Photos and logos are only ever replaced; the server enforces it. Approval is undoable from a persistent, member-specific Undo, the member is emailed after the decision is committed, and short videos play once (H01, H04, H13, M02, C02).

**Profile form (decided 8 Oct, W8):** personal links are the default and the public picker goes. The latest relevant saved work is restored, including rejected edits (H03). Four fields are required (H02). The photos and the video are both kept and one mode is shown (H05). Member OTP stays off until real emails exist (H06). The Showrunner interface for editing a member (C03) waits until member-code authorisation and audit recording work. The accessibility points for the form are folded in (W8 section 10).

**First connection (decided 8 Oct, W9):** one button connects; Stage 1 shows first and history fills in behind it. The chapter membership fee is asked on the progress panel during the 10-15 minute wait, scores stay hidden until a non-zero fee is entered, and a Chapter Admin gets a correction path (F06). Presentation role setup happens during the wait and every module wizard reuses completed setup (E01, E02). One completion-or-failure email goes to the signup address (E03). Visitor is left out until verified (F02).

| Area | Tasks |
|---|---|
| Roles | **C01** role logins with to-dos, **C02** Showrunner with the same presentation permissions as the Chapter Admin (approves profiles only if the admin ticks Showrunner), **C03** Showrunner edits a member's profile only with the member's OTP, **C04** default roles, **B08** audit log |
| New chapters | **E01** setup wizard per module, **E02** Presentation guided setup, **E03–E05** fetch message, faster fetch, something visible within about 5 min (W9), **E06–E08** 12-month history |
| Billing | **D01** setup fee as an optional line in checkout, **D02** flexible vouchers (never 100% off), **D03** cards, **D04** amount bug, **D05** buy later, **D06** proration, **D07** Chapter TLR at ₹3,000 per tenure, **D08** trials through coupons, **D09/D10** fixes |
| Members | **I02 (full)** "Waiting for BNI" members, **I04** removal rule (**decided 8 Oct**: hide, archive after 30 days, never hard-delete), **H05–H08** media rules, OTP, copy link |
| Public R&T | **B11** first, then **M10** (W6 approved): PIN page for anyone with the chapter PIN (checked on the server), unlocks after the 21:30 lock, swaps 1-2-1s, Referrals and CEUs by exact member name and lists the misses |

**Exit:** a test chapter goes from sign-up to a correct first deck with no help from us.

---

## Phase 5: Hardening and polish

O01, O02 and the remaining SW items, Q items (owner and admin data), the CI follow-ups S6–S9, and the backlog review with the owner.

## Open owner questions that block phases

The items below are what is really still open after Gate 1, collected from section 10 of all ten workflow files. Only those that block a phase are listed.

| Blocks | Question |
|---|---|
| Phase 3 | Approve the exact starter slides, layouts and field mix (J10, from W2). |
| Phase 3 | Confirm which deck is "the most recent good deck" for the section migration (K11, from W3). |
| Phase 3 | W1: what a page shows when a theme has no usable public logo; the exact border thickness range, once checked against rendering; whether a minimum title size and a title-contrast check are required. |
| Phase 3 | W5: the rule for the prepared first-run seating order, and whether the chart's Showrunner-seat setting has a purpose of its own. |
| Phase 4 | W4: confirm the reading of the owner's Showrunner words, including whether the Showrunner can use "Give login" and the member's one-time profile code (C03). Reproduce the "updating roles and linking slides" failure first (K07). |
| Phase 4 | W10: what the 50% guard is measured against, and how an empty or partial report is treated, before it is applied to every importer (I04, I02). Same-chapter merges wait for a verified consolidation route (F09). |
| Phase 4 | W9: the source of a reliable join date and of pre-joining history (E07, E08); whether outbound email exists for the completion email; the fee's currency, period and who may edit it (F06). |
| Phase 4 | W8: does "never removed" reach individual product tiles (H05); what review time or deck cutoff may be promised to members; whether the status page stays. |

**Answered on 8 Oct 2026 (removed from the table):**
- N01, bad slide: leave it out with a plain warning; no placeholder.
- Q2, saved decks: removed (check staging first for any chapter with a saved deck set as default).
- Q3, single vs multi: chapter-wide only; no per-role override.
- Q1, copies: they follow the original live; deleting an original with copies is blocked, with the copies listed and a separate recoverable "Delete all".
- Q6, member removal: hide now, archive after 30 days, history kept forever, never hard-deleted; "Recently removed" undo for 30 days.
- Q4, one approver or several: several approver roles allowed; self-approval allowed, logged and labelled; shared queue that protects against two people acting on the same profile (W7).
- Showrunner permission (the "Perm" question and C01/C02): the Showrunner has the same permissions as the Chapter Admin for presentation work, including picking a role on a slide. Not members or billing. Owner's words, interpretation to confirm (W4).
- W9 one-button connect: yes. Membership fee location: on the progress panel during the wait; scores hidden until a non-zero fee is entered.
- W1, W5, W8: accepted as the council proposed (W1 and W8 with the accessibility critic folded in).

**Checks that remain (not questions):** the staging check for default saved decks; the exact time on Wednesday morning when the date default moves on (set in the Phase 1 bug fix); B11 before M10; the H01 failure cause and the K07 reproduction; verifying M06 and M08 on staging.
