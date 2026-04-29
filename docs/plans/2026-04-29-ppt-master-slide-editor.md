# PPT Master Slide Editor — Plan

> **Status:** Approved 2026-04-29. Multi-month feature, multiple PRs.
> **Origin:** Iterated in Plan Mode session; full approved plan reproduced below.

## Context

The chapter app generates ~93 slides per meeting via a Python `python-pptx` service. Today's architecture has three problems for the next chapter onboarding (and for Kronos itself):

1. **Visual chrome is baked into a `.pptx` file** (`kronos_theme.pptx`, layout 11 — top "#growbeyond" bar, red footer curve, background image) that templates inherit. Replacing it requires editing a binary file in PowerPoint.
2. **Per-slide layout numbers are hardcoded in Python** (e.g. `_MULTI_PERSON_LAYOUT` in `templates_person.py:482-492` — photo W×H per count). Tuning means a code change.
3. **No reuse model** — every slide of a given template type has the same look. There's no way to design two different "multi-person" visual styles and pick which slide uses which.

The vision: a full WYSIWYG **Master Slide Editor** at `/layouts`. The chapter admin builds a **library of MasterLayouts** — named, reusable visual designs — and each slide picks which one it uses. Like PowerPoint's actual master slides. Backgrounds, headers, footers, logos, decorative graphics, photo-shape choices (pill / circle / rect / rounded-rect) all live in the layout document. A chapter-wide **Asset Library** stores uploaded images once and reuses them across layouts.

The existing `/ppt-builder` route is repurposed (Phase B redirect to `/layouts`); the per-meeting "Generate PPT" button moves to slide-manager. `SlideDefinition.config` (the per-slide override JSON) is **killed** — MasterLayouts are the single source of truth for visual styling. After cutover, `kronos_theme.pptx` layout 11 is removed from the codebase entirely. No dual code paths.

## Decisions (all confirmed)

- **MasterLayout = library model.** Many per chapter (anticipating 20–30+ named layouts), reusable. Slides pick which to use. Compatibility gated by slot kinds the layout exposes.
- **`SlideDefinition.config` killed.** Single source of truth.
- **Asset library is core, day one.** Chapter-wide upload library, drag-to-canvas, browse/search/tag.
- **Both light + dark editor themes.** Palettes locked (table below). Default: dark.
- **Canvas tech: `react-konva`.**
- **Phasing: build editor in isolation, then atomic integration PR.** Phase A (zero prod behavior change, multiple PRs at a NEW route `/layouts`) → Phase B (single integration PR).
- **All 24 templates get MasterLayouts**, including Tier C (`external_pptx`, `video`, `sponsor_video_sequence`) which get chrome-only layouts (no slots). After cutover, `kronos_theme.pptx` is removed entirely.
- **Slot kinds stay generic** — `photo_grid`, `names`, `title`, `subtitle`, `body`, `logo`. Multiple slots of the same kind allowed in one layout, distinguished by id. Each slot has an optional **admin-given label** (e.g. "Member of week photo") for editor display only — doesn't affect Python.
- **Image uploads: PNG + JPG only.** SVG deferred (security/sanitization scope).
- **Multi-chapter from day one.** Everything keyed on `chapterId`.

### Smaller defaults (override anytime)

| Concern | Default |
|---|---|
| Theme on first open | Dark |
| Sidebar label after Phase B rename | "Layouts" |
| Asset upload size cap | 10 MB per file |
| Undo stack depth | 50 |
| Concurrency | Optimistic lock via `updatedAt` — stale-warning on save |
| Mobile / tablet | Below 1024px viewport: "Desktop required" message |
| Font dropdown source | Reads `ppt-service/static/fonts/` at build time, served via API |
| Canvas mock data preview | 8 sample photos for `photo_grid`, lorem for `body`, "Sample title" for `title` slots |
| Asset dedup | SHA256 per chapter — same image uploaded twice is one row |
| Layout duplicate / archive | Right-click context menu in library list |

## Aesthetic

Distinctive enough that opening the editor feels like switching apps. Restrained chrome, vibrant accents that *only* mean "you are editing this" or "this is a slot".

**Color tokens (CSS variables, both themes):**

