# BNI PPT — session changes design (2026-04-20)

Nine changes: eight to the auto-generated Kronos weekly meeting deck, and one UX improvement on `/designations`. Each item is self-contained; where safe, items can ship in parallel worktrees.

Data-driven principle applied throughout: new visual params (font sizes, colors, photo sizes, text reserves) are exposed as **meeting-data fields read by templates with defaults**, not hardcoded template forks or title-sniffing. This becomes the knob surface for the future theme-builder UI without template rewrites.

---

## 1. Score-color ring on member photo (weekly presentation + R&T)

Draw a 3pt ring in the member's previous-month score color (GREEN `#4caf50` / AMBER `#ff9800` / RED `#f44336` / GREY `#9e9e9e`) around the **main** photo on Weekly Presentation and Referrals & Testimonials slides. Replaces the existing 2pt grey border — no halo.

- **Previous month** = `YYYY-MM` of `(meetingDate - 1 month)`. E.g. April meeting → March.
- **No score available** → fall back to current 2pt `#BFBFBF` grey border.
- **Next-presenter thumbnail** (bottom-right on weekly_presentation): no ring — main photo only.

### Data flow
- Node (`src/lib/ppt/generators/rules-based.ts`, weekly presentation + R&T builders): for each member, read latest `MonthlyScore` for the prev-month key. Pass `photo_ring_color` (hex, nullable) on the member data dict.
- Python `_add_rounded_photo` (`theme.py`): accept new optional `ring_color_hex` / `ring_pt` params. Default falls through to existing border. Called from `templates_weekly.py` photo-mode path.

### Files
- `src/lib/ppt/generators/rules-based.ts` — compute prev-month color per member
- `ppt-service/theme.py` — extend `_add_rounded_photo`
- `ppt-service/templates_weekly.py` — pass ring params for main photo only

---

## 2 & 3. Membership Committee + Extended LT — role emphasis

Both slides use `multi_person`. Role text currently 11pt DARK_GRAY regular. Bump role to same size as name, **14pt BLACK bold**. Apply only to these two slides.

### Layout params (data-driven overrides)

| Slide | Count | name_pt | role_pt | role_color | role_bold | t_reserve | ph_override |
|---|---|---|---|---|---|---|---|
| slide_12 Membership Committee | 5 | 14 | 14 | BLACK | true | 0.55" | 1.70" |
| slide_17 Extended LT | 8 | 14 | 14 | BLACK | true | 0.55" | 1.45" |

