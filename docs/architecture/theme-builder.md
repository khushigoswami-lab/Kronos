# PPT Theme Builder (Planned)

> Not built yet. Design direction + guardrails to guide current template work so future builder can key off data-level overrides.

## Goal

A per-slide theme builder UI that lets users customize per-slide layouts (font sizes, colors, photo sizes, text reserves, etc.) for each slide TYPE (`multi_person`, `single_person`, `weekly_presentation`, etc.).

**Why:** Kronos is one chapter. Eventually other chapters on the platform will want their own visual identity per slide type without forking templates.

## How current work should anticipate this

When adding new visual params (font size, photo dimensions, colors, reserves) to a Python template, **prefer data-level overrides** in meeting data (passed from Node via `SlideDefinition.config` merge) over hardcoded template forks or title-sniffing.

Examples of data-level overrides already in use:
- `name_pt`, `role_pt` — explicit font sizes
- `t_reserve` — text-block reserve height
- `ph_override` — photo height

Template reads them with sensible defaults so existing slides are unaffected. Every data-driven param added now becomes a knob the theme builder can expose later without refactoring the template.

**Avoid** coupling visual params to a specific slide id or title — the theme builder will key on `template_key + chapter`.

## Safe-zone / no-go-zone guardrails (2026-04-21)

Recurring class of bugs: templates hard-code layout constants and some put content outside the layout-11 safe zone. Example from 2026-04-21: `build_image_slide` `full_slide=true` used `max_h=7.0" + top=0.25"`, pushing images into the bottom footer chrome that starts at 6.41".

**Current state:** `ppt-service/theme.py` exports `SAFE_TOP`, `SAFE_BOTTOM`, `SAFE_LEFT`, `SAFE_RIGHT`, `SAFE_W`, `SAFE_H`. Any template drawing content should clamp against these — not hardcoded numbers.

## Future direction