| Token | Dark | Light |
|---|---|---|
| `--canvas-backdrop` | `#0F172A` | `#F1F5F9` |
| `--slide-surface` (always) | `#FFFFFF` | `#FFFFFF` |
| `--panel` | `#1E293B` | `#FFFFFF` |
| `--raised` | `#334155` | `#F8FAFC` |
| `--border` | `#334155` | `#E2E8F0` |
| `--text-primary` | `#F8FAFC` | `#0F172A` |
| `--text-secondary` | `#94A3B8` | `#475569` |
| `--text-muted` | `#64748B` | `#94A3B8` |
| `--selection` | `#22C55E` | `#16A34A` |
| `--slot-accent` | `#F97316` | `#EA580C` |
| `--success` | `#22C55E` | `#16A34A` |
| `--danger` | `#EF4444` | `#DC2626` |

Theme toggle in the editor header. Defaults to dark.

**Type stack:** **Manrope** (display + body, variable, distinctive but professional). **JetBrains Mono** for coordinate readouts, layer IDs, JSON preview. Explicitly avoiding Inter.

**Motion:** 150–200ms transitions. Decisive, not bouncy.

**Iconography:** Lucide outline. 16px in panels, 20px in toolbars. No emoji anywhere in the app surface.

**Canvas chrome details:** dot grid `rgba(255,255,255,0.04)` (dark) / `rgba(15,23,42,0.06)` (light), 4px spacing. Rulers in inches, 0.1" minor / 0.5" major. Safe-zone overlay toggleable: `rgba(34, 197, 94, 0.08)` body zone tint, `rgba(239, 68, 68, 0.08)` chrome bands.

## Architecture

### Library model

```
Chapter
  ├── AssetLibrary
  │     ├── "kronos-logo.png" (uploaded once, used by 5 layouts)
  │     ├── "growbeyond-band.svg"
  │     ├── "background-radiating.jpeg"
  │     └── ... (add anytime, browseable)
  │
  ├── MasterLayoutLibrary
  │     ├── "Hero photo header" → slots: [photo_grid, names, title, logo]
  │     ├── "Stats green banner" → slots: [title, body]
  │     ├── "Welcome hero"      → slots: [body]
  │     ├── "Champion of week"  → slots: [photo_grid, names, title, body]
  │     └── ... (admin-named, reusable)
  │
  └── Slides (slide-manager)
        ├── slide A (templateKey: multi_person) → uses MasterLayout "Hero photo header"
        ├── slide B (templateKey: multi_person) → uses MasterLayout "Hero photo header" (or any other compatible)
        ├── slide C (templateKey: stats)        → uses MasterLayout "Stats green banner"
        └── ...
```

**Compatibility:** A slide with `templateKey: multi_person` requires the slots `[photo_grid, names]`. The slide-manager dropdown shows only MasterLayouts whose document declares those slot kinds. `TEMPLATE_SLOT_SCHEMA` defines required + optional slots per templateKey, **for all 24 templates**.

```ts
// src/lib/ppt/template-slots.ts
export const TEMPLATE_SLOT_SCHEMA = {
  // Photo/name templates
  multi_person:    { required: ["photo_grid", "names"], optional: ["title", "logo"] },
  single_person:   { required: ["photo_grid", "names"], optional: ["title", "logo"] },
  presenter_card:  { required: ["photo_grid", "names", "subtitle"], optional: ["logo"] },
  champion:        { required: ["photo_grid", "names", "title"], optional: ["body", "logo"] },
  sponsor:         { required: ["photo_grid", "names"], optional: ["title", "logo"] },
  visitor_welcome: { required: ["photo_grid", "names"], optional: ["title", "logo"] },

  // Stats / number templates
  stats:           { required: ["title", "body"], optional: ["logo"] },
  member_stats:    { required: ["photo_grid", "names", "body"], optional: ["title", "logo"] },
  person_stats:    { required: ["photo_grid", "names", "body"], optional: ["title", "logo"] },
  big_value:       { required: ["body"], optional: ["title", "logo"] },

  // Content / text templates
  welcome:         { required: ["body"], optional: ["title", "logo"] },
  text_content:    { required: ["body"], optional: ["title", "logo"] },
  title_only:      { required: ["title"], optional: ["logo"] },
  i_have:          { required: ["title", "body"], optional: ["logo"] },
  ethics:          { required: ["body"], optional: ["title", "logo"] },
  core_values:     { required: ["body"], optional: ["title", "logo"] },
  speaker_rotation: { required: ["body"], optional: ["title", "logo"] },
  image_slide:     { required: ["body"], optional: ["title", "logo"] },          // image fills body slot
  renewal_columns: { required: ["body"], optional: ["title", "logo"] },
  investment_card: { required: ["body"], optional: ["title", "logo"] },

  // Bespoke (multiple body slots, distinguished by id + admin-given label)
  weekly_presentation:    { required: ["body", "body", "body", "body"], optional: ["photo_grid", "names", "title", "logo"] },  // 4+ body regions
  referrals_testimonials: { required: ["body", "body"], optional: ["title", "logo"] },                                          // 2 body regions

  // Tier C — chrome only, no content slots (Python passes through external content)
  external_pptx:          { required: [], optional: ["logo"] },
  video:                  { required: [], optional: ["title", "logo"] },
  sponsor_video_sequence: { required: [], optional: ["title", "logo"] },
} as const;
```

