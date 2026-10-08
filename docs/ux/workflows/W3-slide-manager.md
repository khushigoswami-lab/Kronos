# W3 Slide Manager: add, copy, reorder, enable, edit
Status: Gate 1 APPROVED by owner 8 Oct 2026 (UX council run 20261008-154337-council-ux-w3-slide-manager-ddd0, tie-break First-Timer). Covers tasks: K01, K02, K03, K04, K05, K09, K10, K11 (also L14, N01, J10, K06 where they touch this page). Code read at gitlab/next 5d8a794a. No live checks were run (no live access in this session).

## 1. Users, roles, device
- **Chapter Admin** (and Super Admin): full access. **Showrunner** (a Leadership Team login with the Showrunner designation or `/showrunner` grant): can read, edit, reorder, generate. Source: `src/lib/authorization/chapter-action.ts` (`ppt.read`, `ppt.edit`, `ppt.generate`).
- The chapter needs the `ppt` plan (`src/constants/routes.ts`). A Leadership Team login also needs `/slide-manager` in its allowed pages; the Showrunner preset has it (`src/components/roles/role-page-options.ts`). Without it the user is redirected (`src/lib/auth.config.ts`).
- Device: not stated in code. Rows have 44 px touch targets, but several columns hide on small screens. PROPOSAL: desktop first, phone usable.

## 2. Jobs
A Showrunner or admin wants the Wednesday deck to hold exactly the right slides, in order, so generating needs no rework. They want to add a one-off slide, reuse a slide in several places (President, Visitors), and fix a slide's content. A new chapter admin wants a sensible starter deck on day one and to see which slides still need content.

## 3. Today's path (straight line)
1. Log in, open **Slide Manager**: `/{chapterSlug}/slide-manager` (`src/app/(dashboard)/[chapterSlug]/slide-manager/page.tsx`). Bare `/slide-manager` is only a redirect (`src/app/slide-manager/page.tsx`, plus the middleware list in `auth.config.ts`).
2. Scan 22 section groups and 90+ rows; use search, type filter, "Show disabled".
3. Click **Add Slide** (header).
4. Dialog step 1: pick 1 of 5 cards (Blank/Text, Blank+Image, Designation, Video, PowerPoint Embed) (`src/components/slide-manager/AddSlideDialog.tsx`).
5. Dialog step 2: Slide Name (required), Section (defaults to the first, "Opening"), optional Title, type fields (`AddSlideStep2Form.tsx`). Submit; the dialog closes at once.
6. The slide lands at the end of its section (`api/chapters/[chapterId]/slide-definitions/route.ts` POST).
7. HOP 1 (Designation only): go to Assignments to link the role and add people (W4). The form says so.
8. Pencil: side sheet (`SlideContentPanel.tsx`), fill fields, Save. Not shown on system Designation or Rules-based rows (`isEditableContent.ts`).
9. Grid icon: layout dialog, "Use this Layout". HOP 2 (new tab) to `/layouts` to create or edit a layout.
10. Eye: server-rendered preview.
11. Drag, or "Move to section" menu, then **Save Changes**. Toggling on/off saves instantly; drag does not.
12. Reuse a slide: hover the row, click Copy. A row "X (Copy)" appears after it.
13. Generate on the same page (`GenerateDeckPanel`, W6). "Positions as of ..." refreshes only after a deck is generated.

**Count: 13 steps (7 conditional), up to 2 page hops, about 9 decisions (type, name, section, title, file, content, layout, order, save).**

## 4. Reduction questions per step
| # | Remove? | Default? | Defer? | Automate? |
|---|---|---|---|---|
| 1 | Double redirect | Open on next-meeting section | - | - |
| 2 | - | Needs-attention first | - | Flag empty slides |
| 3 | - | Add button on each section | - | - |
| 4 | Merge Text and Image | Most-used type | - | - |
| 5 | Drop Title | Section from where Add was clicked | File upload | Name from type |
| 6 | - | - | - | Open Edit on new slide |
| 7 | If role picker is in Edit | - | - | Create role inline |
| 8 | - | - | - | - |
| 9 | For starter layouts | Chapter default layout | Layout choice | Show compatible layouts only |
| 10 | Preview inside Edit | - | - | Live preview |
| 11 | Save bar | - | - | Auto-save with Undo |
| 12 | - | - | - | Linked copy, no Edit |
| 13 | - | - | - | Live positions |