- **Per-theme safe-zones**: Each chapter theme pptx has its own chrome bands (Kronos layout 11 is different from other chapters' layouts). The builder should read them from the theme itself, or let the chapter admin declare them.
- **No-go zones** = regions where no content should be placed (header chrome, footer chrome, logo zones). Templates respect these.
- **Pathways / allowed areas** = regions templates are free to use (body zone).
- **Render-time validator** that iterates `prs.slides`, computes each shape bounding box, and asserts zero overlap with no-go zones. Fails loudly in CI/tests; warns in prod. Catches overflow bugs structurally instead of relying on visual spot-checks.
- Template layout code should declare intent ("image fills body", "title fills header") rather than pixel coordinates, and the theme builder resolves those to real coordinates per theme.

**Key insight:** guardrails need to be *structural* (theme-declared constants consumed by templates and validated at render time), not conventional (comments saying "stay inside 6.41"). Convention keeps failing because every new template author reinvents the constants.

## Named themes and chrome modes (2026-10)

Phase 1 of the LT20 theme. The decisions are recorded in [docs/plans/2026-10-05-lt20-theme-phase1-design.md](../plans/2026-10-05-lt20-theme-phase1-design.md); this section describes what the server code does. LT19 stays active (and `LEGACY`) until the LT20 preview is approved.

### Presets: named, switchable themes

- `ChapterThemePreset` stores named snapshots of a theme (`brand` = the `PUT /theme` body shape, including `settings`). At most one preset per chapter is active (partial unique index). The existing `ChapterTheme` row stays the **materialised active theme**, so every reader that predates presets keeps working unchanged.
- API (`src/app/api/chapters/[chapterId]/theme-presets/`): `GET` list (active first, then name), `POST` create (copies `fromPresetId`, else the current row, else defaults; never activates), `GET|PATCH|DELETE /:presetId` (PATCH is optimistic via `expectedUpdatedAt`; the active preset cannot be deleted), `POST /:presetId/activate`. Reads need `ppt.read`, everything else `ppt.edit`; a preset of another chapter is a 404.
- **One write path** (`src/lib/ppt/theme-presets.ts`): activation, `PATCH` of the active preset and `PUT /theme` all validate asset ownership (including `settings.pageNumber.iconAssetId` and `settings.replaceBackgroundAssetIds`), check that `settings.layoutOverrides` targets are live masters of the chapter (400 otherwise) and promote the primary logo to `PUBLIC_CHAPTER_BRANDING`. Activation and `PATCH` materialise the brand as a **full replace** (a field the brand does not mention is reset to null / its column default, `settings` to the LEGACY defaults); `PUT /theme` keeps its partial-merge semantics and then **writes through** to the active preset in the same transaction.
- Previewing without switching: generation accepts `themePresetId` (`auto-generate` body, `preview-slide` `?themePresetId=` and the draft `POST` body field). The preset is rendered in memory from its brand; nothing is written. An unknown id or another chapter's preset is a 404. `generate-bundle` always uses the active theme.

### Settings and chrome modes

`ChapterTheme.settings` (and `brand.settings`) is `ChapterThemeSettings` (`src/lib/ppt/chapter-theme-settings.ts`): `chromeMode`, `fontFamily`, `pageNumber`, `replaceBackgroundAssetIds`, `layoutOverrides`. Reads are tolerant (`parseThemeSettings`: invalid input falls back to defaults with a warning); writes are strict. When `PUT /theme` or a preset `PATCH` sends `settings` it replaces the stored settings wholesale; `null` or omitted leaves them alone.

- `LEGACY` (default): rendering is exactly what it was before this work. Every behaviour below is gated on `baseLayoutSettings(...) !== null`, and the tests pin LEGACY output with deep-equal fixtures.
- `BASE_LAYOUT`: header, footer, logos and background are painted into the base slide layout of the deck by the renderer, so every slide inherits them.

### BASE_LAYOUT resolution rules (server side)

- `mergeChapterThemeIntoDocument` emits no header / footer / logo / background / header-text / footer-text elements; the timer is handled as before. A slide that defers to the theme background stays `{ type: "theme" }` (`resolveSlideBackground(..., { baseLayout: true })`); explicit colour and own-image backgrounds are kept.
- **Old LT19 rasters**: a layout background image whose asset id is in `replaceBackgroundAssetIds` becomes `{ type: "theme" }`; image elements with those ids, plus the seed chrome `_seed/kronos-bg`, `_seed/kronos-header`, `_seed/kronos-footer`, are dropped (`applyBaseLayoutDocumentRules`).
- **Layout overrides**: a slide whose definition uses master `from` renders from the **current** document of master `to = layoutOverrides[from]`, snapshotted by `buildAppliedLayoutSnapshot` (the same rule Apply uses for `appliedLayoutSnapshot`, so managed masters are validated identically). One hop only (a chain A to B to C renders A from B). A missing, archived, other-chapter or invalid target is ignored with a warning. Linked-layout keys come out as for any explicit layout.
- Managed-layout band reservation is unchanged (it reserves header/footer bands only when the theme draws them). The reference-chapter merge skip stays for LEGACY and does not apply to BASE_LAYOUT.

### Generation payload

Every generation entry point (`auto-generate`, `generate-bundle`, `preview-slide` GET and draft POST) sends a top-level `chapter_theme` (`ChapterThemePayload`, `src/lib/ppt/chapter-theme-payload-types.ts`), even when no slide resolved a layout. It is built from the effective theme (`resolveEffectiveChapterTheme` then `buildChapterThemePayload`):

- `LEGACY`: exactly `{ id, name, chromeMode: "LEGACY" }`; nothing else in the request changes, including `asset_lookup`.
- `BASE_LAYOUT`: also `background`, `header`, `footer`, `logos`, `palette` (`colorPrimary` to primary, `colorText` to text, `colorSecondary` to muted, `colorAccent` to accent, `colorBackground` to background), `fontFamily`, `pageNumber` (only when enabled) and `timer`. Defaults: header height 0.6, footer height 0.4, opacity 1, background fit `stretch` unless the row says `cover`. Every asset the payload references is added to `asset_lookup` (`attachChapterThemeToPayload`; seed ids resolve as before).
- The job fingerprint hashes the whole payload, so changing the theme (or previewing another preset) is a different job.