**Multi-slot of same kind:** `weekly_presentation` requires 4 `body` slots; the admin places them on the canvas, gives each a friendly label (e.g. "Member of week box", "Stats panel", "Photo region", "Agenda area"), and Python's `weekly_presentation` builder reads them by **slot index** (or by label match — TBD at build time, simpler for first cut is index order). The bespoke semantic naming lives in the layout's user-given slot labels, not in the schema.

### Layout document schema

`src/lib/ppt/master-layout.ts` — Zod schema validated server-side on save and client-side on edit.

```ts
type MasterLayoutDocument = {
  version: 1;
  size: { w: 13.333; h: 7.5; unit: "in" };  // 16:9, locked

  background:
    | { type: "color"; value: string }
    | { type: "image"; assetId: string; fit: "fill" | "cover" | "contain" };

  // Static decoration (rendered every slide of layouts that pick this)
  elements: Array<
    | { id: string; type: "rect"; bbox: BBox; fill: Fill; stroke?: Stroke; cornerRadius?: number; rotation?: number; opacity?: number }
    | { id: string; type: "text"; bbox: BBox; text: string; font: FontSpec; align: HAlign; verticalAlign: VAlign }
    | { id: string; type: "image"; bbox: BBox; assetId: string; opacity?: number; rotation?: number }
    | { id: string; type: "line"; from: Point; to: Point; stroke: Stroke }
    | { id: string; type: "ellipse"; bbox: BBox; fill: Fill; stroke?: Stroke; rotation?: number }
  >;

  // Dynamic regions Python fills with meeting data.
  // `label` is admin-given (editor display only, not used by Python).
  // Multiple slots of the same kind in one layout are allowed (distinguished by id; for bespoke templates Python reads by index order).
  slots: Array<
    | { id: string; kind: "photo_grid"; label?: string; bbox: BBox; photoShape: PhotoShape; cornerRadius?: number; gap?: number; borderColor?: string; borderWidth?: number }
    | { id: string; kind: "names"; label?: string; bbox: BBox; defaultFont: FontSpec; align: HAlign }
    | { id: string; kind: "title"; label?: string; bbox: BBox; defaultFont: FontSpec; align: HAlign }
    | { id: string; kind: "subtitle"; label?: string; bbox: BBox; defaultFont: FontSpec; align: HAlign }
    | { id: string; kind: "body"; label?: string; bbox: BBox; defaultFont?: FontSpec }
    | { id: string; kind: "logo"; label?: string; bbox: BBox }
  >;

  meta?: { notes?: string };
};

type BBox = { x: number; y: number; w: number; h: number };  // inches
type Point = { x: number; y: number };
type Fill = { type: "solid"; color: string } | { type: "gradient"; from: string; to: string; angle: number };
type Stroke = { color: string; width: number };  // pt
type FontSpec = { family: string; size: number; weight: 400 | 500 | 600 | 700; color: string; italic?: boolean };
type HAlign = "left" | "center" | "right";
type VAlign = "top" | "middle" | "bottom";
type PhotoShape = "pill" | "circle" | "rounded_rect" | "rect";
```

