# W2 Layouts: single vs multi, fields under photos, layout library
Status: Gate 1 APPROVED by owner 8 Oct 2026 (UX council run 20261008-154337-council-ux-w2-layouts-6777, tie-break First-Timer). Covers tasks: J01, J04, J05, J06, J07, J09, J10, L01, L02. Code read at gitlab/next 5d8a794a.

## 1. Users, roles, device
- Chapter admin, Super Admin, Showrunner (all hold `ppt.edit`, `src/lib/authorization/chapter-action.ts`). Other leadership members given the page see it read-only (`canEditLayouts`).
- Needs the "ppt" plan. Desktop only (1024 px and wider).
- Two routes: `/layouts` is the real editor (`src/app/layouts/page.tsx`, outside the dashboard shell); `/{chapterSlug}/layouts` only redirects to it. The chapter comes from the chapter switcher, not the URL.
- Used rarely, so users forget how it works.

## 2. Jobs
A chapter admin wants every member slide to show the right details under each photo, so that decks look consistent without manual fixing. The admin wants to choose once whether a group of members goes on one slide or one slide each. The admin wants a ready starter set of slides and layouts on day one. The admin wants a change to a layout to reach every slide that uses it.

## 3. Today's path (straight line)
Goal: change how member slides look, then get it into the deck.
1. Sidebar "Layouts". HOP 1 to `/layouts`. (Slide Manager also deep-links in: `src/app/layouts/lib/slide-manager-context.ts`.)
2. New chapter: the layout list call auto-creates about 30 "Starter: ..." layouts (`GET /api/master-layout`). Starter slides come from `src/lib/seedRoleDefaults.ts`.
3. Left panel "Slide Deck": find the layout in 13 fixed groups (Opening, Success Stories, Sponsors & Partners, ...) or search.
4. If none fits: "+ New". Pick one of 6 category chips, then one of about 42 ready designs (seven different member-card designs sit in "Members" and "Clubs & recognition"), name it. Or start Blank. File: `NewLayoutDialog.tsx`, `src/lib/ppt/managed-layout-catalog.ts`.
5. Edit. Member-card layouts are locked: "Card purpose", "Fields" and "Capacity" are read-only text; to change fields, pick another layout. Older layouts: move and style each box.
6. Set "photos in preview" (1 to 8) to see the arrangement.
7. Save. Status pill reads "Saved, not applied".
8. Pick the target in the toolbar: all slides, member slides, static slides, or chosen slides.
9. "Apply Layout". The server freezes a copy of the layout onto each target slide (`appliedLayoutSnapshot`, `.../slide-definitions/target-layout/route.ts`). Later edits do not reach those slides until Apply is pressed again. Status pill: "Applied".
10. Single or multi, and the subtitle, are set elsewhere: `/{slug}/assignments`, gear on each role: "Subtitle shown under member names" (5 modes), "Max members per slide", "Max slides". HOP 2. Single card vs group grid is chosen when a role is linked to a slide (`RoleDefinitionDialog.tsx`, W4).
11. Chapter-wide "Default max members per slide" (8) is in Settings, Presentation & Media (`ChapterPPTDefaultsTab.tsx`). HOP 3. The sponsor cap and the same subtitle setting also sit on `/{slug}/slide-rules`. HOP 4.
12. Check: "Preview draft" opens one rendered slide in a pop-up window, only if a compatible slide exists. Whole deck: generate on Showrunner or Slide Manager. HOP 5.

**Count: 12 steps, 5 page hops, about 10 decisions (layout, new or existing, design, edits, preview count, target, apply, subtitle mode, per-slide cap, chapter cap).**

