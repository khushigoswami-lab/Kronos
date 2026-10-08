# W4 Assignments: roles, people, slide links, bulk linking, default roles
Status: Gate 1 APPROVED by owner 8 Oct 2026 (UX council run 20261008-160052-council-ux-w4-assignments-507b, tie-break First-Timer, with one owner change on Showrunner permissions). Covers tasks: C04, K06, K07, K08, K03 (also C01, J10 where they touch this flow). Code read at gitlab/next 5d8a794a. No live checks were run (no live access in this session).

## 1. Users, roles, device
- **Chapter Admin** (and Super Admin) are the only users who can save here. Saving people needs `roles.manage`, which only admins hold (`src/lib/authorization/chapter-action.ts`; `api/chapters/[chapterId]/designations/route.ts`). Linking slides needs `roles.manage` and `ppt.edit` (`src/lib/ppt/role-slide-links-route.ts`).
- **Showrunner** has `ppt.*` but not `roles.manage`; `/assignments` is not in the Showrunner preset (`src/components/roles/role-page-options.ts`). A Showrunner cannot change who holds a role.
- A Leadership Team login given the page can open it, but Save would be refused (not verified live).
- Page: `/{chapterSlug}/assignments` (`src/app/(dashboard)/[chapterSlug]/assignments/page.tsx`). `/{chapterSlug}/roles` is **Roles & Logins**, a different page for Leadership Team logins (admin only).
- Device: not stated in code. PROPOSAL: desktop first.

## 2. Jobs
A chapter admin wants every chapter role held by the right member, so each slide shows the right person without touching the deck. A new chapter admin wants the standard roles already there, so they only add names. When a role has no slide, the admin wants to link it in one go, with preview and undo. Role holders log in with their own login and see their own work (C01).

## 3. Today's path (straight line)
1. Log in as admin; open **Assignments** from the sidebar (plan `ppt` required).
2. Tab "All": roles grouped Weekly / Monthly / Tenure. Empty roles say "No one assigned". Nothing says what to do first.
3. Per role click **Add**, search the member list (active members, first 100 only), pick one. Multi roles accept many.
4. Multi roles: optional sub-role title. Identical member + title is blocked.
5. Drag holders to set slide order.
6. Click **Save** in the sticky bar. Gear-popover settings (subtitle mode, members per slide, max slides) save instantly. Two save styles on one page.
7. Check the link. The gear lists "Linked to N slides". For a real check, HOP 1 to Slide Manager and read the row chip ("Role · count" or "No role linked").
8. Role has no slide: **Manage** tab, Edit role (or Add New Role). A dialog holds the whole slide table: tick slides, template, order, "Review chosen templates", optional previews, **Save Role** (`RoleDefinitionDialog.tsx`).
9. Many roles unlinked: **Link roles to slides** (bottom of page; also on Roles & Logins). Dialog: suggestions per role, tick, one template for all ticked, **Review changes**, before/after, **Apply N links**, **Undo this apply** (`BulkSlideLinkDialog.tsx`).
10. Slide does not exist: HOP 2 to Slide Manager, Add Slide, Designation; HOP 3 back; repeat step 8.
11. Member facts wrong (photo, company, category): HOP 4 to Members or profile review. Nothing here links there.
12. Holder needs a login: HOP 5 to Roles & Logins, "Create Role Account", member, designations, page access, copy password (`roles/page.tsx`).

**Count: 12 steps (7 conditional), up to 5 page hops, about 10 decisions per role (person, sub-role, order, subtitle mode, per-slide limit, max slides, slide, template, slide order, replace-existing).**

## 4. Reduction questions per step
| # | Remove? | Default? | Defer? | Automate? |
|---|---|---|---|---|
| 1 | - | - | - | - |
| 2 | - | "0 of N filled" banner | - | Pre-filled roles (C04) |
| 3 | - | Suggest last holder | - | Carry over weekly roles |
| 4 | Hide until 2nd person | Empty title | Ask when needed | - |
| 5 | Order from pick order | Pick order | - | - |
| 6 | One save style | - | - | Auto-save with Undo |
| 7 | Manual check | - | - | Slides shown on row, warning chip |
| 8 | Template, order columns | Template from slide | Advanced | Suggest slides by role name |
| 9 | Only for cleanup | Pre-tick safe ones | - | Skip for default roles |
| 10 | The hop | - | - | Create slide from role |
| 11 | - | - | - | "Edit profile" shortcut |
| 12 | Merge with 6 | Login for President, VP, Showrunner, Secretary | - | "Give login" on holder |