### Python contract

After cutover, every template builder receives `master_layout` JSON in its data dict and renders chrome + slot content from it. No `slide_layouts[11]` calls anywhere in template code.

New Python module `ppt-service/master_layout.py`:

```python
def render_chrome(slide, doc):
    """Background fill, then each element (rect/text/image/line/ellipse)."""

def get_slot(doc, kind):
    """Find the slot of given kind in the layout, returning bbox + style."""

def arrange_photos_in_bbox(bbox, count, photo_shape, gap):
    """Replace _MULTI_PERSON_LAYOUT hardcoded numbers — distribute N photos
    in the slot's bounding box using existing per-count proportions."""
```

Each refactored template:
1. Calls `render_chrome(slide, master_layout)` first.
2. Looks up its required slots via `get_slot(doc, kind)`.
3. Renders content within slot bboxes using existing per-template logic, anchored to the slot's position/size.
4. `_add_rounded_photo()` extended with `shape` param consumed from `photo_grid` slot's `photoShape`.

### Node-side merge

`src/app/api/ppt/auto-generate/route.ts`:

```
for each slide_def:
  layout = MasterLayout.findUnique({ id: slide_def.masterLayoutId })
  if !layout: throw "Slide $slideKey has no MasterLayout assigned"
  payload[slide_def.slideKey].master_layout = layout.document
```

The existing `SlideDefinition.config` merge (lines 281–358) is **deleted**. `ROLE_MANAGED_KEYS` filter stays — still needed for role-owned content fields like names/photos that flow in from the designation system.

## Editor UX (the studio)

Three-column full-viewport layout. App navbar hidden (immersive). Theme toggle in top bar.

### Left rail (280px)
- **Library list** — chapter's MasterLayouts. Click to load. `+` to create new (named, blank, picks template-key). Active layout dot-marked with `--selection`. Right-click for duplicate / rename / archive.
- **Layers** panel below — z-ordered list of elements + slots in current layout. Lock, hide, rename, reorder. Slots show with diamond glyph + required-but-missing slots in `--slot-accent` at top with "+ Add" button.
- **Tools row** at bottom — V (select), R (rect), T (text), I (image), L (line), O (ellipse), `Shift+S` (slot). Active tool highlighted.

### Center canvas
- react-konva Stage at slide aspect (`13.333" × 7.5"`), scaled to fit viewport.
- Rulers in inches along top/left.
- Pan: space-drag. Zoom: cmd+scroll, pinch, or `+/-` keys. `0` zoom-to-fit, `1` 100%.
- Snap-to-grid (0.05" default, toggleable). Smart guides — Figma-style edge alignment when dragging near other elements.
- Safe-zone overlay toggle (`S` key).
- Multi-select (marquee + shift-click). Group move, but transform handles only on single-select.
- Keyboard: `Delete` removes, `Cmd+D` duplicates, `Cmd+Z`/`Cmd+Shift+Z` undo/redo (50-deep stack), arrows nudge 0.05" (`Shift+arrow` 0.5").

### Right rail (320px)
Context-sensitive. Empty selection → layout-level (name, background, notes). Element selection → position, size, style, type-specific. Slot selection → slot-specific:
- **`photo_grid` slot:** photoShape selector (pill/circle/rounded_rect/rect with live preview), corner radius slider, gap, border color/width, "preview with N=8" toggle to see how Python will distribute.
- **Text slots:** default font that Python uses.

### Asset library

Opened with `A` key or toolbar button. Modal overlay with full-viewport browse. Drag-drop upload, click for details, drag thumbnail to canvas → creates image element with `assetId` reference. "Use as background" button when nothing selected. SHA256-deduped per chapter.

Storage: `public/uploads/layouts/<chapterId>/<sha256>.<ext>`. Same Docker volume as member photos.

### Top bar
- Layout name (editable inline with double-click), dirty indicator (`●` when unsaved).
- Theme toggle (sun/moon icon).
- **Preview** button → opens modal with high-fidelity konva render of layout + sample meeting data. (Server-side libreoffice render deferred.)
- **Save** → POSTs to `/api/master-layout/[id]`, optimistic UI, dirty cleared on 200.
- Discard with confirm.
- "Compatible with: multi_person, single_person, champion" hint shows which template-keys can use this layout.