## 5. Unhappy paths
- **First run / empty:** the first list call seeds the catalog if the chapter has no slides (`seedDefaultSlides`, `src/lib/seedRoleDefaults.ts`). Starter set is on, except videos (except National Anthem), blank template, Traffic Lights (`DEFAULT_STARTER_SLIDE_KEYS`, `src/lib/ppt-slides.ts`). New chapters created by `copyActiveRoleDefaults` get the same. Missing: a first-run message. Only Data-driven rows show "Needs content".
- **Zero results:** "No slides match your filters", no clear-filters button.
- **Errors:** clone, delete and create failures show nothing. The page swallows the error ("Error handled by mutation") but the hooks have no error toast (`src/hooks/useSlideDefinitions.ts`). Add Slide closes before the create finishes. Upload failure after create does toast.
- **One bad slide breaks the deck:** no per-slide isolation found in `ppt-service/full_generation.py`; the job reports only "Presentation generation failed." (`ppt-service/ppt_jobs/manager.py`). See N01.
- **No permission:** a login with the page but without `ppt.edit` sees a generic "Failed to update slide". Not verified live.
- **Slow:** video upload compresses in the browser (`fields/compress-video.ts`); previews render on the server. No time estimate.

## 6. Known defects affecting this flow
- K01: fixed in code. `resolveDeckSlideOrder` (`src/lib/ppt/apply-ppt-sequence.ts`) adds enabled slides created after the saved deck. Gaps (code review, not verified live): an older slide enabled later is not added; reordering here does not change a saved deck (K09 drift).
- K02: not examined.
- K03: root cause found. `api/ppt/slide-health/route.ts` builds rows from `SLIDE_CATALOG` only, so custom and copied Designation slides show "No role linked".
- K04: a copy is an independent clone. `clone/route.ts` makes key `__clone_<time>`, label "(Copy)", `isCustom: true`, copied config and files. Nothing records the original, so a read-only copy cannot be told from a custom slide.
- K05: no Edit on system Designation or Rules-based rows. Welcome has one editable field, the date (`ppt-service/meeting_config.py`). Content, layout, preview sit behind three icons.
- K09: the layout picker has no compatibility filter (`isLayoutCompatible` is used only in `managed-layout-publication.ts`). A mismatched layout is not stopped.
- K10: no photo on Welcome; the generator sends date, name, tagline, meeting number (`generators/data-driven.ts`).
- K11: overlapping section names (Announcements, Announcements & Sponsors, Closing, Final Closing, Reports & Closing, Templates).
- L14, N01: not traced here.
- New (code review, not verified live): delete uses a browser `confirm()` and has no undo. Layouts are stored as a snapshot on each slide (`appliedLayoutSnapshot`); whether a layout edit reaches slides is not verified (W2). `/slide-rules` also toggles slides.

