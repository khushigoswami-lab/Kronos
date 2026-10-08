# UX workflows W1–W10: Gate 1 approved (8 Oct 2026)

**What this is:** flow documents for the app's ten main workflows, now approved at Gate 1. They follow the TDS UI/UX process v2 (`D:\Projects\TDS-UIUX-Process-Unified-v2.md`, Gate 1, Track C).

**How they were made:** each one was written from the code on `gitlab/next` at commit `5d8a794a`. **Nothing was checked against the live app:** live reads were blocked or the session had expired, so each file lists what still needs a live check.

**Status, 8 Oct 2026:** all ten workflows have passed the UX council and **Gate 1 is approved by the owner for W1 to W10.** Each file now holds the approved path (section 7), the council verdict and owner decisions (section 10) and the unhappy paths the council added (section 11). The original draft sections stay as the record, and section 8 in each file says that its questions are answered in section 10. Two councils ran with 4 of 5 critics (W1 and W8): the Accessibility Auditor's answer failed the format check, so the judge never saw it, and its high-severity points are folded in separately in section 10 of those two files. Change planning comes next.

**Task IDs** refer to [docs/plans/2026-10-07-consolidated-task-list.md](../../plans/2026-10-07-consolidated-task-list.md).

## Index

| # | Workflow | Today | Approved target | Gate 1 | Biggest friction today |
|---|---|---|---|---|---|
| [W1](W1-theme-setup.md) | Theme setup (LT19 → LT20) | 11 steps, 3 page hops | **Approved:** switching to an existing theme in 3 clicks (open Themes, select, Use this theme), 2 choices plus a preview check. Edits are drafts; nothing goes live except through "Use this theme" | **Approved 8 Oct** (tie-break First-Timer; 4 of 5 critics, accessibility critic folded in separately) | You can't preview a theme before switching to it. Logos are hard-coded. The settings that make LT20 work have no screen. |
| [W2](W2-layouts.md) | Layouts (single/multi, fields under photos) | 12 steps, 5 hops | **Approved:** 3 steps, 0 hops, about 2 decisions (open, adjust fields, Save) | **Approved 8 Oct** (tie-break First-Timer) | Applying a layout freezes a copy onto each slide, so layouts aren't live. The same setting lives in up to three places. |
| [W3](W3-slide-manager.md) | Slide Manager (add, copy, order, edit) | 13 steps, 2 hops | **Approved:** 5 actions, 0 hops, 3 decisions for add, edit, reuse and place (provisional, to be measured) | **Approved 8 Oct** (tie-break First-Timer) | Editing one slide means three separate icons. Copies are independent clones. Errors are silent. |
| [W4](W4-assignments.md) | Assignments (roles, members, slide links) | 12 steps, up to 5 hops | **Approved:** 6 steps, 0 hops; routine work is 1 navigation action plus 2 clicks per changed role, 0 confirmation dialogs. The Showrunner has the same presentation permissions as the Chapter Admin | **Approved 8 Oct** (tie-break First-Timer; the owner changed the Showrunner permissions) | Two different ways of saving on one page. Only admins can save. Login, role and slide link live on different pages. |
| [W5](W5-seating-and-slot-order.md) | Seating → Weekly/R&T order, Power Slots | 12 steps, 3 hops | **Approved:** 6 steps, 1 hop; an unchanged week is Generate and Download only | **Approved 8 Oct** (tie-break First-Timer) | Members who aren't seated silently drop out of Weekly and R&T. You can't preview the final order. |
| [W6](W6-weekly-deck-prep.md) | Weekly deck prep (stats, check, generate, download) | 10 steps, 1-2 hops | **Approved:** 3 app actions, 0 hops, 0 configuration decisions for an unchanged week (open, Generate, Download) | **Approved 8 Oct** (tie-break Power User) | One bad slide stops the whole deck. There are two Generate buttons and three download paths, and no check before generating. |
| [W7](W7-profile-review-approval.md) | Profile review approval | 10 steps, 4 hops | **Approved:** 7 steps, 1 hop; about N + 4 clicks for N approvals through Generate and Download (today about 3N + 4), no moves between members | **Approved 8 Oct** (tie-break Power User) | Who may approve is decided in three places that disagree. Alerts go to one fixed email address. |
| [W8](W8-profile-submission.md) | Member profile submission | 12 steps, 2-3 hops | **Approved:** 8 steps; open the personal link and submit (2 mandatory actions with OTP off), no member picker | **Approved 8 Oct** (tie-break First-Timer; 4 of 5 critics, accessibility critic folded in separately) | The error says only "Validation error" with no field named. Rejected edits are lost. There is no OTP-gated edit path for the Showrunner. |
| [W9](W9-first-connection.md) | A new chapter's first connection | 12 steps, 7 hops | **Approved (provisional):** one "Connect and fetch" button; 6 steps, 4 hops, at most 5 decisions in the draft's scope, with the fee and role inputs counted on top | **Approved 8 Oct** (tie-break First-Timer) | Save, validate, enable and sync are four separate clicks. There's no progress or time estimate, and the banner says "3 reports" when it's about 15. |
| [W10](W10-member-lifecycle.md) | Member lifecycle (join, BNI link, leave) | No screen exists | **Approved:** 2 creation clicks after 2 name fields, no status, date or merge-direction decision, 0 seating page hops | **Approved 8 Oct** (tie-break First-Timer) | Members can't be added, hidden or merged from any screen. The sync deactivates hand-added members and creates duplicates. |