## Data model

```prisma
model MasterLayout {
  id            String   @id @default(cuid())
  chapterId     String
  chapter       Chapter  @relation(fields: [chapterId], references: [id])
  name          String                                        // user-facing
  description   String?
  document      Json                                          // MasterLayoutDocument, Zod-validated
  thumbnailUrl  String?                                       // generated preview, cached
  schemaVersion Int      @default(1)
  isArchived    Boolean  @default(false)
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt
  createdBy     String?
  updatedBy     String?

  slideDefinitions SlideDefinition[]

  @@unique([chapterId, name])
  @@index([chapterId])
  @@index([chapterId, isArchived])
}

model LayoutAsset {
  id           String   @id @default(cuid())
  chapterId    String
  chapter      Chapter  @relation(fields: [chapterId], references: [id])
  filename     String                                          // <sha256>.<ext>
  originalName String
  mimeType     String
  width        Int
  height       Int
  sizeBytes    Int
  sha256       String
  tags         String[]
  createdAt    DateTime @default(now())
  createdBy    String?

  @@unique([chapterId, sha256])
  @@index([chapterId])
}

model SlideDefinition {
  // existing fields kept: id, chapterId, slideKey, label, slideType, section, templateKey, displayOrder, isEnabled, isCustom
  // REMOVED: config (Json) — visual styling now lives in MasterLayout
  masterLayoutId String?                                       // NEW: which layout this slide uses
  masterLayout   MasterLayout? @relation(fields: [masterLayoutId], references: [id])
}
```

`Chapter.settings` JSON left alone — used by other systems.

The `applySlideStyleOverrides` static `OVERRIDE_MAP` in `src/lib/ppt/slide-style-overrides.ts` is **deleted** in Phase B — its 2 hardcoded entries are translated into MasterLayouts during cutover seed.

## Phasing

### Phase A: Self-contained build (multiple PRs at NEW route `/layouts`, ZERO prod behavior change)

#### A1 — Foundation & Python contract

Branch: `feat/master-layout-foundation`

- Prisma: `MasterLayout`, `LayoutAsset` models + migration. `SlideDefinition.masterLayoutId` field added (nullable for now). **`SlideDefinition.config` left in place untouched** until Phase B.
- `src/lib/ppt/master-layout.ts` — Zod schema + types.
- `src/lib/ppt/template-slots.ts` — `TEMPLATE_SLOT_SCHEMA` for **all 24 templates** (Tier A + B + C).
- `src/lib/ppt/layout-defaults.ts` — factory: produces a default MasterLayoutDocument that reproduces current Layout 11 chrome + slot positions per templateKey, for all 24 templates including Tier C (chrome-only).
- `ppt-service/master_layout.py` — JSON-driven chrome + element renderer. `arrange_photos_in_bbox()`. Unit-tested against the existing `_MULTI_PERSON_LAYOUT` table for counts 2–10. **Server-side render harness** that takes a layout doc + sample data and renders one slide to .pptx — verifies the Python contract end-to-end before any UI exists.
- API endpoints (read-only): `GET /api/master-layout` (list), `GET /api/master-layout/[id]`, `GET /api/fonts` (returns available font families from `ppt-service/static/fonts/`).
- **Spike included in this PR:** throwaway `/_spike/canvas` route with one konva rect + drag/resize/rotate, gated behind dev-only env var. Killed before merge if konva fights us.

**Result of A1 in prod:** Zero behavior change. New tables exist but unused. Auto-generate route is unchanged. `/ppt-builder` is unchanged. No new user-facing route.

#### A2 — Editor MVP at `/layouts`

Branch: `feat/master-layout-editor`