## 5. Unhappy paths
- **First run / empty:** a new chapter gets the published platform role defaults copied at creation, with no holders (`copyActiveRoleDefaults`, `src/lib/roles/role-default-versions.ts`). A Super Admin edits them at `/admin/global-settings` (`RoleDefaultsPanel.tsx`). A built-in fallback of 27 roles is in `src/lib/role-defaults.mjs`. If a chapter has no roles, the "All" tab shows nothing. A "add missing default roles" call exists (`useSeedMissingDefaultRoles`) but no screen uses it. Whether defaults are published on staging or production: not verified.
- **Onboarding:** `/onboarding/ppt-setup` asks only for BNI credentials, deck type and layout. No roles or links step. The bulk dialog has an "onboarding" mode that no screen sets.
- **Zero results:** "No members found", with no hint to fetch members (W9, W10).
- **Errors:** duplicate sub-roles block Save with a message. If a save may have applied but is unconfirmed, editing locks until reload. A role with holders cannot be deleted; deactivate it and holders stay read-only (`assignment-retention.ts`).
- **No permission:** see section 1; link calls need two rights and fail with "Forbidden".
- **Slow / large:** link previews render on the server with a spinner. The picker asks for 100 members at most; not verified whether a chapter can exceed that.

## 6. Known defects affecting this flow
- C04: mostly built (versioned defaults, copy at creation, history kept). Gaps (code review, not verified live): the copy path adds slides without the starter layouts that `seedDefaultSlides` adds; no review or top-up screen for older chapters.
- K03: Slide Manager shows "No role linked" for linked custom or copied slides, because `api/ppt/slide-health/route.ts` covers catalog slides only.
- K06: Edit cannot show people. A custom Designation slide says "Member assignments come from the Assignments page" (`SlideContentPanel.tsx`); system Designation slides have no Edit.
- K07: no repro yet. Suspects in code: role edit needs a review step before Save; two save styles; only Designation slides can be linked and a slide belongs to one role ("This link cannot be transferred", `role-slide-link-suggestions.ts`).
- K08: select, preview, apply, undo is built (`BulkSlideLinkDialog.tsx`). Needs verification, not building. It appears on two pages.
- New (code review, not verified live): Slide Rules sends "Manage Sponsor Assignments" to `/roles` (Roles & Logins), not Assignments. "Subtitle shown under member names" sits in two dialogs though J06 retires it. The gear popover shows raw keys for custom or copied slides (it reads names from the catalog only).

## 7. Approved straight-line path (Gate 1, 8 Oct 2026)
This replaces the draft path. Saves are immediate and verifiable. There is no Save bar and no separate review screen for a single role.
1. Open Assignments. A new chapter already has default roles, their eligible slide links and the starter layouts, validated together. An older chapter with gaps gets an explicit, non-destructive repair that shows what it adds and keeps the chapter's own choices. The top of the page shows the next unfinished action in place of a count, with plain group descriptions and which roles the meeting needs.
2. Pick the member for a role. The picker searches all active members, accepts several selections in one session for multi roles, asks for a title only when needed, and works by keyboard. Existing holders, titles and order are kept; new holders go in the order added. Each change saves at once. The row shows Saving, Saved or Failed (announced), the resulting holder and the affected slide. An uncertain result is reconciled before any retry, and duplicate submissions are prevented. Undo is persistent, reachable by keyboard and states what it reverses; ordinary change and remove controls stay available after Undo expires. The retired subtitle control and per-role capacity overrides are gone.
3. Each row shows its slides by readable name, with the people and thumbnails that have text equivalents. A copy shows the original that controls it. A role with exactly one eligible, unambiguous slide is linked automatically, with the result shown and Undo. Where the choice is not clear, an inline preview and one apply action are shown. An occupied slide is never transferred and a copy is never relinked on its own. If no eligible slide exists, a slide can be created from the role.
4. One stable repair entry point stays on Assignments with its count, and says why when bulk linking is not available. Bulk linking shows a text preview (thumbnails optional) beside one apply action, reports each role's outcome, and keeps an Undo that names the exact batch. The full default-role slide-link table sits under an accessible "Advanced" disclosure.
5. On the holder: "Edit profile" and "Give login". Roles & Logins is merged into this row. "Give login" prefills the member, assigned roles and agreed page access, explains who needs access and what they will see, and detects an existing account or a multi-role holder first. When the defaults suffice it takes one explicit confirmation. A retryable invitation link is preferred if supported; otherwise the credentials stay available until dismissed and the copy result is announced. Missing email, account creation and delivery failures each have their own recovery and never create a second account.
6. Slide Manager's Edit shows "Who is on this slide" with "Change people" back here (K06). The shortcut never leads to controls that predictably fail; permission limits are explained before editing.