## 7. Approved straight-line path (Gate 1, 8 Oct 2026)
This replaces the draft path. The Slide Manager order is the one meeting order; generation reads it directly.
1. Open Slide Manager. Rows stay in meeting order, which is the order generation uses. A separate, collapsible attention strip lists slides that need content, each with a link that opens the slide in place. There is no attention-first sorting and no saved deck. A readiness count and a one-time starter-deck explanation sit at the top.
2. Use "Add slide to [Section]" on a section header. The common type is preselected, with plain-language labels. The name and section are filled in, and renaming is optional. The slide appears only once the server confirms it, a double press makes one slide, and a failure keeps what was typed and offers Retry.
3. The slide opens in one editor: content, photo, a compatible look applied by default, and a preview with a text summary. "Change look" is secondary and known-invalid layouts are blocked. Edits autosave with a lasting Saving, Saved or Failed status and a lasting Undo (not a timed toast). A Designation slide shows the people from Assignments, read-only. Choosing the role reference is open to the Showrunner as well as the admin: the W4 decision gives the Showrunner the same presentation permissions as the Chapter Admin (owner's words, interpretation to confirm).
4. "Use again" inserts a linked copy right after the original, with no naming dialog. The copy follows the original's content, layout, role and people, and keeps its own position and on or off switch. It shows the original's name and location and an "Edit original" link that returns the user to where they were. The original shows how many times it is reused.
5. Move a slide by dragging, or from the row's actions menu with Move up, Move down and Move to position, also across sections. Each row has a slide-name link, a named on or off switch and an actions menu that is always reachable (no hover). Reorder saves are in order, show Saved or Failed, and have Undo.
6. Delete: an original that has copies cannot be deleted in the ordinary way. The message lists the copies with links. A separate "Delete all" removes the original and its copies and can be recovered.

Target for the representative add, edit, reuse and place task: 5 actions, 0 page hops, 3 decisions. This is provisional and must be measured before any saving is claimed. Today the same task is at least 11 control activations plus one drag (Power User's estimate); the 13 steps and 9 decisions in section 3 are conceptual counts, not clicks.

```mermaid
flowchart TD
  A["Open Slide Manager: meeting order"] --> B["Attention strip: links open the slide in place"]
  A --> C["Add slide to a section"]
  C --> D["Common type preselected: name and section filled in"]
  D --> E["One editor: content, look, preview"]
  E --> F{"Designation slide?"}
  F -->|"Yes"| G["People come from Assignments: admin or Showrunner picks the role"]
  F -->|"No"| H["Autosave: Saving, Saved or Failed, lasting Undo"]
  G --> H
  H --> I["Use again: linked copy right after the original"]
  H --> J["Move: drag, or up, down, to position"]
  I --> K["Copy keeps its own position and switch: Edit original link"]
  A --> L{"Delete an original that has copies?"}
  L -->|"Yes"| M["Blocked: copies listed with links"]
  M --> N["Delete all: separate and recoverable"]
```

## 8. Open questions for the owner
Answered on 8 Oct 2026: see section 10 for each answer and for what is still open. The list below is the original draft, kept as the record.
1. Does a copy follow its original live, including role and people? K04. Default: yes.
2. Does a copy keep its own position and on/off switch? Default: yes; only content follows.
3. Deleting an original that has copies: block, or delete copies too? Default: block with a message.
4. Keep "saved decks"? One order driven by Slide Manager would end the drift (K01 gaps, K09). Default: remove them.
5. Welcome photo (K10): one fixed photo, or new each week? Default: fixed photo plus title, date, day.
6. System Designation and Rules-based slides: manual Edit for layout and text only, people still from Assignments? K05, K06. Default: yes.
7. Section list (K11): merge to the order of the 2026-07-14 deck? Default: yes.

## 9. UX-council brief (ready to paste)
**Users:** Chapter Admin and Showrunner (a member with a Leadership Team login), non-technical, working weekly before Wednesday. Also a new chapter admin on day one.

**Job:** have the weekly deck hold the right slides in the right order, add one-off slides, reuse slides, and fix a slide's content, with no rework at generation.

**Device:** desktop first; phone must still work.

**Proposed steps:**
1. Open Slide Manager; slides needing attention first.
2. "Add slide" on a section header; pick type; name and section prefilled.
3. One Edit screen: content, layout, photo, live preview.
4. Designation: pick role and people in the same screen.
5. "Use again" creates a linked, read-only copy with "Edit original".
6. Drag to reorder; auto-save with Undo; live positions.

**Constraints:** Copies are exact read-only copies; the original drives them (owner, 7 Oct). Every non-copy slide gets a manual Edit. Member facts stay sourced from profiles and assignments, with no per-slide overrides. Default starter slides and layouts for new chapters. No written meeting script exists; use the current deck order. Styling comes from the theme, not hard-coded. Technical: Showrunner has ppt rights but not roles rights; decks are built from stored per-chapter slide order.

Material: the numbered steps above. Context: users, job, device as stated.

## 10. UX council verdict and owner decisions (8 Oct 2026)
Council run `20261008-154337-council-ux-w3-slide-manager-ddd0`. Tie-break persona: First-Timer. All 5 critics answered and the judge completed.

### Target counts
- Today: 13 steps (7 conditional), up to 2 hops, about 9 decisions. These are conceptual counts, not clicks. Power User estimates at least 11 control activations plus one drag for the representative add, edit, reuse and place task.
- Draft: 6 steps, 0 hops, about 4 decisions. It names five actions but leaves out save and placement detail.
- Approved target, provisional: 5 actions, 0 page hops, 3 decisions for that task. Defaults remove decisions when accepted. Measure real clicks, including menus, placement and recovery, before claiming a reduction. The "3 steps, 2 decisions" figure from Distracted User is not accepted as a demonstrated count.

### Top 5 changes
1. One authoritative meeting order, with a separate attention summary that links to slides in place. Generation reads the stored Slide Manager order and each slide's enabled state. Merge overlapping sections using the most recent good deck, with a recoverable migration. (Impact high, effort medium.)
2. Creation, editing and ordering are recoverable: one autosave model, server-confirmed Saving, Saved and Failed states, retry without duplicates, lasting Undo, serialised reorder saves. (High, high.)
3. Every row action and exact-position move works without hover or dragging: slide-name link, named on or off switch, always-reachable actions menu, Move up, Move down and Move to position, also across sections. (High, medium.)
4. Routine choices default in the unified editor; incompatible layouts are blocked; slide references are kept apart from role administration. (High, high.)
5. Linked-copy behaviour is visible, and deleting an original explains and protects its copies. (Medium, medium.)

### Where the critics disagreed, and how it was resolved
- Deleting an original: Power User preferred one confirmed cascade. Error Magnet preferred blocking. Distracted User suggested converting the copies to standalone slides. First-Timer won: block ordinary deletion, explain and link the copies, and offer a separate explicit "Delete all" with recovery. Conversion to standalone copies is not added, because copies are exact copies.
- Role permissions: First-Timer recommended read-only role controls without roles rights. Power User recommended letting slide editors pick an existing role reference. Distracted User proposed filling people automatically from the portal sync. Selecting a slide reference differs from changing chapter assignments, and presentation permission would suit the first. Until authorisation is defined, First-Timer's position holds: show restricted controls with a clear reason, and fill people from existing assignments with no per-slide override and no assumption that the portal supplies role holders. Settled on 8 Oct by the owner's W4 decision: the Showrunner has the same presentation permissions as the Chapter Admin and can pick a role on a slide.
- Where Add lives: Accessibility Auditor preferred one global Add with a remembered section. First-Timer and Power User preferred the section context. The section-level Add stays, with unique section names and labels such as "Add slide to Opening". No hidden remembered destination.
- Where a reused slide lands: Power User preferred choosing the destination during reuse. Distracted User proposed a multi-section checklist. First-Timer and Error Magnet preferred immediate insertion after the original. First-Timer won for the one-click default, with accessible movement afterwards. A destination-first reuse screen is deferred.
- Type defaults: Distracted User proposed inferring the type from the section. First-Timer preferred the common type preselected with plain-language alternatives. First-Timer won; no section-dependent guessing.
- Undo length: Distracted User wanted a durable change history. First-Timer and Accessibility Auditor wanted a lasting Undo until the next change. The lasting Undo of the current change is the first design; a history panel is deferred.
- Section freedom: Distracted User proposed locking the standard sections and forbidding cross-section moves. First-Timer expects Move to support recovery and placement, and there is no written meeting script. Cross-section movement stays; the latest good deck is only the default order.
- Counts: Distracted User proposed three steps and two decisions. Power User warned that conceptual steps hide omitted actions. The conceptual baseline is kept and Power User's task target is used provisionally.

### Owner decisions, 8 Oct 2026 (binding)
- Accepted the council verdict.
- Deleting an original slide that has copies is blocked, and the message lists the copies with links. A separate, recoverable "Delete all" exists.
- A Showrunner can select roles on slides. This follows the owner's W4 decision (owner's words, interpretation to confirm): for presentation work the Showrunner has the same permissions as the Chapter Admin. It replaces the earlier decision that role selection stays restricted until permissions are defined.
- Saved decks are removed (decided in W6, with a prior staging check), so generation uses the Slide Manager order.

### Answers to the open questions in section 8
1. Does a copy follow its original live, including role and people: ANSWERED. Yes. Copies inherit content, layout, role and people live.
2. Does a copy keep its own position and on or off switch: ANSWERED. Yes; only content follows.
3. Deleting an original that has copies: ANSWERED. Block, list the copies with links, and offer a separate recoverable "Delete all".
4. Keep saved decks: ANSWERED. No. They are removed; the Slide Manager order is the only order (W6).
5. Welcome photo (K10): ANSWERED. A fixed photo and a remembered title, with the date and day derived when available. No weekly photo choice.
6. System Designation and Rules-based slides: ANSWERED. Every non-copy slide gets the editor, including built-in and rule-driven slides. People still come from Assignments.
7. Section list (K11): ANSWERED in principle. Merge overlapping sections using the most recent good deck, keeping relative slide order, with a recoverable migration. The draft named the 2026-07-14 deck; confirm which deck is "the most recent good deck" when the migration is written.
8. Which permission lets a Showrunner pick a role on a slide (raised by the council, not in the section 8 list): ANSWERED by the W4 decision. The Showrunner can; for presentation work the Showrunner has the same permissions as the Chapter Admin (owner's words, interpretation to confirm). Not covered: adding, removing or merging members, and billing.

Still open or to do:
- Showrunner role-reference permission: decided in W4 (see answer 8). Still to do: build the concrete permission mapping and confirm the reading of the owner's words.
- Starter slides still have to be checked: required content per slide type, the false "Designation" warnings on custom and copied slides (K03), and disabled slides with errors.
- Deferred: destination-first reuse, a durable Recent Changes panel, a glossary of slide types, and desktop or tab-title generation notices.
- Measure the representative task (menus, placement, recovery) once the save and reuse interactions are specified.

## 11. Unhappy paths added by the council
- Starter slides or layouts are loading, missing, half-seeded or failed. Tell initialisation failure from an empty filter and offer a setup recovery action. Starter slides that lack required content, false Designation warnings on custom or copied slides, and disabled slides with errors need defined rules and an explained attention status.
- Permissions: the presentation module or page right is missing, the user is view-only, an operation is unauthorised, or rights change mid-edit. Explain the limit before the unavailable work starts.
- Creation: it fails, times out after reaching the server, is double-submitted or finishes after an interruption. Keep the input; no duplicate or phantom slides. A default-named slide left unfinished, or the wrong type, section or position, needs a safe correction or cancel.
- Uploads and links: oversized, unsupported, wrong, interrupted or partly successful uploads keep the other fields and the earlier valid file, with accessible Retry, Replace or Undo. Invalid or unreachable video or PowerPoint links.
- Interruptions: refresh, navigation, lost connection, a closed tab, re-login or session expiry. Restore recoverable work and tell saved fields from failed ones.
- Concurrency: two users editing or reordering, or delayed requests arriving out of order. Never show an unsaved or conflicting result as saved. A user resuming a sourced-data slide across the 21:30 lock meets stale data or a sync conflict.
- Sourced data: a role with nobody assigned, missing or inaccessible source facts, or no unambiguous member by exact name. Name the source problem; no fuzzy matching and no per-slide override.
- Layout and preview: an incompatible or unavailable layout, text too long, or too many people. Keep exact names with no truncation and show an actionable warning. A slow, failed or stale preview shows its own status and a text summary.
- Reordering: a failed reorder save or Undo, a dropped connection, Undo after another change or a refresh, an accidental move found late.
- Filters: search or the attention filter hides context during a move; zero results persist after returning; all slides disabled. Show the active filters with a reset or "show disabled" action.
- Copies: creation fails or the copy does not appear locally; the original is stale, unavailable or deleted elsewhere; the original and its copies have different enabled states.
- Deletion: deleting an original with copies, deleting a copy, cancelling, undoing. Name the dependencies and restore occurrence order and enabled state.
- Access needs: keyboard, switch, screen-reader and touch users need exact-position movement, reuse and upload without hover or dragging. When an attention fix or a toggle removes the focused row, an editor closes, or "Edit original" changes context, restore a meaningful focus and scroll position.
- Small screens and zoom: phone or high zoom must not hide statuses or controls; the preview should not need two-axis scrolling; reduced motion is respected.
- Migration: identically named sections that map wrongly, or an old saved deck that conflicts with the stored order. Give a recoverable mapping and one authoritative result.
- Generation: one or several slides fail, the connection drops after partial output, or the build succeeds with skipped slides. Keep the usable result and name the failed slides, their intended positions and repair links, with no approval gate.