- **NEW route `/layouts`** in dashboard sidebar (label: "Layouts"). Existing `/ppt-builder` stays alive and untouched.
- react-konva canvas (zoom/pan/snap/rulers/safe-zones/multi-select/transform handles).
- All element creation tools (rect, text, image, line, ellipse) + slot creation (with admin-given labels).
- Layers + Library + Properties panels. Theme toggle (dark default).
- Undo/redo (50-deep). Optimistic locking via `updatedAt` (stale-warning on save).
- Asset library modal: PNG/JPG upload (10 MB cap), SHA256 dedup, browse, search, tag, drag-to-canvas.
- `/api/master-layout/[id]` PATCH/DELETE (write).
- `/api/master-layout` POST (create), with name uniqueness per chapter.
- `/api/uploads/layout-asset` POST (multipart, validates PNG/JPG, dedupes via SHA256).
- Client-side konva preview modal (server-side high-fidelity render deferred).
- Both light + dark theme. Mobile fallback message under 1024px.
- Permissions: chapter admin only writes; non-admins read-only.
- Playwright e2e: full editor flow, asset upload, save, reload, library list management.

**Result of A2 in prod:** Editor is live at `/layouts`. Admin can design layouts, upload assets, save, browse the library. Auto-generate, slide-manager, `/ppt-builder` all unchanged. MasterLayouts admin creates aren't used in real generation yet — pure design playground for now.

(Optional split: if A2 grows too large, A3 splits the asset library out as a separate PR. Default plan is to keep them together.)

### Phase B: Atomic integration (one PR)

Branch: `feat/master-layout-cutover`

- **Refactor all 24 templates' Python** to consume `master_layout` JSON. Tier C templates use chrome-only layouts (no slot reads, just chrome render).
- Remove `slide_layouts[11]` references from all template code.
- Delete `kronos_theme.pptx` from `ppt-service/static/assets/`.
- Delete `applySlideStyleOverrides` and its `OVERRIDE_MAP`.
- **Drop `SlideDefinition.config` field** from Prisma schema (migration).
- Auto-generate route: replace existing `SlideDefinition.config` merge with MasterLayout fetch + inject. Throw if any slide has no `masterLayoutId`.
- **Seed migration:** for each existing `Chapter`, generate default MasterLayouts using `layout-defaults.ts` factory — one named "Default — `<templateKey>`" per templateKey, reproducing current Layout 11 output. Assign every existing `SlideDefinition.masterLayoutId` to its corresponding default. Tighten Prisma constraint to `masterLayoutId String` (NOT NULL) and `onDelete: Restrict`.
- **Slide-manager**: add "Master Layout" dropdown per slide-def, filtered by template-compatibility. Add "Generate PPT" header button (same `/api/ppt/auto-generate` endpoint).
- **Sidebar**: redirect `/ppt-builder` → `/layouts` for muscle-memory continuity.
- **Byte-equivalence test:** generate a Kronos meeting PPT before and after cutover. Diff XML inside both `.pptx` files. Differences must be limited to non-rendering attributes (timestamps, revision IDs, shape z-order ties). Run for at least 5 sample meetings covering all 24 templates.
- Pre-cutover grep gate (CI): zero references to `slide_layouts[11]`, `kronos_theme.pptx`, `applySlideStyleOverrides`.

**Result of B in prod:** Single source of truth. Python has one code path. `kronos_theme.pptx` is gone. All chapters/slides use MasterLayouts. Existing PPTs render byte-equivalent (modulo non-rendering XML attrs). Admins now see their `/layouts` edits reflected in the next generation. `/ppt-builder` URL preserved as a redirect for muscle memory.

## Critical files

**Modify (Phase B unless noted):**
- `prisma/schema.prisma` — `MasterLayout`, `LayoutAsset` (A1); `SlideDefinition.masterLayoutId` nullable (A1); drop `SlideDefinition.config` and tighten `masterLayoutId` to NOT NULL (B)
- `src/app/(dashboard)/slide-manager/page.tsx` — add "Generate PPT" header button + per-slide "Master Layout" dropdown (B)
- `src/app/api/ppt/auto-generate/route.ts` — replace `config` merge with MasterLayout injection (B)
- All `ppt-service/templates_*.py` — refactor all 24 templates to consume `master_layout` (B)
- `ppt-service/theme.py` — extend `_add_rounded_photo` for `photo_shape` param (A1)
- `ppt-service/slide_templates.py` — ensure all builders accept `master_layout` (A1 sets up the contract; B refactors the call sites)
- Sidebar config — add "Layouts" entry (A2); rename/redirect `/ppt-builder` (B)