**Gate 1 on 8 Oct 2026:** all ten workflows (W1 to W10) approved by the owner.

## Problems found in more than one workflow

These are the biggest UX wins, because fixing one helps several workflows at once.

1. **The same thing has two homes, or two meanings:**
   - **Deck order:** the "saved deck" (`PptSequence`) is separate from the Slide Manager order. The UI can't update the saved deck, generation defaults to it, and slides enabled later never get into it. (W3, W6, K01, K09)
   - **A slide's layout:** set in three places (Layouts Apply, the Slide Manager picker, Settings layout theme), and Settings overrides the other two. (W2, W3)
   - **Subtitle under names:** three places. **Max members per slide:** three places. (W2, W4)
   - **"Theme"** means five different things. **"Role"** means three. "Power Team" and "Power Slot" sound alike but are different. (W1, W4, W5)
   - **Generating a deck:** two Generate panels on the Showrunner page (one ignores the chosen deck and theme), plus `/ppt-builder`. (W6)
2. **Who is allowed to do what is decided in several places that disagree.** For profile approval:
   - the server's rules;
   - the Approve button, hard-coded to admin or VP;
   - the Showrunner's page list.

   So the stored "who approves" setting has no effect. (W7, C02) Decided 8 Oct (W7): the server's authority governs the page list and the Approve button, and several approver roles are allowed.
3. **Failures are silent:**
   - copy, delete and create errors show no message (W3);
   - one bad slide aborts the whole deck with a generic error (W6, N01);
   - unreadable member media is quietly dropped from the deck (W7);
   - unseated members silently disappear from Weekly and R&T (W5).
4. **One sync decides who exists.** Every list, picker, seating pool and deck shows only `ACTIVE` members, and the BNI import deactivates anyone it doesn't list, including hand-added members. Only the Slips Audit import has the 50% safety guard; PALMS imports, including backfills of past months, don't. (W5, W6, W10, I02, I04)
5. **Built but never connected to a screen:**
   - bulk slide linking with preview and undo (K08);
   - default-role copying (`copyActiveRoleDefaults`, C04);
   - `useSeedMissingDefaultRoles`;
   - `useCreateMember` / `useDeleteMember`;
   - `VpFormMonitoringDashboard`;
   - an unguarded `PUT members/:id/profile`.

   (W3, W4, W7, W10)
6. **Layouts are stored as frozen copies** (`appliedLayoutSnapshot`), which contradicts the owner's decision that layouts are live-linked (J01). This is the main architectural change behind W2 and W3.
7. **Defects found while drafting** (from reading the code; to be confirmed):
   - **Security:** public PIN pages are protected only in the browser. The PIN is stored in plain text and guessing attempts aren't limited. Logged as **B11**.
   - **Visitor reports can never be imported:** the submit route accepts only PALMS, SPONSOR and SLIPS_AUDIT, which probably explains F02.
   - **Auto-created members get a fake email** (`first.last@kronos.bni`), so OTP emails go nowhere. (W8, W10)
   - **Navigation and display slips:**
     - the dashboard banner opens the wrong Settings tab;
     - Slide Rules links "Manage Sponsor Assignments" to the wrong page;
     - the fetch status card shows the newest queued job, not the running one.
   - **Smaller code findings:**
     - the stats editor has no icon field, although the template needs one;
     - the next-Wednesday date default may skip a week when run on a Wednesday. On 8 Oct the owner moved this into Phase 1 as a bug fix: on a Wednesday morning the default must be today's meeting.

## Top open questions for the owner (from all ten drafts)

Answered on 8 Oct 2026 are marked **ANSWERED**; the detail for each is in section 10 of the workflow file. All ten are now answered; what is still open after Gate 1 is listed at the end of this section.

