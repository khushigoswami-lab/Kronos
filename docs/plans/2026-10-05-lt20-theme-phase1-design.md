# LT20 Theme — Phase 1 design (approved by Sasha 2026-10-05)

Goal: Wednesday 2026-10-07's Kronos deck can be produced in the new **LT20** theme from staging (`next`), with themes stored as named, switchable presets. LT19 stays active until Sasha approves an LT20 preview.

## Decisions (do not re-open)

1. **Named themes = presets.** New table `ChapterThemePreset` (named snapshots, one `isActive` per chapter). The existing `ChapterTheme` row stays the *materialised active theme*, so every existing reader keeps working unchanged. Activating a preset copies its `brand` into `ChapterTheme` in one transaction. Saving the active theme (existing `PUT /theme`) writes through to the active preset. Generation can take a `themePresetId` to render with a non-active preset **in memory** (preview before switching; no DB write).
2. **Chrome modes.** New theme setting `chromeMode`: `LEGACY` (default) = today's behaviour **byte for byte**; `BASE_LAYOUT` = header/footer/background/logos painted into the base slide layout of the deck so *every* slide (hard-coded builders, bound and layout-driven slides) inherits them. **Every new rendering behaviour below is BASE_LAYOUT-only.** LT19 stays LEGACY in Phase 1.
3. **Colours and font (BASE_LAYOUT only).** Palette comes from existing `ChapterTheme` columns: `colorPrimary`→primary, `colorText`→text, `colorSecondary`→muted, `colorAccent`→accent, `colorBackground`→background. New setting `fontFamily`. The Python renderer recolours the finished deck by role: the LT19 base colours (listed once, in one Python constant) map to the theme roles; fonts are replaced by `fontFamily`. This is the bridge until Phase 2 adds colour tokens to layouts.
4. **Page numbers (BASE_LAYOUT only)** — new setting `pageNumber` (box, font size, colour, bold, alignment, zero-padding, optional icon picture).
5. **Timer style (BASE_LAYOUT only)** — existing columns `timerBgColor`, `timerTextColor`, `timerShape`, `timerFontFamily` now style the countdown movie (colours, shape incl. new `snip-top-left`, aspect of the layout's timer slot, bold font). Countdown durations and audio behaviour unchanged.
6. **Theme-specific layouts (BASE_LAYOUT only)** — new setting `layoutOverrides: {fromMasterLayoutId: toMasterLayoutId}`: slides whose definition uses master *from* are rendered from master *to* (current document). LT20 gets its own Weekly / R&T / member-card masters this way, and switching the theme swaps them (like a PowerPoint design).
7. **Old LT19 raster backgrounds (BASE_LAYOUT only)** — new setting `replaceBackgroundAssetIds: string[]`: a layout background image in this list is treated as the theme background, and image elements with these ids (plus the seed LT19 chrome `_seed/kronos-bg`, `_seed/kronos-header`, `_seed/kronos-footer`) are dropped. Masters whose rasters also carry accents (dash, frames, "I have" text) get LT20 copies via `layoutOverrides` in the data phase.
8. No safe-zone change, no header/footer bounding boxes, no colour tokens in layouts, no title accent marks in Phase 1 (YAGNI; LT20 needs none of them).

## Data model

```prisma
model ChapterThemePreset {
  id        String   @id @default(uuid())
  chapterId String
  chapter   Chapter  @relation(fields: [chapterId], references: [id], onDelete: Cascade)
  name      String
  isActive  Boolean  @default(false)
  brand     Json     // ChapterThemeBrand: exactly the PUT /theme body shape incl. settings
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  createdBy String?
  updatedBy String?
  @@unique([chapterId, name])
  @@index([chapterId])
}
// ChapterTheme: + settings Json?
```
Migration (additive): create table + FK (cascade) + unique + index, partial unique index `("chapterId") WHERE "isActive"` (same precedent as the round-2 `PptSequence` default index), `ALTER TABLE "ChapterTheme" ADD COLUMN "settings" JSONB`. No backfill (presets are created on demand).

## Shared TypeScript contract (created first, in the base branch)

```ts
// src/lib/ppt/chapter-theme-settings.ts
export const CHROME_MODES = ['LEGACY', 'BASE_LAYOUT'] as const
export type ChromeMode = (typeof CHROME_MODES)[number]
export interface PageNumberSettings {
  enabled: boolean
  xIn: number; yIn: number; widthIn: number; heightIn: number   // inside 13.333 x 7.5
  fontSizePt: number            // 6..96
  color: string                 // #RRGGBB
  bold: boolean
  align: 'left' | 'center' | 'right'
  minDigits: 1 | 2 | 3
  iconAssetId: string | null
  iconXIn: number | null; iconYIn: number | null; iconWidthIn: number | null; iconHeightIn: number | null
}
export interface ChapterThemeSettings {
  chromeMode: ChromeMode                      // default 'LEGACY'
  fontFamily: string | null                   // default null
  pageNumber: PageNumberSettings | null       // default null
  replaceBackgroundAssetIds: string[]         // default [] (max 50)
  layoutOverrides: Record<string, string>     // uuid -> uuid, default {} (max 50)
}
export const DEFAULT_THEME_SETTINGS: ChapterThemeSettings
export const chapterThemeSettingsSchema      // zod, strict keys; partial input allowed; fills defaults
export function parseThemeSettings(raw: unknown): ChapterThemeSettings  // tolerant read: invalid -> defaults + console.warn

// src/lib/ppt/chapter-theme-schema.ts  (EXTRACTED unchanged from src/app/api/chapters/[chapterId]/theme/route.ts, plus `settings`)
export const chapterThemeBodySchema          // the PUT /theme body zod schema + settings: chapterThemeSettingsSchema.optional()
export type ChapterThemeBrand = z.infer<typeof chapterThemeBodySchema>
// timerShape accepts 'rect' | 'rounded' | 'circle' | 'snip-top-left' in addition to whatever it accepts today (keep old values valid).

// src/lib/ppt/theme-presets-types.ts  (API DTOs)
export interface ThemePresetSummary { id: string; name: string; isActive: boolean; updatedAt: string }
export interface ThemePresetDetail extends ThemePresetSummary { brand: ChapterThemeBrand }
export interface CreateThemePresetBody { name: string; fromPresetId?: string }      // no fromPresetId => copy the active ChapterTheme row (or defaults)
export interface UpdateThemePresetBody { name?: string; brand?: ChapterThemeBrand; expectedUpdatedAt: string }

// src/lib/ppt/chapter-theme-payload-types.ts
export interface ChapterThemePayload {
  id: string                    // preset id, 'chapter-theme' (row, no preset) or 'none'
  name: string
  chromeMode: ChromeMode
  // keys below are present only when chromeMode === 'BASE_LAYOUT'
  background?: { assetId: string; fit: 'stretch' | 'cover' } | null
  header?: { assetId: string; heightIn: number; opacity: number } | null   // full width, top edge
  footer?: { assetId: string; heightIn: number; opacity: number } | null   // full width, bottom edge
  logos?: Array<{ assetId: string; xIn: number; yIn: number; widthIn: number; opacity: number }>
  palette?: { primary: string | null; text: string | null; muted: string | null; accent: string | null; background: string | null }
  fontFamily?: string | null
  pageNumber?: { xIn: number; yIn: number; widthIn: number; heightIn: number; fontSizePt: number; color: string; bold: boolean;
                 align: 'left' | 'center' | 'right'; minDigits: number;
                 icon: { assetId: string; xIn: number; yIn: number; widthIn: number; heightIn: number } | null } | null
  timer?: { bgColor: string | null; textColor: string | null; shape: 'rect' | 'rounded' | 'circle' | 'snip-top-left' | null; fontFamily: string | null } | null
}
```

## Generation payload (TS -> ppt-service)

Top-level key `chapter_theme` (camelCase inside, like layout documents), **always present** (also when no slide has a layout). For LEGACY it is exactly `{id, name, chromeMode: 'LEGACY'}` and nothing else changes in the payload (resolved_layouts, asset_lookup, linked_layout_keys identical to today). For BASE_LAYOUT every asset id it references (background, header, footer, logos, page-number icon) is resolvable through the existing `asset_lookup` (seed ids `_seed/...` handled exactly as today). Defaults when mapping the row: header height 0.6, footer height 0.4, opacity 1, background fit `stretch` unless the row says cover/fill-crop.

## Python pipeline (BASE_LAYOUT)

open base deck (kronos_theme.pptx as today) → `apply_theme_to_base` (rebuild chrome of the layout(s) the builders use) → build all slides as today → `apply_theme_palette` (recolour + font) → `add_page_numbers` → save. LEGACY skips all three new steps. Every entry point that builds slides (full deck/job worker, sync generate routes, preview routes, generate-bundle/custom export) uses the same helper. A missing/unreadable theme asset logs a warning and is skipped — never fails the deck, never falls back to LT19 artwork.

LT19 base colours -> role (the ONLY place LT19 colours are listed; Python constant `LT19_BASE_ROLES`):
primary ← C8102E, CF2030 · text ← 222222, 111827, 334155, 333333 · muted ← 666666, 9E9E9E. Everything else (white, light greys BFBFBF/DDDDDD/CCCCCC, semantic FF9800/4CAF50/F44336, black) is left alone. Inventory evidence: the 14:33 LT19 deck (249 slides) uses 222222×1025, C8102E×354, 111827×308, FFFFFF×292, CF2030×154, BFBFBF×151, 334155×109, FF9800×92, 4CAF50×36, 666666×33, DDDDDD×26, F44336×20, 333333×7, 9E9E9E×6; schemeClr accent1×633, lt1×211; fonts Calibri×1105, Arial×526.

## LT20 values (for the later data phase; source `C:/Users/Administrator/Downloads/BNI PPT_05_OCT.pptx`, 16 slides, extracted pieces in `<SP>/lt20/`)

- One shared background `lt20/bg/084d5a1e96.jpeg` (1600×900, header + footer baked in); stretch, full slide. No header/footer/logo pieces.
- Palette: primary #3B48AE, text #25282B, muted #5D6268, accent #E7621B, background #FFFFFF. Font Arial.
- Page number: box (12.062, 6.896, 0.573×0.292) in, Arial 20pt, #FFFFFF, right aligned, 2 digits; icon `lt20/media/216c9d56b9.png` (orange arrow) at (12.688, 6.660, 0.253×0.333).
- Timer: snipped top-left corner box (0.919, 6.357, 1.323×0.963), bg #3B48AE, white bold Arial (45pt in the sample).
- Weekly (sample slide 10): title "Weekly Presentation" Arial 35 bold #3B48AE at (1.099,1.373 6.0×0.677) left; photo rect (1.099,2.198 3.25×3.979); name Arial 50 #595959 (5.104,3.173 6.771×0.729); category Arial 30 #5D6268 + company Arial 50 #3B48AE (5.104,4.05 6.771×1.525); next presenter Arial 20 #5D6268 (5.104,5.635 6.771×0.458) "Next Presenter – <name>"; orange arrow pair at photo top-right (4.219,2.088 0.476×1.002).
- R&T (sample slide 12): title "Referrals & Testimonials" Arial 40 bold #3B48AE; photo as Weekly; name Arial 50 at y 2.46; category 30 + company 50 at y 3.337; stats value Arial 45 bold #3B48AE + label Arial 20 #5D6268 at x 5.104 / 6.927 / 8.750, y 4.727 (labels y 5.31), each 1.562 wide; next presenter y 5.942; timer as above showing 15.
- Member cards (sample slide 4, 6 people 3+3): photo rect 1.508×1.608, name Arial 16 bold #3B48AE centred, company Arial 12 #5D6268 centred.
- Single member (sample slides 3, 6): photo rect left, name Arial 45 #595959, role/category Arial 25, company Arial 30 #3B48AE.
