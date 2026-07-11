# Brand Panel → Live Canvas Redesign

**Date:** 2026-07-11
**Status:** Design approved, pending implementation plan
**Owner:** Sasha (via developer05)

## Background

The Theme > Brand panel (`/layouts` → Theme tab → Brand) lets admins upload a
logo, header image, footer image, and background, plus configure header/footer
text, a countdown timer, and a few other overlays (chapter name, accent line,
gradient). Two bugs were fixed just before this plan (commits `2a1a0f8`,
`cb34e44`, `90def64`, `f41987b`):

1. Uploads failed with a 400 for any SUPER_ADMIN managing a chapter that
   wasn't their own — the upload API ignored the `chapterId` query param.
2. Even after a successful upload, the branding never appeared on the live
   editor canvas — it was only ever wired into the PPTX export pipeline
   (`generate-bundle`, `preview-slide`), never into the canvas admins actually
   look at while designing.

That second fix made brand elements **visible** on canvas, but read-only —
admins still have to go back to the small side-panel form to move/resize
anything. This plan makes them fully interactive on the canvas itself, fixes
several fields that exist in the database but were never wired to any
rendering path at all (header/footer text, full timer styling), and removes
three overlays that are no longer wanted.

## Current state (confirmed by code reading, 2026-07-11)

- `ChapterTheme` (Prisma model) has fields for: logo(s), header image, footer
  image, background, chapter name, accent line, gradient overlay, timer
  (position/size/color/shape/duration), header text, footer text.
- `src/lib/ppt/chapter-theme-elements.ts` (`mergeChapterThemeIntoDocument`)
  only merges background + header/footer images + logos into the rendered
  document. It has **no logic at all** for chapter name, accent line,
  gradient, timer, or header/footer text — those fields sit in the database
  and the side-panel UI, unused by every rendering path (canvas and export).
- `src/app/layouts/components/ThemeTab.tsx` contains its own small,
  independent interactive preview (`SlidePreview`, ~228×128px) with its own
  mouse-drag logic for header/footer resize and chapter-name positioning.
  This is separate from, and duplicates, the drag/resize/select system
  already built into the main canvas (`EditorCanvas.tsx`) for regular layout
  elements (rect/text/image via Konva `Transformer`).
- The main canvas already shows a faint red "no-go zone" tint over the left/
  right margins and footer band — this is pre-existing, unrelated advisory
  UI (warns admins not to place data-driven content where chrome usually
  sits). Confirmed with the user to leave as-is.

## Architecture decision

**Reuse the canvas's existing element interaction system rather than
building a second one.** Concretely:

- The main canvas (`EditorCanvas.tsx`) gets a **second, independent
  selection state + `Transformer`** dedicated to brand elements, separate
  from the existing selection/Transformer for regular `MasterLayoutDocument`
  elements. Selecting a brand element never conflicts with selecting a
  regular element, and vice versa.
- Dragging/resizing a brand element reuses the existing `ElementShape`
  rendering component (already handles rect/text/image geometry, Transformer
  wiring, and inches↔pixels conversion) but its commit handlers write to
  **ChapterTheme fields via `chapterTheme.update(...)`**, not to
  `docState` (the `MasterLayoutDocument`). This is the same split that
  already exists conceptually — `docState` is per-layout, `chapterTheme` is
  per-chapter — just now both are editable on the same canvas.
- Persistence model matches what exists today: `chapterTheme.update(...)`
  is optimistic/local only, and nothing is written to the database until the
  admin clicks **Save Theme** (unchanged from current behavior — no
  surprise autosave).
- Free-form drag/resize, no grid-snapping — matches how every other canvas
  element already behaves. (Explicit assumption, confirmed with the user.)
- The old `SlidePreview` interactive drag logic inside `ThemeTab.tsx` is
  deleted. The side-panel thumbnail becomes a plain, non-interactive
  preview image — the big canvas is the single place where dragging
  happens, so there is exactly one drag/resize implementation for brand
  elements, not two.