## 4. Reduction questions per step
| # | Remove? | Default? | Defer? | Automate? |
|---|---|---|---|---|
| 1 | - | - | - | - |
| 2 | - | Starter set is the default | - | Already automatic |
| 3 | Cut 13 groups to a few | Open on member layouts | - | - |
| 4 | Remove 7 member designs: keep 2 | Default design per kind | Rare designs | - |
| 5 | Remove per-box editing for members | Fixed positions | Advanced | Fixed sizes by count |
| 6 | Remove | Preview 1 to 8 by default | - | - |
| 7 | Merge with 9 | - | - | Save = live |
| 8 | Remove | Default: all slides using it | Custom targets | - |
| 9 | Remove (live link) | - | - | Update slides at once |
| 10 | Move into the layout page | Chapter default | Per-role override | - |
| 11 | Merge with 10 | 8 | - | - |
| 12 | Remove hop | - | Full deck on request | Preview in place |

## 5. Unhappy paths
- First run: starters appear on their own, so the "Start with a theme" gallery (6 colour starters) is probably never seen. Not verified live.
- Zero results: search says "No slides match". "Preview draft" is greyed out with a tooltip when no compatible slide exists.
- Errors: save conflict ("server has a newer version"); Apply refused if the layout changed (409, "Save or refresh, then apply again") or its geometry is invalid, which keeps one bad layout out of the deck. More members than capacity paginate to extra slides.
- Data loss: switching layouts in the left panel, or closing the tab, with unsaved edits shows no prompt (no unsaved guard found in `src/app/layouts`). Not verified live.
- Destructive: "Clear library" archives every layout after one browser confirm.
- No permission: read-only editor for non-editors; API 403.
- Slow: preview is one server render; apply is one transaction.

## 6. Known defects affecting this flow
- J01: layouts are not live-linked. Apply freezes a snapshot per slide.
- J04: bad names ("Recovered...", "Default - key") are in production data, not current code (new names: "Starter: ..."). "Store the deck" is unclear. A separate "Presentation Deck" mode in the same page builds free decks; its link to the meeting deck is not verified.
- J05: no chapter choice between single and multi. Today it is per slide template and per role.
- J06: subtitle mode is set per role in three places (Assignments, Slide Rules, Role dialog). Layout cards fix the field set (assignment, company, category, or name only).
- J07: four video designs exist (centred, full-slide with chrome hidden, large branded, video and text). No-overlap with header and footer: not verified.
- J09: member-card designs default to rounded photos; LT20 forces plain rectangles through the theme.
- J10: partly built (starter layouts and starter slides). Content of the set not owner-approved.
- L01 and L02: two capacity systems: reference cards allow 8; older grids allow 4 (assignment), 6 (company, category), 8 (name only) (`src/lib/ppt/member-card-layouts.ts`). Fixed sizes by count are owner-decided for LT20.
- Found in code review, not yet verified live: three ways to set a slide's layout (Layouts Apply, Slide Manager picker, Settings "Presentation Layout Theme"); a Settings preset outranks a custom layout (`LayoutsEditor.tsx`).

## 7. Approved straight-line path (Gate 1, 8 Oct 2026)
This replaces the draft path. Single or multi is a chapter-wide setting only. There is no per-role override.
1. Open Layouts. The chapter is named in the heading, the title and the save result. The page opens on the chapter's active member layout. Member layouts come first, other groups are collapsed, and "New" and "Blank" sit behind a secondary action. Starters are already in use; "Used on N slides" is shown on each layout.
2. Tick the fields under each photo: Name is shown as "Name, always shown"; Category, Role and Company are optional and labelled with real examples. The preview updates by itself. It shows real chapter examples at the relevant member counts, including the worst-fitting real example, with a text summary of the fields, the pagination and the resulting slide count. Names are never truncated.
3. Only if grouping must change: one chapter-wide control, "one member per slide" or "group 2 to 8", default 8. Changing it shows how many slides are added or removed. There is no per-role setting and no hidden override.
4. Save once, deliberately. The number of slides affected is shown beside Save. Save is live on every slide that uses the layout, with no Apply step. A lasting status shows the changed slides and an Undo button. Unsaved work is kept as a draft, and the page warns before it is discarded. Revision history stays available after the status is dismissed or the page is left.

