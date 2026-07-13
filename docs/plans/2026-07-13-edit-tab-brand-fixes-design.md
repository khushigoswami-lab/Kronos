# Edit Tab Redesign + Brand Panel Bug Fixes — Design

**Goal:** Make text content directly editable in the `/layouts` Edit panel, declutter the unused "Field name" data-binding control, and fix a cluster of silent-failure bugs found across the Brand panel and Edit tab during a full functionality audit.

**Architecture:** No new subsystems — this is a set of targeted fixes across the existing `EditorRightRail.tsx` (Edit tab), `chapter-theme-elements.ts` (canvas+export merge), `ppt-service/master_layout.py` (Python renderer), and `EditorCanvas.tsx` (Konva slot renderers). Each item is independently testable and independently shippable.

## Global Constraints

- No PPTX export changes for slot-level font/alignment (item found during audit: slot `align`/`italic` may not reach the real export via `templates_person.py` at all) — explicitly out of scope for this plan, logged as a separate follow-up investigation.
- Undo/redo per-keystroke noise (found during audit) — not addressed by this plan; noted as a known minor papercut.
- Position/size numeric inputs in the Edit panel — not requested, not added; canvas drag remains the only way to move/resize.

---

## 1. Edit tab — "Preview text" box for slots

**Correction from initial brainstorming:** `ElementInspector` already has a working "Text" row for plain text elements (`EditorRightRail.tsx:424-431`) — no fix needed there. The actual gap is in `SlotInspector`: a slot (Title/Subtitle/Names/Body) is a **template placeholder**, not literal content — Python is meant to fill it with real per-meeting data at generation time (a pipeline that isn't wired up yet — see Item 3's out-of-scope note). The canvas currently shows a hardcoded mock string per slot kind (`MOCK_TEXT_BY_KIND` in `EditorCanvas.tsx:1109-1115`: `"Slide Title"`, `"Subtitle copy goes here"`, a body-text explainer) purely so admins can preview font/size/color choices.

**User decision:** editing one real slide's actual final words is a separate, bigger feature (per-meeting content authoring — not designed yet, logged as a follow-up, not part of this plan). What ships here is smaller: let an admin override the mock preview string with their own sample text, clearly labeled as preview-only.

**Fix:**
- Add an optional `text: z.string().max(500).optional()` field to `titleSlotSchema`, `subtitleSlotSchema`, and `bodySlotSchema` in `src/lib/ppt/master-layout.ts` (backwards-compatible addition to a JSONB-stored document — no migration needed, existing documents without the field keep using the mock string).
- `SlotInspector` (`EditorRightRail.tsx`): add a "Preview text" `<textarea>` for `title`/`subtitle`/`body` slot kinds, above the existing Field name control (i.e. at the position the original design called for), with helper text: "Sample text to preview your styling — the real title is filled in automatically when slides are generated." Wired via the same `onUpdate` → `transact` → `history.push` chain as every other slot field.
- `SlotMockText` (`EditorCanvas.tsx:1117-1155`): use `slot.text ?? MOCK_TEXT_BY_KIND[slot.kind]` instead of always `MOCK_TEXT_BY_KIND[slot.kind]`.
- `names` slots are explicitly excluded — `PerPhotoNameMock` already cycles through realistic sample cards (`MOCK_CARDS`) per photo, and a single preview-text string doesn't fit a per-photo, multi-instance mock.

## 2. Edit tab — Field name relocated to "Advanced"

**Problem:** The Field name dropdown sits at the top of the Slot panel, above Font controls, implying it's how you set text — it's the source of the user's confusion.

**Fix:** Move the existing dropdown + "Custom…" slugified input (`EditorRightRail.tsx` `SlotInspector`, current lines ~573-628) below the new Preview text box, inside a closed-by-default `<details>` or accordion section labeled "Advanced (data binding)". No behavior change — same `onUpdate({ name: v })` call, just visually deprioritized.

## 3. Edit tab — fix dead slot controls (canvas-level only)