**Create:**
- `src/lib/ppt/master-layout.ts` — Zod schema + TS types (A1)
- `src/lib/ppt/template-slots.ts` — slot schema for all 24 templates (A1)
- `src/lib/ppt/layout-defaults.ts` — default-layout factory reproducing Layout 11 chrome per templateKey (A1)
- `src/app/(dashboard)/layouts/page.tsx` — editor entry point (A2)
- `src/app/(dashboard)/layouts/components/{Canvas,LeftRail,LayersPanel,LibraryPanel,PropertiesPanel,Toolbar,RulerOverlay,SafeZoneOverlay,AssetLibraryModal,ThemeToggle,MobileFallback}.tsx` (A2)
- `src/app/(dashboard)/layouts/hooks/{useLayoutDocument,useUndoRedo,useSnap,useKeyboardShortcuts,useTheme,useOptimisticLock}.ts` (A2)
- `src/app/api/master-layout/[id]/route.ts` — GET (A1) / PATCH/DELETE (A2)
- `src/app/api/master-layout/route.ts` — GET list (A1) / POST create (A2)
- `src/app/api/uploads/layout-asset/route.ts` — POST (A2)
- `src/app/api/ppt/preview-master-layout/route.ts` — POST, client-side preview helper (A2)
- `src/app/api/fonts/route.ts` — GET available fonts from `ppt-service/static/fonts/` (A1)
- `ppt-service/master_layout.py` — chrome renderer, slot helpers, `arrange_photos_in_bbox` (A1)
- `ppt-service/test_master_layout.py` — pytest unit tests for the Python module (A1)
- Prisma migrations: foundation (A1 — additive), cutover (B — drops `config`, NOT NULL on `masterLayoutId`)
- `scripts/seed-master-layouts.ts` — generates default MasterLayouts for all chapters (B)
- `/ppt-builder` route handler (B) — rewritten as redirect to `/layouts`
- Tests: `tests/unit/master-layout-schema.test.ts`, `tests/unit/master-layout-merge.test.ts`, `ppt-service/test_arrange_photos.py`, `tests/e2e/layouts-editor.spec.ts`, `tests/integration/byte-equivalence-cutover.test.ts`

