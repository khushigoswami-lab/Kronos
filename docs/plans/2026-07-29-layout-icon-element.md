# Per-Slide Icon Library Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Frontend-involved plan — also invoke `frontend-design:frontend-design` and `ui-ux-pro-max` at the design stage per `docs/AGENT_EXECUTION_GUIDE.md` §2a.

**Goal:** Let admins browse a small built-in icon library and drop an icon onto a specific slide layout, then drag/resize/rotate it like any other element — without building a whole new element type or adding an SVG-rendering runtime dependency.

**Architecture:** Icons are **not** a new schema concept. They reuse the existing `image` element type exactly — the only difference is *where the picture comes from*. This repo already has a precedent for "built-in, non-uploaded" image assets: the `"_seed/..."` id prefix (`src/app/layouts/lib/seed-assets.ts`, `src/lib/ppt/layout-asset-lookup.ts`) used for the default Kronos background/header/footer. Icons get a parallel `"_icon/..."` prefix. The icon artwork itself is pre-rendered to PNG **offline, once, at plan-authoring time** (via the `ui-ux-pro-max:design` skill's icon generator) and checked into the repo as static files — this repo deliberately has no SVG-rasterization dependency (its image-upload route hand-parses JPEG/PNG headers instead of using `sharp`), so we don't introduce one just for icons.

**Tech Stack:** Next.js 16, React 19, Konva (rendering — already handles `image` elements), Gemini-based icon generation (one-time, offline, via `ui-ux-pro-max:design`'s `scripts/icon/generate.py`).

## Global Constraints
- No new npm/pip runtime dependency (no `sharp`, no `cairosvg`, no SVG rendering at request time).
- Icons ship as static files in the repo — not uploaded, not chapter-scoped, not stored in `LayoutAsset`.
- Reuse the `image` element schema exactly as-is (`src/lib/ppt/master-layout.ts:113-120`) — zero schema changes.
- Title case UI copy.

---

## What already exists (reuse, don't rebuild)

- `image` element type: schema (`master-layout.ts:113-120`), canvas rendering (`ImageElementShape` in `EditorCanvas.tsx:813+`), inspector (falls through `ElementInspector`'s generic cases — currently image has no dedicated inspector section beyond the base `Hint`; this plan doesn't need to add one, opacity/rotation aren't yet exposed for any element type and are out of scope here).
- `"_seed/..."` built-in-asset pattern, front-end resolver: `src/app/layouts/lib/seed-assets.ts:19-42` (`resolveAssetUrl`).
- `"_seed/..."` pattern, backend path resolver for Python: `src/lib/ppt/layout-asset-lookup.ts:8-33` (`SEED_ASSETS_MAP` + the seed-resolution loop inside `buildLayoutAssetLookup`).
- Direct-insert-at-default-size-and-select pattern: `onInsertImage` in `LayoutsEditor.tsx:491-503`.
- `EditorTool` type + toolbar wiring for switching the right rail into a picker mode: see how `activeTool === "image"` short-circuits `EditorRightRail`'s render to show `UploadsPanel` (`EditorRightRail.tsx:65-100`) — the icon picker follows the exact same short-circuit pattern for a new `"icon"` tool value.
- `useResolvedAssetUrl` hook (used by canvas + inspectors to turn an `assetId` into a URL) — check `src/app/layouts/lib/seed-assets.ts` bottom section (the "Resolve any assetId to a URL" hook mentioned in its own header comment) for the exact function to extend.

---

## File Structure

| File | Responsibility |
|---|---|
| `public/static/icon-assets/*.png` | Pre-rendered icon artwork (new, generated offline) |
| `src/app/layouts/lib/icon-assets.ts` | `ICON_ASSETS` catalog (id → label) + id↔filename mapping, mirrors `seed-assets.ts` |
| `src/app/layouts/lib/seed-assets.ts` | Extend `resolveAssetUrl` to also handle `"_icon/"` prefix |
| `src/lib/ppt/layout-asset-lookup.ts` | Extend `buildLayoutAssetLookup` with an `ICON_ASSETS_MAP` loop parallel to `SEED_ASSETS_MAP` |
| `src/app/layouts/hooks/useEditorTool.ts` | Add `"icon"` to the `EditorTool` union |
| `src/app/layouts/components/EditorToolbar.tsx` | Add an Icon tool button (keyboard shortcut `I`) |
| `src/app/layouts/components/EditorRightRail.tsx` | New `IconPickerPanel` (grid of icon thumbnails), short-circuit render when `activeTool === "icon"` |
| `src/app/layouts/LayoutsEditor.tsx` | `onInsertIcon(iconId: string)` handler mirroring `onInsertImage` |
| `tests/layouts-editor-icon.spec.ts` | Playwright test: pick an icon, confirm it lands on canvas at default size, drag it |

---

### Task 1: Generate the icon artwork (offline, one-time)

This task produces static files, not application code. Do it once; it isn't part of the app's build pipeline.

- [ ] **Step 1:** Curate the icon list — 12 icons covering common BNI-meeting slide needs: `checkmark`, `star`, `clock`, `microphone`, `trophy`, `handshake`, `calendar`, `megaphone`, `heart`, `dollar`, `lightbulb`, `target`.

- [ ] **Step 2:** For each icon, generate 3 color variants — `black` (`#0F172A`), `white` (`#FFFFFF`), `brand-red` (`#C41230`, the Kronos chapter accent color already used in `makeNewElement`'s default rect fill, `EditorCanvas.tsx:1730`) — using the outlined style, transparent background, at 256×256:

```bash
for icon in checkmark star clock microphone trophy handshake calendar megaphone heart dollar lightbulb target; do
  for color_name_hex in "black:#0F172A" "white:#FFFFFF" "brand-red:#C41230"; do
    color_name="${color_name_hex%%:*}"
    color_hex="${color_name_hex##*:}"
    python3 ~/.claude/skills/design/scripts/icon/generate.py \
      --prompt "$icon" --style outlined --color "$color_hex" \
      --sizes "256" --output-dir /tmp/icon-gen/"$icon"-"$color_name"
  done
done
```

(Adjust the exact CLI flags to whatever `scripts/icon/generate.py --help` actually accepts in this environment — verify with `--help` first since flag names may differ slightly from this sketch.)

- [ ] **Step 3:** Copy the 36 generated PNGs into the repo as `public/static/icon-assets/<icon>-<color>.png` (e.g. `checkmark-black.png`, `checkmark-white.png`, `checkmark-brand-red.png`, ... 36 files total).

- [ ] **Step 4:** Visually spot-check all 36 in a browser (open each `http://localhost:3000/static/icon-assets/<file>.png` with `npm run dev` running) — confirm transparent backgrounds, no stray artifacts, consistent visual weight across the set.

- [ ] **Step 5: Commit**

```bash
git add public/static/icon-assets/
git commit -m "chore(layouts): add built-in icon artwork (12 icons x 3 colors)"
```

---

### Task 2: Icon catalog + asset-id resolution (front-end)

**Files:**
- Create: `src/app/layouts/lib/icon-assets.ts`
- Modify: `src/app/layouts/lib/seed-assets.ts`
- Test: `src/app/layouts/lib/__tests__/icon-assets.test.ts`

**Interfaces:**
- Produces: `ICON_ASSET_PREFIX = "_icon/"`, `ICON_CATALOG: { id: string; label: string; filename: string }[]`, exported from `icon-assets.ts`. Task 3 (picker UI) and Task 4 (backend lookup) both consume `ICON_CATALOG`.

- [ ] **Step 1: Write the failing test**

```typescript
// src/app/layouts/lib/__tests__/icon-assets.test.ts
import { describe, it, expect } from "vitest";
import { ICON_CATALOG, ICON_ASSET_PREFIX } from "../icon-assets";
import { resolveAssetUrl } from "../seed-assets";

describe("icon assets", () => {
  it("has 36 entries (12 icons x 3 colors)", () => {
    expect(ICON_CATALOG.length).toBe(36);
  });

  it("every catalog id resolves to a /static/icon-assets/ URL", () => {
    for (const icon of ICON_CATALOG) {
      const url = resolveAssetUrl(`${ICON_ASSET_PREFIX}${icon.id}`);
      expect(url).toBe(`/static/icon-assets/${icon.filename}`);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/app/layouts/lib/__tests__/icon-assets.test.ts`
Expected: FAIL — `icon-assets.ts` doesn't exist yet (module not found).

- [ ] **Step 3: Implement `icon-assets.ts`**

```typescript
// Built-in icon library — see docs/plans/2026-07-29-layout-icon-element.md
// Task 1 for how these PNGs were generated. Reuses the "image" element type;
// assetIds are namespaced "_icon/<id>" the same way built-in backgrounds use
// "_seed/<id>" (see seed-assets.ts).

export const ICON_ASSET_PREFIX = "_icon/";

const ICON_NAMES = [
  "checkmark", "star", "clock", "microphone", "trophy", "handshake",
  "calendar", "megaphone", "heart", "dollar", "lightbulb", "target",
] as const;

const ICON_COLORS = [
  { key: "black", label: "Black" },
  { key: "white", label: "White" },
  { key: "brand-red", label: "Brand Red" },
] as const;

export type IconCatalogEntry = { id: string; label: string; filename: string };

export const ICON_CATALOG: IconCatalogEntry[] = ICON_NAMES.flatMap((name) =>
  ICON_COLORS.map((color) => ({
    id: `${name}-${color.key}`,
    label: `${name[0].toUpperCase()}${name.slice(1)} (${color.label})`,
    filename: `${name}-${color.key}.png`,
  })),
);
```

- [ ] **Step 4: Wire the prefix into `resolveAssetUrl`**

In `src/app/layouts/lib/seed-assets.ts`, modify `resolveAssetUrl` (lines 34-42):

```typescript
import { ICON_ASSET_PREFIX, ICON_CATALOG } from "./icon-assets";

const ICON_FILENAMES: Record<string, string> = Object.fromEntries(
  ICON_CATALOG.map((i) => [i.id, i.filename]),
);

export function resolveAssetUrl(assetId: string): string | null {
  if (assetId.startsWith(SEED_ASSET_PREFIX)) {
    const id = assetId.slice(SEED_ASSET_PREFIX.length);
    const filename = SEED_FILENAMES[id];
    if (!filename) return null;
    return `/static/seed-assets/${filename}`;
  }
  if (assetId.startsWith(ICON_ASSET_PREFIX)) {
    const id = assetId.slice(ICON_ASSET_PREFIX.length);
    const filename = ICON_FILENAMES[id];
    if (!filename) return null;
    return `/static/icon-assets/${filename}`;
  }
  // Per-chapter LayoutAsset resolution lands with the asset library API.
  return null;
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/app/layouts/lib/__tests__/icon-assets.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/app/layouts/lib/icon-assets.ts src/app/layouts/lib/seed-assets.ts src/app/layouts/lib/__tests__/icon-assets.test.ts
git commit -m "feat(layouts): add built-in icon catalog + _icon/ assetId resolution"
```

---

### Task 3: Icon tool + picker panel + insertion

**Files:**
- Modify: `src/app/layouts/hooks/useEditorTool.ts` (add `"icon"` to `EditorTool`)
- Modify: `src/app/layouts/components/EditorToolbar.tsx` (add the toolbar button)
- Modify: `src/app/layouts/components/EditorRightRail.tsx` (new `IconPickerPanel`, short-circuit for `activeTool === "icon"`)
- Modify: `src/app/layouts/LayoutsEditor.tsx` (`onInsertIcon`)
- Test: `tests/layouts-editor-icon.spec.ts`

**Interfaces:**
- Consumes: `ICON_CATALOG` from Task 2, `docState.addElement`/`docState.setSelection` from `useLayoutDocument.ts` (same as `onInsertImage`).
- Produces: `onInsertIcon: (iconId: string) => void`, passed to `EditorRightRail` as a new prop next to the existing `onInsertImage`.

- [ ] **Step 1: Add the tool value**

Open `src/app/layouts/hooks/useEditorTool.ts`, find the `EditorTool` type (it currently includes `"select" | "rect" | "ellipse" | "text" | "line" | "image"` based on the keyboard shortcuts V/R/T/L/O plus image — confirm exact union by reading the file) and add `"icon"` to it. Add a keyboard shortcut `I` alongside the existing shortcut-handling code in the same file (mirror however `"image"`'s shortcut, if any, or the V/R/T/L/O handlers are wired — read the existing switch/if-chain and add one more case for `"i"` → `setTool("icon")`, guarding against conflicting with any existing `I`-bound shortcut first).

- [ ] **Step 2: Add the toolbar button**

In `EditorToolbar.tsx`, find where the Image tool button is rendered (search for the existing tool button list — likely a small array of `{ tool, icon, label }` or explicit JSX per tool) and add an "Icon" entry using a lucide `Smile` or `Sticker` icon (pick whichever reads clearly at 16px; `Sticker` is more literally icon-like) with tooltip "Insert icon (I)".

- [ ] **Step 3: Add `onInsertIcon` in `LayoutsEditor.tsx`**, directly below `onInsertImage`:

```typescript
const onInsertIcon = (iconAssetId: string) => {
  const size = 1;
  const id = `el-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  docState.addElement({
    id,
    type: "image",
    bbox: { x: (SLIDE_W_INCHES - size) / 2, y: (SLIDE_H_INCHES - size) / 2, w: size, h: size },
    assetId: `${ICON_ASSET_PREFIX}${iconAssetId}`,
  });
  docState.setSelection(id);
  onSelectTool("select");
};
```

Import `ICON_ASSET_PREFIX` from `./lib/icon-assets`. Pass `onInsertIcon={onInsertIcon}` to `<EditorRightRail>` alongside `onInsertImage`.

- [ ] **Step 4: Add the picker panel in `EditorRightRail.tsx`**

Mirror the existing `activeTool === "image"` short-circuit (`EditorRightRail.tsx:65-100`) with a new one for `"icon"`, rendering a grid instead of the upload zone:

```typescript
if (activeTool === "icon") {
  return (
    <aside style={{ width: 320, flexShrink: 0, background: "var(--panel)", borderLeft: "1px solid var(--border)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
      <div style={{ height: 36, display: "flex", alignItems: "center", padding: "0 16px", borderBottom: "1px solid var(--border)", flexShrink: 0, fontSize: 11, fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: 0.5 }}>
        Insert icon
      </div>
      <div style={{ flex: 1, padding: 16, overflow: "auto" }}>
        <IconPickerPanel onPick={onInsertIcon} />
      </div>
    </aside>
  );
}
```

Add the panel component (place it near `UploadsPanel`, which it closely mirrors):

```typescript
function IconPickerPanel({ onPick }: { onPick: (iconId: string) => void }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
      {ICON_CATALOG.map((icon) => (
        <button
          key={icon.id}
          type="button"
          onClick={() => onPick(icon.id)}
          title={icon.label}
          style={{
            display: "flex", flexDirection: "column", alignItems: "center", gap: 4,
            padding: 6, border: "1px solid var(--border)", borderRadius: 4,
            background: icon.id.endsWith("white") ? "var(--text-primary)" : "var(--raised)",
            cursor: "pointer",
          }}
        >
          <img src={`/static/icon-assets/${icon.filename}`} alt={icon.label} style={{ width: 32, height: 32, objectFit: "contain" }} />
        </button>
      ))}
    </div>
  );
}
```

(The white-icon tile gets a dark background swatch so white icons stay visible in the picker grid — otherwise they'd be invisible against the panel's own light background in light mode.)

Add `onInsertIcon: (iconId: string) => void;` to `EditorRightRail`'s props type, and import `ICON_CATALOG` from `../lib/icon-assets`.

- [ ] **Step 5: Manual verification**

`npm run dev`, press `I` (or click the toolbar Icon button), confirm the grid of 36 icon tiles renders with correct thumbnails, click one, confirm it lands centered on the slide at 1×1 inch, is selected, and the tool switches back to Select. Drag/resize it like any image element.

- [ ] **Step 6: Write and run the Playwright test**

```typescript
// tests/layouts-editor-icon.spec.ts
import { test, expect } from "@playwright/test";

test("inserting an icon drops it on the canvas and selects it", async ({ page }) => {
  await page.goto("/layouts");
  await page.getByRole("button", { name: /insert icon/i }).click();
  await page.getByRole("button", { name: /star \(black\)/i }).click();
  // After insertion the tool switches back to select and the element inspector
  // should show the generic image element hint.
  await expect(page.getByText("Drag the element on the slide to move or resize it.")).toBeVisible();
});
```

Run: `npx playwright test tests/layouts-editor-icon.spec.ts`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add src/app/layouts/hooks/useEditorTool.ts src/app/layouts/components/EditorToolbar.tsx src/app/layouts/components/EditorRightRail.tsx src/app/layouts/LayoutsEditor.tsx tests/layouts-editor-icon.spec.ts
git commit -m "feat(layouts): add icon library picker and insertion"
```

---

### Task 4: PPT generation — resolve `_icon/` assetIds to filesystem paths

**Files:**
- Modify: `src/lib/ppt/layout-asset-lookup.ts`
- Test: `src/lib/ppt/__tests__/layout-asset-lookup.test.ts` (create if missing — check first)

**Interfaces:**
- Consumes: `ICON_CATALOG` from Task 2.
- Produces: `buildLayoutAssetLookup` now includes `"_icon/<id>"` keys mapping to absolute filesystem paths under `public/static/icon-assets/`. `_render_image` in `master_layout.py` needs no change at all — it already just does `asset_lookup.get(asset_id)` (`master_layout.py:331`) and doesn't care whether the id came from a seed, an icon, or a real upload.

- [ ] **Step 1: Write the failing test**

```typescript
import { describe, it, expect } from "vitest";
import { buildLayoutAssetLookup } from "../layout-asset-lookup";

describe("icon asset lookup", () => {
  it("resolves every icon catalog id to an absolute path under public/static/icon-assets", () => {
    const lookup = buildLayoutAssetLookup([]);
    expect(lookup["_icon/checkmark-black"]).toContain("icon-assets");
    expect(lookup["_icon/checkmark-black"]).toContain("checkmark-black.png");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/ppt/__tests__/layout-asset-lookup.test.ts`
Expected: FAIL — `lookup["_icon/checkmark-black"]` is `undefined`.

- [ ] **Step 3: Implement**

In `src/lib/ppt/layout-asset-lookup.ts`, import the catalog and add a loop parallel to the seed-assets loop:

```typescript
import { ICON_ASSET_PREFIX, ICON_CATALOG } from "@/app/layouts/lib/icon-assets";

// ...inside buildLayoutAssetLookup, after the "Add seed assets" loop:

  // Add built-in icon assets
  for (const icon of ICON_CATALOG) {
    lookup[`${ICON_ASSET_PREFIX}${icon.id}`] = path.join(
      process.cwd(), "public", "static", "icon-assets", icon.filename,
    );
  }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/ppt/__tests__/layout-asset-lookup.test.ts`
Expected: PASS

- [ ] **Step 5: End-to-end generation smoke test**

Manually generate a PPT for a layout with an inserted icon (`npm run dev`, full generate flow via the app UI, or the existing `/api/ppt/generate-bundle` route if there's a lower-level test harness for it — check for one in `src/app/api/ppt/__tests__/` first) and open the resulting `.pptx` to confirm the icon image actually embeds and isn't blank/broken.

- [ ] **Step 6: Commit**

```bash
git add src/lib/ppt/layout-asset-lookup.ts src/lib/ppt/__tests__/layout-asset-lookup.test.ts
git commit -m "feat(ppt): resolve built-in icon assetIds for PPT generation"
```

---

## Self-Review Checklist

- [ ] Spec coverage: artwork (Task 1), catalog + resolution (Task 2), picker + insertion (Task 3), PPT-generation path resolution (Task 4).
- [ ] No new runtime dependency added — confirm `package.json` / `requirements.txt` diffs are empty for this plan.
- [ ] `master_layout.py` untouched — icons ride the existing `_render_image` path unchanged; confirm with `git diff --stat` that this file doesn't appear in this plan's commits.
- [ ] Type consistency: `ICON_ASSET_PREFIX` and `ICON_CATALOG` are defined once in `icon-assets.ts` (Task 2) and imported everywhere else (Task 3, Task 4) — no re-declaration.