1. **Slide copies (K04):** does a copy follow its original live, including the role and the people? What happens to copies when the original is deleted? **ANSWERED (W3):** yes, copies follow the original's content, layout, role and people, and keep their own position and on/off switch. Deleting an original that has copies is blocked, the copies are listed with links, and a separate recoverable "Delete all" exists.
2. **Saved decks (K01, K09):** drop them, so the Slide Manager order is the only order? **ANSWERED (W6):** yes, saved decks are removed. First check on staging whether any chapter has a saved deck set as default.
3. **Single or multi (J05, J06):** chapter-wide or per role? Do the fields under photos move into the layout, retiring the per-role setting? **ANSWERED (W2):** chapter-wide only, with no per-role override (the owner overruled the council tie-break). The fields move into the layout and the per-role subtitle setting is retired. Multi covers 2 to 8, default 8.
4. **Approvers (C02):** one approver or several? Can a Showrunner approve their own submission? Should an approval be reversible, and should the member be emailed the decision? **ANSWERED (W7):** several approver roles are allowed (VP and/or Showrunner, admin always) with one shared queue that protects against two people acting on the same profile. Approving your own profile is allowed, logged and labelled. An approval can be undone from a persistent, member-specific Undo. The member is emailed after the decision is committed.
5. **Showrunner permissions (C01, C02):** may the Showrunner change role holders? Merge "Roles & Logins" into Assignments? **ANSWERED (W4):** for presentation work (Slide Manager, Assignments including all role holders and term changes, slide linking and picking roles on slides, Layouts, Themes, Seating, Generate) the Showrunner has the same permissions as the Chapter Admin. Not covered: adding, removing or merging members (Chapter Admin and Super Admin, per W10) and billing. Owner's words, interpretation to confirm. This also answers W3's question about picking a role on a slide. Roles & Logins merges into Assignments as "Give login".
6. **Removing members (I04):** hide them at once, archive after how many days, and is a hard delete ever allowed? How long may a "Waiting for BNI" member stay, and should BNI rows that don't match go to a "Needs review" list instead of creating duplicates (I02)? **ANSWERED (W10):** hide at once, archive after 30 days, keep history forever, never hard-delete; "Recently removed" allows undo for the 30 days. A Waiting member gets one non-blocking prompt at 45 days (default Keep waiting). Unmatched or non-unique rows go to "Needs review", with no preselected answer.
7. **A bad slide during generation (N01):** leave it out with a warning, or insert a placeholder slide? **ANSWERED (W6):** leave it out with a plain warning; no placeholder.
8. **First connection (W9):** one button to validate, enable and start the sync? Show the newest data first and fill the 12 months in the background? Where is the membership fee asked? Chapter Admins currently get a 403 on it (F06). **ANSWERED (W9):** one button saves, validates, enables the schedule and starts the fetch. Stage 1 (members, details, scores) shows first and history fills in behind it. The membership fee is asked on the progress panel during the 10-15 minute wait, and scores stay hidden until a non-zero fee is entered. One completion-or-failure email goes to the signup address.
9. **Public R&T page (M10):** how is an uploaded deck matched to members (exact name match)? And B11 has to be fixed first. **ANSWERED (W6):** exact member name only, and the page is open to anyone with the chapter PIN, which the server checks. B11 is still required first.
10. **Photos or video, and nothing removable (H05):** when a member switches between photos and video, keep the old media stored but hidden? **ANSWERED (W8):** yes. Showcase photos and the video are both kept and one mode is shown; photos and logos are replaced, never removed (W7 enforces this on the server).

**Still open after Gate 1** (the ones that block a phase are in the roadmap's table of open owner questions):
- W1: what a page shows when a theme has no usable public logo, the border thickness range, and whether a minimum title size and title-contrast check are required.
- W2: the exact starter slides, layouts and field mix (J10).
- W3: which deck counts as "the most recent good deck" for the section migration (K11).
- W4: the reading of the owner's Showrunner words, "Give login" for the Showrunner, and what exactly failed in "updating roles and linking slides" (K07, to be reproduced).
- W5: the rule for the prepared first-run order, and whether the chart's Showrunner-seat setting has a separate purpose.
- W6: when on Wednesday morning the date default moves on (set in the Phase 1 fix), and the staging check for default saved decks.
- W7: member communication for a later reversion, and the cause of the H01 failure.
- W8: whether "never removed" reaches individual product tiles, what review time may be promised to members, and the status page.
- W9: the source of a reliable join date and pre-joining history (E08), whether outbound email is available, and fee details.
- W10: what the 50% guard is measured against, and the same-chapter merge route (F09).

## Next steps
1. All ten workflows passed the council and are approved at Gate 1 (8 Oct 2026). Change planning comes next, phase by phase: Phase 1 (bug work that does not wait), Phase 2 (one way to do each thing: W3, W6, W7), Phase 3 (the slide master: W1, W2, W3, W5) and Phase 4 (roles, onboarding and billing: W4, W7 to W10). The phase plan is in [docs/plans/2026-10-08-delivery-roadmap.md](../../plans/2026-10-08-delivery-roadmap.md).
2. The owner closes the open items listed above as each phase reaches them.
3. After change planning come the verification plan and the build, with the three-part verification for every task.