Target for a routine edit: 3 steps (open, adjust fields, Save), 0 hops, about 2 decisions. For k fields toggled, about 2 + k clicks, or 3 + k if another layout must be chosen. The step counts for today and the draft are not click measurements; measure the same repeat-edit task before claiming a saving.

Prerequisite: existing slides and member settings must first be migrated to live layout references, with one authoritative configuration. Without it the short path above cannot work.

```mermaid
flowchart TD
  A["Open Layouts: active member layout, chapter shown"] --> B["Tick fields under the photo"]
  B --> C["Automatic preview: real examples, text summary, slide count"]
  C --> D{"Change grouping?"}
  D -->|"Yes"| E["Chapter-wide: one per slide, or 2 to 8, default 8"]
  D -->|"No"| F["Save: affected slides counted"]
  E --> F
  F --> G["Live on all slides using the layout"]
  G --> H["Lasting status, changed slides, Undo"]
```

## 8. Open questions for the owner
Answered on 8 Oct 2026: see section 10 for each answer and for what is still open. The list below is the original draft, kept as the record.
1. Single or multi: one chapter-wide setting, or per role as today? (J05) Default: chapter-wide, per-role override kept hidden.
2. Fields under photos: set once per layout (all slides on that layout match), or still per role? (J06) Default: per layout; retire the role setting.
3. Multi cap: allowed range and default for the chapter? (J05, L01) Default: 2 to 8, default 8.
4. Live link: should Save update every slide at once, with Undo instead of an Apply step? (J01) Default: yes.
5. Starter set: approve which slides and layouts are in the default set. (J10) Default: today's starter slides plus the two member kinds and the video designs.
6. Do the four video designs cover J07, or are more needed? Default: they cover it.
7. Rename old layouts ("Recovered...", "Default - key") by a one-off data fix? (J04) Default: yes.
8. Keep or hide the "Presentation Deck" mode in this page? (J04) Default: hide.

## 9. UX-council brief (ready to paste)
Users: chapter admin (main), Showrunner. Non-technical; uses this a few times a year.

Job: make every member slide show the right details under each photo, choose whether a group goes on one slide or one each, start with a ready set, and have layout edits reach all slides using them.

Device: desktop, 1024 px and wider.

Proposed steps:
1. Open Layouts; starters ready.
2. Pick Single member or Multi member.
3. Tick fields under photo (Name always on; Category, Role, Company optional).
4. Choose one per slide or group up to N (up to 8).
5. Save; live on all slides; Undo.

Constraints:
- Decided: layouts work like PowerPoint slide masters; editing a layout updates every slide using it; layouts decide which member fields show (J01).
- Decided: only two member categories, single and multi; the chapter chooses; multi covers up to 8 with a per-chapter cap (J05).
- Decided: Name compulsory; Category, Role/Assignment title, Company optional in any mix; the per-role subtitle mode is retired (J06).
- Decided: positions and sizes are fixed per member count (2 = 3.82x4.24, 3 = 3.08x3.42, 4 = 2.59x2.88, 5-7 = 1.47x1.63, 8 = 1.10x1.22 in) (L02). Photos are plain rectangles in LT20 (J09).
- Decided: a default set of slides and layouts for every chapter (J10); video layouts with no overlap with header or footer (J07).
- Technical: Apply snapshots layouts per slide (migration `20261004013000`); the live link needs that changed. Member cards are atomic regions.

Material: the numbered steps above. Context: users, job, device as stated.

## 10. UX council verdict and owner decisions (8 Oct 2026)
Council run `20261008-154337-council-ux-w2-layouts-6777`. Tie-break persona: First-Timer. All 5 critics answered and the judge completed.

