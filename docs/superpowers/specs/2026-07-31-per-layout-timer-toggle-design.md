# Per-Layout Timer Toggle — Design

Date: 2026-07-31
Status: Approved, ready for planning

## Problem

The Countdown Timer overlay (shown on slides during BNI meetings — a positioned
box with a duration, background, text color, shape, font, and count up/down
direction) is currently a single chapter-wide on/off switch
(`ChapterTheme.timerEnabled`). Turning it on applies it to every slide in the
chapter; there is no way to have it on for one layout template and off for
another.

The user wants per-layout control: e.g. the "video" layout in `/layouts` has
the timer on, the "Presentation" layout does not — set independently, per
template, in the Layouts editor.

## Non-goals

- Slide Manager (the 126 real meeting slide catalog) does **not** get a new
  Timer UI in this work. The user explicitly wants this controlled from
  `/layouts` (the template editor) only, even though Slide Manager's
  `SlideDefinition.config.showTimer` is an existing, already-wired
  per-real-slide mechanism. Not used here per explicit user decision.
- The Theme tab's existing "Countdown Timer" section
  (`src/app/layouts/components/ThemeTab.tsx`) is explicitly **not** touched,
  removed, or refactored. It keeps behaving exactly as it does today
  (chapter-wide toggle, chapter-wide Duration field), including the existing
  "Place Timer on Active Slide" button, even though that button does not
  currently do anything useful (it inserts a generic image element with a
  non-existent `assetId: "timer"` that no rendering path recognizes). Fixing
  or removing that button is out of scope.
- No changes to the Python PPT service (`ppt-service/`). It has its own,
  unrelated "timer" concept (per-member countdown video badge driven by
  `SlideDefinition`/`meeting_config.py` template config) that this work does
  not touch.
- No Prisma migration. `ChapterTheme.timerEnabled` stays in the schema and
  keeps working exactly as it does today, since the Theme tab still reads and
  writes it.

## Architecture

Add a new optional field, `timerEnabled` (boolean, defaults to `false`),
directly to the `MasterLayoutDocument` JSON schema — the same JSON blob
already used to store each layout's `background`, `elements`, `slots`, etc.
This requires no database migration: `MasterLayout.document` is already a
`Json` column, validated by the existing Zod schema in
`src/lib/ppt/master-layout.ts`.

Storing it in the document means:
- It's automatically tracked by the existing undo/redo history and the
  existing "unsaved changes" dirty-tracking (`useLayoutDocument.ts`'s
  `isDirty`), so the toolbar Save button enables/disables correctly with no
  new plumbing.
- It saves through the existing `library.saveDocument(activeFull.id,
  docState.doc)` call — no new API endpoint.
- Old layouts saved before this change simply don't have the field in their
  stored JSON; Zod's `.default(false)` on parse means they read back as
  `timerEnabled: false` with no backfill needed.

**Two independent toggles, OR'd together at render time:**
- `ChapterTheme.timerEnabled` (Theme tab, existing, untouched) — "on for the
  whole chapter."
- `MasterLayoutDocument.timerEnabled` (Edit tab, new) — "on for this specific
  layout."
- Wherever the app currently decides "should this slide show the timer," it
  now checks `chapterTheme.timerEnabled === true || resolvedDocument.timerEnabled
  === true` (plus the existing legacy `docHasTimer` element-scan and the
  existing `SlideDefinition.config.showTimer` check — both stay as-is, this is
  purely an additional OR condition).

This means: if the user never touches the Theme tab toggle, the per-layout
Edit tab toggle gives exactly the requested behavior. If the Theme tab toggle
is ever turned on, it acts as a chapter-wide override on top.

## Components touched

1. **`src/lib/ppt/master-layout.ts`** — add `timerEnabled: z.boolean().default(false).optional()`
   to the document object schema, alongside the existing `background` field.
   Export the updated `MasterLayoutDocument` type (inferred, no manual type
   edit needed).

2. **`src/app/layouts/hooks/useLayoutDocument.ts`** — add a new mutator,
   `setTimerEnabled(enabled: boolean)`, following the exact pattern of the
   existing `updateBackground`: goes through `transact`, pushes to undo
   history, and participates in `isDirty`/`markSaved` automatically. Add it to
   the `LayoutDocumentState` type.