**Reuse (don't reinvent):**
- `_resolve_color`, `_coerce_*` helpers in `ppt-service/templates_person.py:16-82` — extend to MasterLayout consumption
- `_add_bg`, `_add_rounded_photo`, `title_case` in `ppt-service/theme.py` — `_add_rounded_photo` gains `shape` param
- `ROLE_MANAGED_KEYS` filter in auto-generate route (lines 21–29) — preserved
- Existing member-photo upload pipeline + Docker volume → reuse for `LayoutAsset`
- Current chapter context resolution + role check middleware

## Verification

### A1 (foundation)
- `npx prisma migrate dev` clean.
- Unit tests: schema validation rejects malformed documents; `arrange_photos_in_bbox` matches existing `_MULTI_PERSON_LAYOUT` for counts 2–10 within 0.001" tolerance.
- **Server-side render harness**: feed a generated default MasterLayout doc + sample data into `master_layout.py`, render one slide, verify the .pptx XML output structurally matches what the existing template produces for that scenario.
- Spike route renders konva, drag/resize works, no React 19 / Next 16 warnings.
- Bundle: spike route lazy-loads konva, other routes don't pay the cost.

### A2 (editor at /layouts)
- Manual: open `/layouts`, create new MasterLayout, add rect/text/image/slot (with admin-given label), save, reload — survives.
- Manual: drag-drop image, becomes asset in library + image element on canvas.
- Manual: open asset library modal, upload 5 PNG/JPGs, search/filter by tag, delete one (gated if referenced).
- Manual: try uploading SVG → rejected with clear message. File >10MB → rejected.
- Manual: required-slot enforcement — try saving multi_person layout missing `photo_grid` → blocked with clear error.
- Manual: undo/redo across all element types, including slot edits.
- Manual: theme toggle works, both palettes legible against `--canvas-backdrop`.
- Manual: optimistic lock — open in two tabs, save in tab A, save in tab B → tab B gets stale-warning.
- Manual: viewport <1024px → "Desktop required" message shown.
- Manual: existing `/ppt-builder` page still works as before, no regression.
- Playwright e2e: full editor flow at `/layouts`.
- A11y: keyboard nav, focus rings, aria labels, prefers-reduced-motion respected, color contrast ≥4.5:1 in both themes.
- Lint/tsc/test/build clean.
- Bundle: `/layouts` is its own chunk; other routes unaffected.

### B (cutover)
- **Byte-equivalence:** for each of 5 sample meetings (covering all 24 templates collectively), generate PPT before and after cutover. `unzip` both, diff XML in `ppt/slides/*.xml`. Differences ≤ non-rendering attributes (`<p:sldId>` IDs, timestamps, `<a:revIdx>`).
- Manual: in prod (after deploy), generate one real meeting PPT end-to-end. Open in PowerPoint. Visual check against pre-cutover screenshots.
- Manual: edit a MasterLayout in `/layouts` → regenerate meeting → output reflects the change.
- Manual: slide-manager "Master Layout" dropdown filters correctly by template-key compatibility.
- Manual: `/ppt-builder` URL hits redirect to `/layouts`.
- All 24 templates render correctly.
- CI grep gate: `slide_layouts[11]` zero hits in `ppt-service/`; `kronos_theme.pptx` zero hits in repo (file deleted).
- Prisma migration: `SlideDefinition.config` column dropped; `masterLayoutId` is NOT NULL.
- Auto-rollback path: if cutover deploy fails health checks, prod VM rolls back to A2's image.

### Cross-cutting (every PR)
- `npm run lint && npx tsc --noEmit && npm run test:unit && npm run build` clean.
- Per CLAUDE.md: deploy to prod after merge, verify the touched surface, screenshot before claiming done.

## Out of scope (separate plans later)

- **Server-side high-fidelity preview** (libreoffice headless render) — client-side konva preview ships in A2; libreoffice if "this is what PowerPoint will actually show" matters more than konva approximation.
- **Layout marketplace / cross-chapter clone** — the data model supports it; UI is future.
- **Render-time validator that fails CI on no-go-zone overlap** — depends on safe-zones being modeled (they are). Future plan.
- **Real-time collaboration** — single-editor-at-a-time. Lock indicator if needed later.
- **Animation / transitions** — slides are static for BNI; not modeled.
- **Layout versioning / audit history** — single-row JSON for now; add audit table when users complain.
- **Bezier curves, polygons, custom shapes** — out of scope. If a chapter needs a complex shape, upload as image asset.
- **Slide aspect ratio other than 16:9** — future toggle if a chapter requests 4:3.

## Risks & mitigations

- **react-konva + Next 16 + React 19 compatibility surprises.** → Spike in A1 de-risks before committing.
- **Byte-equivalence is hard to achieve perfectly.** → Accept "visually equivalent" with documented non-rendering XML diffs as the baseline.
- **Editor scope creep into a generic vector editor.** → Element types locked to: rect, text, image, line, ellipse. No bezier, no SVG paths, no boolean ops.
- **Phase B is the highest-risk PR (atomic cutover across 24 templates + Prisma column drop + sidebar swap).** → Concentrate testing here. Phase A2 lets admins build real layouts in prod conditions before cutover, surfacing layout-doc edge cases early. A1's server-side render harness verifies the Python contract before any UI exists.
- **A1 → A2 → B is a long calendar arc; integration discovers issues late.** → A1 includes a server-side render harness that lets Python be verified against generated layout docs without the editor.
- **Asset uploads bloat disk.** → SHA256 dedup per chapter; reference-count check before delete; periodic GC cron.
- **Removing `kronos_theme.pptx` breaks something we missed.** → Pre-Phase-B grep gate.
- **Slide-manager UX gets cluttered with new dropdown.** → Single-column add. Defer to "Layout" tab on edit modal if noisy.
- **Tier C templates may render unexpectedly without their existing chrome inheritance.** → A1's server-side harness includes Tier C as test cases. Default MasterLayouts for Tier C reproduce current Layout 11 chrome.
- **`weekly_presentation` and other multi-`body`-slot templates may have positional-vs-labeled ambiguity.** → First cut: index order. Switch to label-match in a follow-up if needed.
- **`/ppt-builder` and `/layouts` coexisting in Phase A is a crumb.** → True but bounded. Phase B retires it via redirect. Trade-off taken for cleaner build isolation.