- Header/footer **text content** (what you type) stays a textarea in the
  side panel, same as today. What's new is that **position** becomes
  draggable on canvas, and **font styling controls** (family/size/color/
  bold/italic) are added next to the textarea (currently there are no
  styling controls at all for header/footer text).

## Per-functionality plan

### 1. Center canvas
No change. Stays a plain white 13.333×7.5in surface; nothing appears until
an element (regular or brand) is enabled/added.

### 2. Logo
- Already renders on canvas (shipped in `cb34e44`) but is currently
  read-only (`interactive={false}`, no-op handlers).
- Change: give logo elements a real selection/drag/resize path routed to
  `chapterTheme.update()` instead of no-ops. Aspect ratio preserved on
  resize (same math `mergeChapterThemeIntoDocument` already uses server-side
  for the export, applied live client-side instead).
- Multiple logos (the `logos[]` array) are each independently
  selectable/draggable — matching the existing multi-logo data model.

### 3. Header image & 4. Footer image
- Same interactivity upgrade as logo.
- Height-only resize (drag the bottom edge for header / top edge for
  footer) — matches the existing side-panel behavior. No free X/Y drag;
  these are full-width bands anchored to the top/bottom edge by definition.

### 5. Background
- Stays panel-only (enable toggle, fit mode, opacity). Not a positioned
  rectangle, so canvas drag/resize doesn't apply in the same way as other
  elements. No canvas interactivity planned for this one.

### 6. Header text & 7. Footer text
- Currently completely unwired: DB fields (`headerText`, `headerTextColor`,
  `headerTextSize`, `headerTextBold`, `headerTextItalic`, and the footer
  equivalents) exist, a plain textarea exists in the panel, but nothing
  renders them anywhere (confirmed via `chapter-theme-elements.ts` — no
  header/footer text handling at all).
- Fix: `mergeChapterThemeIntoDocument` gains header-text/footer-text
  handling (new synthetic `text` elements, same pattern as the existing
  image elements). Rendered on canvas as draggable text (position only).
  Add font-size/color/bold/italic controls to the panel next to the
  existing textarea (currently missing).
- Same synthetic elements also flow through to the real PPTX export
  (`generate-bundle`/`preview-slide` already call the same merge function),
  so header/footer text will start actually appearing in exported decks —
  previously it silently did nothing there either.

### 8. Remove chapterName, accentLine, gradientOverlay
- **Hide from the UI, do not drop the database columns.** Removed from
  `ThemeTab.tsx`'s panel controls and from `SlidePreview` (which is being
  rewritten anyway per the architecture section). Columns stay in the
  schema, unused — reversible with a UI-only change if wanted back later.
  (A hard delete/migration was considered and rejected: irreversible for
  no real benefit over hiding.)

### 9. Timer
- Position (`timerXIn/YIn`) and size (`timerSizeIn`) become draggable/
  resizable on canvas, reusing the same interaction system.
- Color (`timerBgColor`/`timerTextColor`), shape (`timerShape`), and
  duration (`timerSeconds`) already have DB fields and panel controls —
  this plan only adds the canvas wiring, no new fields needed for these.
- **New field required:** no font-family field exists today (only size).
  Add `timerFontFamily: String?` to `ChapterTheme` (new migration,
  hand-written SQL + matching `_prisma_migrations` row, following the same
  pattern used for the `logo2`/`logos` migration fixed earlier this
  session) plus a font-picker control in the panel.

## Out of scope / unchanged

- The pre-existing "no-go zone" red advisory tint on the canvas — confirmed
  with the user to leave as-is, unrelated to this work.
- The PPTX export pipeline's rendering logic in `ppt-service/master_layout.py`
  (`render_chrome`) — no changes needed there; it already renders whatever
  elements `mergeChapterThemeIntoDocument` hands it, so wiring header/footer
  text into that function is sufficient for the export to pick it up too.

## Next step

Hand this design to the `writing-plans` skill to produce a step-by-step,
TDD-ordered implementation plan (migration → merge-function changes →
canvas interactivity → panel UI changes → cleanup of `SlidePreview`).