### Target counts
- Today: 12 steps, 5 hops, about 10 decisions.
- Draft: 5 steps, 0 hops, about 4 decisions.
- Approved target: 3 steps (open, adjust fields, Save), 0 hops, about 2 decisions. For k field toggles, 2 + k clicks, or 3 + k if another layout must be chosen. Click totals for today and the draft were not supplied and must be measured on the same repeat-edit task; the step totals are not click measurements.

### Top 5 changes
1. Open the chapter's active member layout automatically and remove repeated grouping decisions. One chapter grouping control on demand: one member per slide, or 2 to 8, default 8. Fields belong to layouts; per-role subtitles are retired. (Impact high, effort low.)
2. One explicit Save with lasting, accessible feedback, recoverable drafts and durable Undo. The affected-slide count is shown beside Save. (High, medium.)
3. Migrate existing slides and member settings to live layout references with one authoritative configuration. Retire Apply, target selection and the fixed member field sets. This is a prerequisite for a reliable live Save. (High, high.)
4. Automatically preview real affected slides, pagination and text fit, with a text equivalent. (Medium, medium.)
5. Make chapter context and the ready-to-use library clear; move uncommon choices out of the main flow. (Medium, low.)

### Where the critics disagreed, and how it was resolved
- Save model: Distracted User wanted immediate autosave and a two-step target. First-Timer, Power User and Error Magnet kept an explicit Save. Resolved for First-Timer: one deliberate live Save, automatic draft preservation, lasting Undo and the three-step target.
- Per-role grouping override: First-Timer recommended a hidden per-role override, available to Super Admins only, with a visible exception badge. Distracted User, Power User, Error Magnet and Accessibility Auditor said to remove it unless a recurring need is shown. The council applied the First-Timer tie-break and kept the restricted override. The owner overruled the tie-break on this point: the override is removed (see the owner decisions below).
- Kind selection: Distracted User kept the kind selection and dropped step 4. First-Timer merged the controls and preferred opening the active kind directly. Power User and Error Magnet deferred grouping changes. Resolved for First-Timer: open the active kind and show one combined chapter grouping control only when needed.
- Preview content: Distracted User preferred maximum-length mock text at eight members. First-Timer preferred several real chapter examples. Power User preferred an actual linked slide. Accessibility Auditor tied the preview to capacity. Resolved for First-Timer: automatic real examples across the relevant counts, including the worst-fitting one, with a text summary and a fallback when the chapter has no data.
- Default fields: Distracted User preselected Category and Company on an unsupported "90%" preference claim. Power User, Error Magnet and Accessibility Auditor kept saved or approved starter fields. The universal preference is rejected, existing selections are kept, and the first starter field mix still needs approval.
- Starter set: Distracted User would carry today's starters forward. Error Magnet favoured a small confirmed set. First-Timer asked which starters must be visible. Resolved for First-Timer: member layouts first, the rest collapsed, today's confirmed weekly starters used provisionally, and exact inventory approval required instead of approving every legacy entry.
- Undo: Accessibility Auditor's immediate Undo lasts until the next edit or navigation. First-Timer needs history after the status closes, and other critics wanted longer recovery. Resolved for First-Timer: lasting immediate Undo plus revision history after dismissal or navigation, with explicit handling of edits made in between.
- Chapter in the URL: Distracted User proposed putting the chapter in the URL. The brief fixes chapter choice through the switcher. The switcher stays, with prominent chapter context and safeguards across tabs; no routing change.

### Owner decisions, 8 Oct 2026 (binding)
- Accepted the council verdict, except one point. The owner overruled the First-Timer tie-break: the hidden per-role grouping override is removed. Single versus multi is chapter-wide only. There is no per-role exception, no Super Admin override and no exception badge.