**Problem (found during audit):**
- The Italic checkbox in `SlotInspector`'s `FontEditor` writes `font.italic`, but neither `SlotMockText` nor `PerPhotoNameMock` (`EditorCanvas.tsx`) ever reads it — checking it does nothing visible for slots (it does work for plain text elements).
- The Horizontal alignment dropdown writes `slot.align`, but `SlotMockText`/`PerPhotoNameMock`/`NamesSlotHint` hardcode their own alignment (center, or left for `body`) regardless of the stored value.
- There is no Vertical alignment control for slots at all, though one exists for plain elements — an inconsistency users hit when switching between element types.

**Fix:**
- `SlotMockText`, `PerPhotoNameMock`: read `slot.font?.italic` into each Konva `<Text>`'s `fontStyle` (combining with the existing bold logic, e.g. `"italic bold"` / `"italic"` / `"bold"` / `"normal"`).
- Same components: read `slot.align` into each `<Text>`'s `align` prop instead of the hardcoded value.
- Add a Vertical alignment `<select>` to `SlotInspector` for title/subtitle/names slot kinds (mirroring `ElementInspector`'s existing control), wired to a `verticalAlign` field on the slot, consumed the same way `ElementShape` already consumes it for elements.
- `body`-kind slots keep no Alignment section at all (matches `bodySlotSchema`, which has no `align` field — this asymmetry is intentional per the existing schema, not a bug).

**Explicitly out of scope:** whether these fields reach the real PPTX export via `templates_person.py`. The audit found `defaultFont` has zero references anywhere in `ppt-service/*.py`, and slot font/align are hardcoded per call site — this is a pre-existing, separate, and much larger gap in the export pipeline, to be investigated as its own project later.

## 4. Brand panel — loud failure instead of silent skip

**Problem:** In `ppt-service/master_layout.py`, `_render_image()` and `_render_background()` silently `return` when `asset_lookup.get(asset_id)` is missing or the path doesn't exist on disk (e.g. right after a fresh upload, before Save fully settles). This affects every image-type brand element identically — logo, header image, footer image, and background image — not just the logo, as originally reported.

**Fix (as actually implemented — simpler than originally planned):**
- `_render_image()` / `_render_background()`: on an unresolvable asset, instead of a silent bare `return`, both now call a new `_render_missing_asset_placeholder(slide, bbox)` helper that draws a dashed red-bordered rectangle with an "Image not found" label directly onto the slide, in place of the missing element — entirely within `ppt-service/master_layout.py`.
- No Flask route or client changes were needed for this: the placeholder is rendered straight into the exported/previewed PPTX itself, so it's visible in both the real export and the `/preview-slide` output without any warnings-array plumbing through the API response or a `SlidePreviewPanel.tsx` notice banner (the API/warnings-array approach originally sketched here was dropped in favor of this more direct fix during implementation).
- This does not fix the underlying race (upload-then-immediate-preview timing) — it makes the failure visible instead of invisible, which is the actual user-facing bug.

## 5. Brand panel — solid-color header/footer bands

**Problem:** `mergeChapterThemeIntoDocument` (`src/lib/ppt/chapter-theme-elements.ts:139,149`) gates the header/footer band element on `theme.headerEnabled && theme.headerAssetId` (footer: `theme.footerEnabled && theme.footerAssetId`) — requiring an uploaded image. The Colors tab's `colorPrimary`/`colorSecondary` fields exist, are editable, are saved, and are even correctly shown as a fallback band color in the small thumbnail preview (`ThemeTab.tsx:211,246`) — but neither the live canvas nor the real PPTX export ever uses them. A chapter that wants a plain-color header/footer band with no image gets nothing, anywhere, with no explanation.

**Fix:**
- `mergeChapterThemeIntoDocument`: change the gate to `theme.headerEnabled` alone (footer: `theme.footerEnabled` alone). When `headerAssetId` is set, push the existing `image`-type element as today. When it's not set, push a `rect`-type element instead, filled with `theme.colorPrimary ?? "#C41230"` (footer: `theme.colorSecondary ?? "#1A1A2E"` — matching the thumbnail's existing fallback colors) at the same bbox.
- `BrandOverlay.tsx` (`BrandBandShape`): confirm the solid-color rect case renders and is still drag/resizable for height, same as the image case (position/height affordance shouldn't depend on whether it's an image or a color fill).
- Python `render_chrome`: dispatch `rect`-type chrome elements to the existing solid-fill rectangle renderer (already used elsewhere for shape fills) instead of `_render_image`.