3. **`src/app/layouts/components/EditorRightRail.tsx`** (`TimerSection`) — the
   "Enabled" checkbox in the Edit tab's Timer panel switches from calling
   `onUpdate({ timerEnabled: v })` (chapter theme) to a new prop,
   `onToggleLayoutTimer(v: boolean)`, wired to `docState.setTimerEnabled` at
   the call site in `LayoutsEditor.tsx`. The checkbox's `checked` value reads
   from `docState.doc.timerEnabled ?? false` — **the per-layout flag alone**,
   not OR'd with the chapter-wide flag. This is deliberate: the admin is
   editing this specific layout's own setting here, so the checkbox must
   reflect only that layout's stored value. If the chapter-wide (Theme tab)
   toggle is on but this layout's own flag is off, this checkbox still shows
   unchecked — the OR combination only happens at render time (see
   `BrandOverlay.tsx` and `chapter-theme-elements.ts` below), never in what
   this checkbox displays. All the other fields in this section (Duration,
   Size, Background, Number color, Corners, Shape, Font, Direction) are
   unchanged — they stay wired to `chapterTheme` via `onUpdate`/`onSave`,
   exactly as fixed in MR !298, and continue to render only when
   `docState.doc.timerEnabled` (the per-layout flag) is true.

4. **`src/app/layouts/components/BrandOverlay.tsx`** — wherever it currently
   reads `theme?.timerEnabled` to decide whether to render the timer overlay
   in the canvas preview, change to `(theme?.timerEnabled ?? false) ||
   (docElements ties in via the existing docHasTimer-style check) —
   concretely: accept the current document's `timerEnabled` value as a new
   prop (threaded from `EditorCanvas.tsx`, which already receives `docState`)
   and OR it with the chapter theme flag.

5. **`src/lib/ppt/chapter-theme-elements.ts`** — `mergeChapterThemeIntoDocument`'s
   internal `shouldRenderTimer` computation
   (`theme.timerEnabled === true || docHasTimer || Boolean(options?.showTimer)`)
   gains the resolved document's own `timerEnabled` as an additional OR
   branch: `doc?.timerEnabled === true`.

6. **`src/app/api/ppt/generate-bundle/route.ts`** and
   **`src/app/api/ppt/preview-slide/[slideKey]/route.ts`** — both already
   compute `docHasTimer` by scanning `resolvedLayouts[slideKey]?.elements` /
   `resolvedDocumentBeforeTheme?.elements` for a literal timer element, then
   OR it with `slideConfig.showTimer` before calling
   `mergeChapterThemeIntoDocument`. Since step 5 already makes
   `mergeChapterThemeIntoDocument` check `doc.timerEnabled` internally, no
   separate change is needed in these two route files — passing the resolved
   document through (which they already do) is sufficient. Confirmed by
   reading both files during design; noted here for the implementer's
   awareness so the "why no route change" isn't a surprise omission.

## Data flow

**Editing:** Admin opens a layout in `/layouts` → Edit tab → toggles Timer
"Enabled" → `docState.setTimerEnabled(true)` → `docState.doc.timerEnabled =
true`, `isDirty` becomes true → Save button enables → click Save →
`library.saveDocument(activeFull.id, docState.doc)` persists the document
JSON (existing call, unchanged) → canvas preview immediately reflects it via
`BrandOverlay.tsx`.

**Real export:** `generate-bundle`/`preview-slide` resolve each real meeting
slide's effective layout document (whichever `MasterLayout` is assigned via
the Target/masterLayoutId mechanism) → pass that resolved document into
`mergeChapterThemeIntoDocument` (as they already do) → the function now also
checks that document's own `timerEnabled` → timer is baked into the exported
slide if true.

## Testing

- Extend `src/lib/ppt/__tests__/chapter-theme-elements.test.ts` with cases
  covering: (a) chapter theme off + document `timerEnabled: true` → timer
  renders; (b) chapter theme on + document `timerEnabled: false` → timer
  still renders (chapter-wide override); (c) both off → no timer; (d)
  document missing the field entirely (simulating a pre-existing layout) →
  defaults to false, behaves like (c) unless chapter theme is on.
- Manual/Playwright verification against the live app: toggle Timer on in one
  layout (e.g. "video"), confirm a different layout (e.g. "Presentation")
  does not show it; reload the page and confirm the toggle survived; confirm
  the Theme tab's own toggle still works exactly as before and is unaffected
  by this change.