Layout verified against no-overlap guard: MC row2 bottom = 6.25", ELT row2 bottom = 6.00" (limit 6.31").

### Data flow
- Node: add `name_pt`, `role_pt`, `role_color`, `role_bold`, `t_reserve`, `ph_override` to `meetingData.slides["slide_12_membership_committee"]` and `slides["slide_17_extended_lt"]` — either via meeting_config defaults or generator hook.
- Python `_build_multi_person_rows` + `_add_multi_person_text_block`: accept overrides, fall through to existing count-bucketed defaults.

### Files
- `ppt-service/templates_person.py` — extend `build_multi_person_slide` / `_build_multi_person_rows` / `_add_multi_person_text_block` to read overrides
- `ppt-service/meeting_config.py` — add defaults for slides 12 and 17 OR inject via Node generator (decide during implementation; defaults-in-config keeps it declarative)

---

## 4. Leadership Team designation — render per-member slides

**Bug:** `src/lib/ppt/generators/designation.ts` only splits `multi_person`. Single-member templates (`single_person`, `presenter_card`, `side_by_side`) with >1 designation silently drop all but the first member via `buildSlideData`'s `members[0]`.

### Fix
```ts
const SINGLE_MEMBER_TEMPLATES = new Set(["single_person", "presenter_card", "side_by_side"]);
const isSingle = SINGLE_MEMBER_TEMPLATES.has(templateKey);
const effectiveMax = isSingle ? 1 : role.maxPerSlide;
const supportsSplit = MULTI_MEMBER_TEMPLATES.has(templateKey) || isSingle;
```
Replace `if (supportsSplit && roleMembers.length > role.maxPerSlide)` with `if (supportsSplit && roleMembers.length > effectiveMax)`. Reuses the existing `slideKey__2`, `slideKey__3`... suffix pattern.

### Slide numbering
`src/lib/ppt/slide-numbering.{mjs,ts}` and `src/lib/ppt/slide-health.mjs` must recognise single-member split: rendered-slide count for a DESIGNATION mapping with single-member template = `max(1, designation_count)`. Verify whatever currently computes `RULES_BASED_MAP` / catalog count for multi_person also handles this case.

### Files
- `src/lib/ppt/generators/designation.ts` — split logic
- `src/lib/ppt/slide-numbering.mjs` / `slide-numbering.ts` — numbering for split
- `src/lib/ppt/slide-health.mjs` — per-slide count resolver

### Scope
Applies to **all** `single_person` / `presenter_card` / `side_by_side` DESIGNATION mappings across every role, not just Leadership Team. On prod today, Leadership Team (2) is the visible symptom — no other role currently maps a single-member template to a role with >1 designation, but the fix is general.

---

## 5. Slide-manager editor — add missing field type renderers

Audit of `ppt-service/meeting_config.py` vs `src/app/(dashboard)/slide-manager/fields/index.tsx`:

| Type | Slides | Fix |
|---|---|---|
| `visitor_list` | slide_51, slide_69 Welcome Visitors | `VisitorListField.tsx` wrapping existing `src/components/ppt/VisitorListEditor.tsx` (takes chapterId for "invited by" roster autocomplete, same as `PersonListField`) |
| `number` | slide_46 Weekly Presentation, slide_66 R&T (Timer seconds) | `NumberField.tsx` — numeric-only TextField with `inputMode="numeric"` |
| `slot_list` | slide_61 Speaker Rotation (Launch Pad) | `SlotListField.tsx` — presenter slot editor (N slots × {time, name, topic}), shape lives in `ppt-service/templates_misc.py:speaker_rotation` |
| `committee_rows` | slide_12 Membership Committee | **Convert meeting_config to `person_list`** — Python dispatches slide_12 through `multi_person` which consumes `people` (flat list) not `rows`. `_build_single_committee_slide` in `templates_person.py` is dead code and can be removed. |

### Files
- `src/app/(dashboard)/slide-manager/fields/VisitorListField.tsx` (new)
- `src/app/(dashboard)/slide-manager/fields/NumberField.tsx` (new)
- `src/app/(dashboard)/slide-manager/fields/SlotListField.tsx` (new)
- `src/app/(dashboard)/slide-manager/fields/index.tsx` — add 4 switch cases (and update the `PythonFieldDef` `type` union if it lists types)
- `ppt-service/meeting_config.py` — change slide_12 field from `committee_rows` → `person_list`
- `ppt-service/templates_person.py` — remove dead `_build_single_committee_slide`

---

## 6. Silver Sponsors 2nd copy — alternating name + video

New template `sponsor_video_sequence` replaces the `multi_person` mapping on `slide_49_silver_sponsor_announce`. `slide_07_silver_sponsors` (first copy) stays as `multi_person`.

### Behaviour
For each sponsor in order:
1. **Name card slide** — uses the updated `single_person` (#7 layout: photo left, right-column name/category/company, no next-presenter).
2. **Video slide** — full-bleed video (canvas 13.333×7.5), no title, no chrome. Only emitted if `productServiceVideo` present on the member profile; otherwise skipped.

6 sponsors with 4 having videos → 10 rendered slides. `slideKey__1`, `slideKey__2`, ... indexed in emission order.

### Data flow
- Node `buildDesignationSlides`: recognise `sponsor_video_sequence` template. For each member, emit two slide-units. Slide-unit shape:
  - name card: `{ __unit: "name", name, company, category, photo }`
  - video: `{ __unit: "video", video_path }` — only if video exists
- Python `/generate-full` loop or a dedicated template function that expands the unit list into Python slides (one `prs.slides.add_slide` per unit).

### Files
- `src/lib/ppt/types.ts` — `buildSlideData` new case
- `src/lib/ppt/generators/designation.ts` — recognise template, emit N sub-slide keys
- `ppt-service/slide_templates.py` — `TEMPLATE_MAP` entry
- `ppt-service/templates_misc.py` or new `templates_sponsors.py` — renderer(s) for name-card + full-bleed-video units
- `src/lib/ppt/slide-numbering.mjs` + `slide-health.mjs` — count = `N + number_with_video` per mapping

---

## 7. single_person — top-weighted right column matching weekly_presentation

Current `build_single_person_slide` clusters text at the bottom half (name y=4.62, company y=5.30, category y=5.95 — nearly touching the footer at 6.31). Also: `buildSlideData` drops `company` + `category` when passing data from DESIGNATION roles → those fields render empty.

### New layout

Photo left at **3.8" × 4.5"** starting (0.55", 1.50"). Right column at **x=5.0"**. Matches weekly_presentation photo mode.

| displayMode | Row 1 | Row 2 | Row 3 | Row 4 |
|---|---|---|---|---|
| `ROLE_TITLE` | Role y=1.55, h=0.75, **28pt BLACK bold** | Name y=2.40, h=0.95, **44pt RED bold** | Category y=3.45, h=0.70, **28pt BLACK bold** | Company y=4.25, h=0.80, **24pt RED regular** |
| `COMPANY_INFO` / `MEMBER_NAME` | Name y=1.55, h=0.95, **44pt RED bold** | Category y=2.60, h=0.70, **28pt BLACK bold** | Company y=3.40, h=0.80, **24pt RED regular** | — |

No next-presenter line, no timer badge. Same `fit_font_size` ladders as `templates_weekly.py` so long text shrinks gracefully instead of wrapping past the frame.

### `buildSlideData` single_person data shape
```ts
{
  name: fullName(m),
  role: displayMode === "ROLE_TITLE" ? resolveRoleSubtitle(roleName, m.subRoleTitle) : "",
  company: m.profile?.companyName || m.company || "",
  category: m.profile?.presentingCategory || m.profile?.bniCategory || m.category || "",
  photo: photo(m),
}
```
`subtitle` key retained for backward-compat reads; template prefers `role`. `side_by_side` and `presenter_card` inherit the look via existing delegation.

### Files
- `src/lib/ppt/types.ts` — extend `buildSlideData` single_person / side_by_side / presenter_card cases to pass `company` + `category` + (for single_person) `role` gated by displayMode
- `ppt-service/templates_person.py` — rewrite right-column layout in `build_single_person_slide`

---

## 8. Meeting date from /ppt-builder not propagating

`POST /api/ppt/auto-generate` never reads `body.meetingDate`. Ppt-builder sends it formatted as `"DD Month YYYY"` (e.g. `20 April 2026`); the server drops it; slide_01 falls back to its SlideDefinition.config or the `"3 - April - 2026"` placeholder.

### Fix
In `src/app/api/ppt/auto-generate/route.ts` POST, after the SlideDefinition.config merge (step 3.5) and before the `body.slides` merge (step 4), inject:
```ts
if (typeof body.meetingDate === "string" && body.meetingDate.trim()) {
  slides["slide_01_welcome"] = {
    ...(slides["slide_01_welcome"] || {}),
    date: body.meetingDate.trim(),
  };
}
```
Picker always wins over saved config for slide_01's date field.

### Files
- `src/app/api/ppt/auto-generate/route.ts`

---

## 9. /designations — sticky save bar (unsaved changes always visible)

**Problem:** The Save Changes button + "Unsaved changes" badge sit in the top header and scroll away. On long designation lists (26 roles on prod), users edit far down the page and forget to save.

### Design — context-aware sticky save bar

- **Clean state** (`hasChanges=false`): no sticky bar. Normal header (title + description) scrolls with the page. Zero visual noise.
- **Dirty state** (`hasChanges=true`): compact sticky bar appears. Stays visible through scroll until the user saves. Removes the existing Save button from the main header to avoid duplication.
- **Bar composition:** amber dot + "N unsaved change(s)" label on left, **Save Changes** CTA on right. `backdrop-blur-md`, amber-tinted background (`bg-amber-50/90 dark:bg-amber-950/80`), `border-b border-amber-500/50`. Uses existing theme tokens.
- **Motion:** 200ms slide-down + fade-in on entry; one-time subtle pulse on Save button when dirty flips on; `prefers-reduced-motion` → instant.
- **Success feedback:** on successful save, bar transitions amber → green with "Saved" label for ~1s, then fades out.
- **Error state:** bar stays amber with red-outlined Save button + inline toast (existing `sonner` wiring).
- **Z-index:** 30 (above page content, below Dialog z=50).

### Responsive behavior

| Viewport | Behavior |
|---|---|
| `<640px` phones | Bar anchors **bottom** (thumb zone), respects `safe-area-inset-bottom`. Full-width 44pt Save button, "N unsaved" caption above. Bar height ~72px. |
| `640–1024px` tablets | Bar anchors **top**, horizontal single row. Height 56px. |
| `1024–1536px` desktop | Same top-anchored bar. Inner content constrained to `max-w-7xl` centered. |
| `≥1536px` 2xl / ultra-wide / 32" | Bar background spans edge-to-edge (full viewport width); inner content stays `max-w-7xl` centered. Save button and dirty badge stay in the user's focal zone instead of drifting to opposite far corners of a 3840px display. |

### Extras
- **Keyboard shortcut:** `Cmd/Ctrl+S` triggers save when `hasChanges=true`; documented in tooltip.
- **Beforeunload guard:** browser "You have unsaved changes" confirm when dirty — hooks into existing `hasChanges` state.
- Applies **only** to the main page's Save (designation assignments). The role-edit dialog's internal Save (line ~1429) is inside a `Dialog` and is unaffected.

### Files
- `src/app/(dashboard)/designations/page.tsx` — mount the sticky bar, remove inline Save from main header
- `src/components/layout/UnsavedChangesBar.tsx` (new) — extracted as reusable component. Slide-manager + future theme-builder can adopt the same pattern. Fits the theme-builder memory's "data-driven UX primitives" direction.

---

## Parallel-worktree dispatch groups

Changes grouped by touched files to minimize merge conflicts:

| Group | Items | Rationale |
|---|---|---|
| **A. Python templates_person.py** | 2, 3, 7 | All modify `templates_person.py`; bundle into one worktree. |
| **B. Python weekly + theme** | 1 | `templates_weekly.py` + `theme.py`. Node ring-color wiring in `rules-based.ts` can go in this worktree too. |
| **C. designation generator + numbering** | 4, 6 (Node half) | Both touch `generators/designation.ts` + `slide-numbering`. |
| **D. slide-manager editor** | 5 | Isolated to `src/app/(dashboard)/slide-manager/fields/` + meeting_config field-type change. |
| **E. auto-generate route** | 8 | 1-line injection. Tiny worktree, can run anywhere. |
| **F. Python sponsor template** | 6 (Python half) | `templates_misc.py` / new file + `slide_templates.py`. Coordinate with C. |
| **G. Designations sticky bar** | 9 | Isolated to `designations/page.tsx` + new reusable component. Fully independent. |

Groups A–F are mostly independent. Group C and F share item 6 — sequence: implement C first (designation generator understands new template), then F (Python renderer).

---

## Resolutions — open questions answered

- **#7 scope:** Conditional layout. New top-weighted right column activates only when `company` or `category` is non-empty. Pure-announcement slides (name + subtitle only, no company/category) keep the existing center-weighted layout. Gating happens inside `build_single_person_slide`.
- **#2/#3 override plumbing:** **Node-side override table**, not meeting_config defaults. Lives in `src/lib/ppt/generators/designation.ts` (or a new `slide-overrides.ts` keyed by slide_id). Python templates read override fields with fallbacks — no Python changes needed for unaffected slides. Forward-compatible with the planned theme-builder UI (chapter-scoped per-slide knobs).
- **Verification strategy:** automated + deterministic, no manual spot-checks.
  - **Python templates:** `pytest` structural assertions via python-pptx reads (shape count, positions ±0.05" tolerance, font size, color hex, line width). python-pptx output is deterministic → structural = visual truth.
  - **Node generators:** vitest unit tests on pure functions.
  - **Frontend (#5, #9):** Playwright E2E at viewport breakpoints 375px / 1024px / 2560px.
  - **End-to-end:** fixture calls `/api/ppt/auto-generate`, unzips the bundle, runs structural assertions on key slides. Runs in CI before merge.
- **Skills invoked during implementation:** subagent-driven-development (parallel dispatch), test-driven-development (tests first), verification-before-completion (no success claims without evidence), ui-ux-pro-max + frontend-design (any UI/UX judgment calls).

## Verification

Post-implementation, regenerate prod PPT via the canonical script at `d:/Projects/GoGreen/scripts/pptx-hyperlink-poc/` and spot-check:
1. Weekly Presentation — ring color on main photo matches member's March score; next-presenter thumbnail unringed.
2. Membership Committee + Extended LT — role text 14pt BLACK bold, no row overflow.
3. Leadership Team — two rendered slides, one per designated member, correct layout per #7.
4. Slide-manager — edit slide_51 Welcome Visitors, slide_46 Weekly Presentation Timer, slide_61 Launch Pad, slide_12 Membership Committee: no "Unknown field type" errors.
5. Silver Sponsors 2nd copy — alternating name/video slides, members without videos get name-only.
6. single_person slides (LT, President, sponsor name cards) — text top-weighted, full right-column layout.
7. /ppt-builder — pick a date, generate, verify slide_01 shows that date.
8. /designations — make an edit, scroll down, confirm sticky save bar is visible on phones (bottom-anchored) and desktop (top-anchored); verify Cmd/Ctrl+S saves; verify beforeunload prompt fires when dirty.