Permissions (owner's words, 8 Oct 2026; interpretation to confirm). The owner said: "Most work would later be done only by Showrunners, so they need the same permissions" as the Chapter Admin for everything presentation-related. Recorded as: for presentation work the Showrunner has the same permissions as the Chapter Admin. That covers Slide Manager, Assignments including all role holders and term changes, slide linking and picking roles on slides, Layouts, Themes, Seating and Generate. Not covered: adding, removing or merging members (these stay with Chapter Admin and Super Admin, per W10) and billing. This goes further than the council, which recommended weekly and monthly holders only and kept term (tenure) changes with the admin. Page access and action rights are granted together, and anything a user still cannot do is shown read-only with a specific reason.

Target: routine work is 1 navigation action plus 2 clicks per changed single-person role, 1 person decision per change, 0 actions for unchanged roles and 0 confirmation dialogs. Setup, linking, login and profile exceptions are measured separately. Today: 12 steps (7 conditional), up to 5 hops, about 10 decisions per role. Draft: 6 steps, 0 hops, about 3 decisions (neither is an exact click count).

```mermaid
flowchart TD
  A["Open Assignments: default roles, links and layouts already there"] --> B["Pick members for a role: autosave with Saving, Saved or Failed, Undo"]
  B --> C{"Role has one eligible slide?"}
  C -->|"Yes"| D["Linked automatically: result shown, Undo"]
  C -->|"Several or none"| E["Inline preview and one apply, or create a slide from the role"]
  D --> F["Next role"]
  E --> F
  F --> G{"Roles still unlinked?"}
  G -->|"Yes"| H["Repair entry: count, text preview, apply, Undo"]
  G -->|"No"| I["Give login or Edit profile on the holder"]
  H --> I
```

## 8. Open questions for the owner
Answered on 8 Oct 2026: see section 10 for each answer and for what is still open. The list below is the original draft, kept as the record.
1. Copy all of Kronos's roles including custom ones (e.g. "Dhurandhar of Kronos"), or only the standard set? C04. Default: all enabled roles, no holders.
2. May the Showrunner change weekly and monthly holders (announcers, Success Story), leaving tenure roles to the admin? C01, C02. Default: yes.
3. Merge Roles & Logins into Assignments as a "Give login" action? C01. Default: yes.
4. Drop "Subtitle shown" here once J06 lands? K06. Default: yes.
5. Hide the slide-link table for default roles (under "Advanced")? K04, K07. Default: yes.
6. What exactly failed in "updating roles and linking slides"? K07. Default: drop the review step for single-role edits.

## 9. UX-council brief (ready to paste)
**Users:** Chapter Admin (sole editor today); Showrunner and Leadership Team as secondary users; a new chapter admin on first setup.

**Job:** have every chapter role held by the right member, each role's slide linked, and each leader able to log in, with the least clicking and no page hopping.

**Device:** desktop first.

**Proposed steps:**
1. Open Assignments; default roles and links already exist.
2. Pick a member per role; saves at once with Undo.
3. Roles with no slide show one suggested link.
4. Bulk link only when 2 or more roles are unlinked; preview, apply, undo.
5. "Edit profile" and "Give login" on the holder.
6. Slide Edit shows who is on the slide, with a link back here.

**Constraints:** Default roles are copied from Kronos for new chapters, with no holders; published versions affect only new chapters; older chapters deactivate or delete their own roles and history is kept (C04). Member facts stay sourced from profiles and assignments; no per-slide overrides (K06). Everything runs through role logins (C01). A Showrunner edits a member's profile only with that member's OTP (C03). Technical: saving people needs roles.manage; linking needs roles.manage plus ppt.edit; a slide belongs to one role; only Designation slides can be linked.

Material: the numbered steps above. Context: users, job, device as stated.

## 10. UX council verdict and owner decisions (8 Oct 2026)
Council run `20261008-160052-council-ux-w4-assignments-507b`. Tie-break persona: First-Timer. All 5 critics answered and the judge completed.

### Target counts
- Today: 12 described steps, up to 5 hops, about 10 decisions per role. These are not exact clicks.
- Draft: 6 steps, 0 hops, about 3 decisions. Neither count establishes an exact click total.
- Approved target for routine work: 1 navigation action plus 2 clicks per changed single-person role, 1 person decision per change, 0 actions for unchanged roles and 0 confirmation dialogs. Setup, linking, login and profile exceptions are measured separately.
- Not adopted: the draft's universal zero-hop claim, and any reading of 12 versus 6 as a measured saving.

### Top 5 changes
1. Make immediate saves verifiable, recoverable and accessible before removing the Save bar and the single-role review screen. (Impact high, effort high.)
2. Provision usable default roles, links and layouts together, and repair missing links directly in Assignments. (High, high.)
3. Make assignment work a resumable, accessible picker task with retained defaults and no obsolete per-role settings. (High, medium.)
4. Give Showrunners scoped assignment access and show permission limits before editing. (High, medium; see the owner's change below.)
5. Merge login provisioning into the holder row, using role defaults and resumable credential delivery. (Medium, medium.)

### Where the critics disagreed, and how it was resolved
- Automatic suggestion: First-Timer and Distracted User favoured applying an unambiguous slide suggestion automatically. Power User and Error Magnet wanted explicit application after a preview. Resolved for First-Timer: automate only the unambiguous eligible case, with the result and Undo shown. Ambiguity keeps an inline preview and apply. Existing-link conflicts and read-only copies stay ineligible.
- Bulk preview: First-Timer and Distracted User wanted the separate preview step gone. Power User kept preview, apply and undo. Error Magnet and Accessibility Auditor required understandable changes before applying. Resolved for First-Timer: a text preview with optional thumbnails sits inline beside one apply action, with a persistent Undo.
- Bulk entry point: First-Timer objected to a bulk action that appears only at a count threshold. Accessibility Auditor wanted stable placement. Error Magnet kept visibility only for two or more unlinked roles. Resolved for First-Timer: one stable entry point with its count and an explanation when bulk is unavailable.
- Login email: Distracted User wanted an activation email sent automatically on a leadership assignment. First-Timer wanted a "Give login" confirmation. Resolved for First-Timer: determine account needs and defaults automatically, then one confirmation for a new login; no invitation just because a holder changed.
- Suggested holder: Distracted User suggested the previous holder or a rota. Power User warned against guessed replacements. First-Timer said the basis was unclear. Resolved for First-Timer: keep the existing holder, explain any suggestion, require a member selection and never assign a guess silently.
- History and Undo: Distracted User wanted a persistent change history. Accessibility Auditor proposed Undo until the next change or navigation. First-Timer wanted recovery even after a missed Undo. Resolved for First-Timer: ordinary change and remove stay available, Undo is persistent while available, and its scope across consecutive changes and navigation is defined.
- Role-holder scope for the Showrunner: the council recommended weekly and monthly holders only. The owner overruled this (see below).

### Owner decisions, 8 Oct 2026 (binding)
- Accepted as the council proposed (First-Timer tie-break, all 5 critics), with one change by the owner on Showrunner permissions.
- Owner's change (owner's words, interpretation to confirm): "Most work would later be done only by Showrunners, so they need the same permissions" as the Chapter Admin for everything presentation-related. For presentation work (Slide Manager, Assignments including all role holders and term changes, slide linking and picking roles on slides, Layouts, Themes, Seating, Generate) the Showrunner has the same permissions as the Chapter Admin. Not covered: adding, removing or merging members (stays Chapter Admin and Super Admin, per W10) and billing.
- This also answers W3's open question "Which permission lets a Showrunner pick a role on a slide?": the Showrunner can.
- Default roles, links and starter layouts are provisioned together; Roles & Logins merges into Assignments as "Give login"; the default-role slide-link table sits under "Advanced"; the single-role review screen goes once inline preview, confirmed saving and recovery exist.

### Answers to the open questions in section 8
1. Copy all of Kronos's roles including custom ones: ANSWERED (already decided in C04, 7 Oct). All current roles, no holders, with copied roles, eligible links and starter layouts validated together. Standard role descriptions are not yet written.
2. May the Showrunner change weekly and monthly holders: ANSWERED, and widened by the owner. The Showrunner has the same presentation permissions as the Chapter Admin, including all role holders and term changes (owner's words, interpretation to confirm).
3. Merge Roles & Logins into Assignments as "Give login": ANSWERED. Yes, with one explicit confirmation when defaults suffice. Whether the Showrunner can use "Give login" is not covered by the owner's list and is STILL OPEN.
4. Drop "Subtitle shown" once J06 lands: ANSWERED. Yes; the retired subtitle control and the per-role capacity overrides are removed.
5. Hide the slide-link table for default roles under "Advanced": ANSWERED. Yes, as an accessible disclosure. Duplicate bulk entry points are removed.
6. What exactly failed in "updating roles and linking slides": STILL OPEN. Reproduce it first and inspect permissions, slide type, the request result and the saved state. Dropping the review step for single-role edits is accepted once inline preview, confirmed saving and recovery exist, but removing review alone does not establish a fix.

Still open or to do:
- Reproduce the K07 failure before changing code. Uniqueness conflicts and backend races are hypotheses.
- Turn the owner's Showrunner words into a concrete permission mapping and confirm the reading. Open points: "Give login", the member's one-time profile code (C03, needed for a Showrunner profile edit), and profile approval, which stays under the W7 setting because the owner's list does not mention it.
- Define the Undo duration and scope, the suggestion rules, standard role descriptions, invitation delivery support and the touch-device scope.
- Decide required versus optional roles and what the deck does with an empty role before showing "All roles filled".
- Define a departed holder's login access and how the vacancy shows.
- Assignment timing against the 21:30 lock is not established (that lock covers R&T numbers only).
- Deferred: a separate profile-navigation redesign (preserve context and deep-link to the role), and the Showrunner's one-time code requirement to be explained at the action.

## 11. Unhappy paths added by the council
- Setup gaps: no roles after copying, missing starter layouts or links, older chapters without defaults. Offer an explicit repair that names additions and keeps the chapter's own choices.
- Members: none fetched, no search matches, an exact-name mismatch, or a name-only member. Explain availability and give a fetch, retry or add route; show how missing member facts affect the slide. With more than 100 active members the right person must stay searchable, with result counts announced.
- A holder who leaves and is later archived: show the vacancy and reason at once, update progress, offer a replacement, keep history and define the former holder's login.
- Saving: connection loss, offline, session expiry or reload mid-save. Reconcile what was saved, keep context and avoid duplicate changes or a whole-page lock. Rapid edits, repeated clicks, duplicate member and title pairs, accidental reorder and capacity overflow each need a named conflict and a recovery.
- Undo: expired, failed, interrupted, superseded by another change or by another administrator. Say exactly what can still be reversed.
- Slides: none, no valid suggestion, only non-Designation slides, or a suggestion that belongs to another role (name the role; never transfer the link). A copied or built-in slide has no ordinary Edit: show the controlling role and original and an equivalent people view.
- Bulk linking: stale suggestions, partial application or an unknown result. Report each role's outcome or an atomic result, keep failed selections and name the exact batch Undo reverses.
- Permissions: a user who can open Assignments but lacks holder-management or one of the linking rights is told before editing. A Showrunner who cannot get the member's one-time code is told at the action, and the assignment context is kept.
- Give login: missing email, an existing account, multiple roles or holders, a double submit, failed creation or failed credential delivery. Recover without creating redundant accounts.
- Navigation: editing a profile or using "Change people" must not lose pending or failed Slide Manager work; return to the same position.
- Keyboard and screen reader: opening and closing a picker, reordering holders, applying links and a control replaced by a dynamic update need defined focus entry, return and movement, with announced outcomes. Save, failure, bulk, Undo and progress are all announced; repeated row controls have unique names; status never relies on colour or icons alone.
- Zoom and touch: tables reflow at 400 percent, sticky controls do not hide focus, targets are large enough on smaller touch screens, and reduced motion is respected.
- A slide omitted from the generated deck with a warning: show the warning, readable and announced, from the assignment workflow.
- A deactivated role keeps read-only holders, and a role with holders cannot be deleted: say so in reachable text.