## 6. Brand panel — background Fit actually works

**Problem:** `bgFit` (`cover`/`contain`/`fill`) is saved, validated, and even correctly reflected in the settings thumbnail's CSS `objectFit` — but both the live canvas (`SlideBackground` in `EditorCanvas.tsx`) and Python's `_render_background` always stretch the image to the full slide bbox, ignoring the stored value (there's a code comment noting cover/contain was "deferred to A2").

**Fix:**
- `SlideBackground`: compute the image's actual displayed bbox from `bgFit` the same way the CSS `object-fit` property would (cover: scale to fill and crop; contain: scale to fit and letterbox; fill: current stretch behavior), using the known slide dimensions and the image's natural aspect ratio (already available via `assetDimensions`).
- `_render_background` (Python): same three-way branch, computing crop/letterbox offsets in inches before placing the picture, instead of unconditionally stretching to `SLIDE_W_INCHES × SLIDE_H_INCHES`.

## 7. "Default themes" — repair the existing Colors-tab preset picker

**Problem:** The user asked for a PowerPoint-style default-theme gallery. One already exists — `ThemeTab.tsx:1030-1067` has a working preset-swatch picker that sets `colorPrimary`/`colorSecondary`/`colorAccent` — it just has never done anything visible because those three fields were completely disconnected from rendering (see #5).

**Fix:** No new gallery. Once #5 wires `colorPrimary`/`colorSecondary` into real header/footer rendering, this preset picker becomes functional as a side effect. This item is just polish + verification:
- Confirm/relabel the section heading clearly as "Theme presets" if it isn't already labeled that way.
- Confirm the preset swatch preview accurately reflects what the real canvas will now show (header/footer solid bands, not just an abstract color chip).
- No schema changes — presets remain hardcoded constant objects in the TS file, not DB rows.

---

## Testing Approach

- **Items 1-3 (Edit tab):** unit/component tests for the new Preview text field wiring (schema round-trip + undo/redo participation), and for the italic/align fixes in `SlotMockText`/`PerPhotoNameMock` (assert the rendered Konva props reflect `slot.font.italic`/`slot.align`).
- **Items 4-6 (Brand panel/export):** Python-side unit tests for `_render_image`/`_render_background`/`render_chrome`'s new branches (asset-missing warning path, rect-fallback path, fit-mode crop math) using the existing ppt-service test patterns; TS-side tests for `mergeChapterThemeIntoDocument`'s new rect-vs-image branching (mirroring the existing test style in `chapter-theme-elements.test.ts`).
- **Item 7:** no new tests needed beyond re-running existing Colors-tab tests (if any) to confirm the preset picker's existing behavior is unaffected.
- Full regression pass (vitest, tsc, lint, plus Python test suite if one exists for `ppt-service`) at the end, matching the pattern used in the prior brand-panel-canvas-redesign plan's final task.

## Out of Scope (explicitly, per user decision during brainstorming)

- Whether slot font/alignment reaches the real PPTX export via `templates_person.py` — separate, larger, pre-existing gap; to be investigated as its own project.
- **Editing one real slide's actual final words** (per-meeting content authoring, not just a preview string) — a genuinely new, bigger feature requiring its own design: how the text is stored (per-meeting vs. per-member), how it interacts with the still-unbuilt Phase B data pipeline. Logged as a follow-up to brainstorm separately once this plan ships. Not the same gap as the line above, though related.
- Undo/redo per-keystroke history noise — known minor papercut, not addressed here.
- Position/size numeric inputs in the Edit panel — not requested.