### Answers to the open questions in section 8
1. Single or multi: ANSWERED. Chapter-wide only, with no per-role override (owner decision above).
2. Fields under photos: ANSWERED. Set once per layout; the per-role subtitle setting is retired.
3. Multi cap: ANSWERED. One member per slide, or a group of 2 to 8; default 8.
4. Live link: ANSWERED. Yes. Save updates every slide using the layout, with Undo and no Apply step. Save stays explicit.
5. Starter set: STILL OPEN. Use today's confirmed weekly starters plus the two member kinds and the four video designs, subject to the owner approving the exact inventory and validating header and footer overlap. The initial field mix also needs approval.
6. Do the four video designs cover J07: ANSWERED. Yes, no more designs without an unmet need. Check all four for overlap with the header and footer.
7. Rename old layouts: ANSWERED. Yes, once, keeping references. The exact legacy naming rules are not settled.
8. Presentation Deck mode: ANSWERED. Hide it, and hide "Store the deck here".

Still open or to do:
- Verify on staging that a Settings preset outranks a custom layout (reported, not verified), and what happens to unsaved edits when switching layouts.
- Clarify when layout changes reach the weekly deck. Do not claim that the 21:30 lock freezes layouts or decks; that lock covers the R&T numbers only.
- Deferred: the wider keyboard and zoom work for the non-member canvas editor (a separate task); alt text and reading order of generated photos; a detailed flow for "Clear library" (it moves out of routine browsing and needs explicit scope, a firm confirmation and a way to restore).

## 11. Unhappy paths added by the council
- Starters: creation or assignment fails, times out, completes in part or is retried. Recover without duplicate layouts and without claiming readiness falsely.
- Entry and empty states: a Slide Manager deep link opens an unexpected layout; search finds nothing; a group is empty; the remembered layout was archived. Explain the entry and give a clear focus target and a fallback. The chapter has no active members, a member lacks a photo or optional details, or no compatible slide exists: say what the preview cannot show and give a fallback.
- Layouts that change nothing: a user edits an unused member kind or a layout used by zero slides. Say it was saved but no deck slide changed.
- Capacity: members exceed capacity, or the cap is lowered. Paginate without omissions or duplicates, report slides added or removed, remove obsolete generated slides, and include this in Undo. Long exact names or optional-field combinations that become unreadable, including one member in a multi layout, show the real fit problem and the fix.
- Save failures: network loss, server failure, session expiry, an unclear timeout before or after the server accepted. Keep the edits and allow a safe retry. A double-click or retry, a newer version saved by another editor, or only some dependent slides looking updated must not cause duplicate or partial commits; show the authoritative result.
- Bad dependents: a dependent slide has invalid geometry or is incompatible. Name the blocker before any live update is committed.
- Undo: after a bulk change, navigation, reload, dismissal or another editor's save; Undo itself fails or restores only part. Define its scope, conflict handling and recovery. Do not offer an unconditional "Keep mine" that could silently overwrite someone else's work.
- Lost work: switching layouts, closing or discarding a tab, or leaving after an interruption. Keep a recoverable draft and warn before an intentional discard.
- Context: the chapter switcher changes during editing, or tabs hold different chapters. Keep chapter-specific work apart and never save to the wrong chapter.
- Access: a read-only leadership user opens a deep link, edit rights are withdrawn mid-session, or the chapter lacks the presentation module. Explain access accurately before editing and keep any draft.
- Timing: an edit spans the 21:30 R&T data lock. Say which deck or later generation receives the change; do not mix the numbers lock with an unverified deck freeze.
- Migration: existing snapshots lack a reliable source layout, legacy role fields or caps conflict, or a Settings preset defeats the layout. Show the exceptions and let them be resolved.
- Clear library: triggered by accident, affects live-linked slides, needs restoring, or restoring fails. Define the scope and a recoverable result.
- Output: whole-deck generation fails although the inline preview was valid, or any of the four video designs overlaps the header or footer. Show a visible failure and a way to recover.
- Access needs: keyboard and screen-reader users must reach the controls, hear save results and search results, tell selected designs apart, and enter and leave a retained preview dialog. At 200% and 400% zoom nothing clips; forced colours keep boundaries visible; reduced motion is respected.
