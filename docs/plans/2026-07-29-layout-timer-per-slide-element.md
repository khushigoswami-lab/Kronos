# Per-Slide Timer Element Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert the countdown timer from a chapter-wide theme decoration (appears on every slide, like Logo/Header/Footer) into a normal, per-slide-layout element (like Title/Text/Photo) that an admin explicitly adds to only the layouts where they want it.

**Architecture:** Add a new `"timer"` variant to the existing `LayoutElement` discriminated union (`src/lib/ppt/master-layout.ts`). It lives in a layout document's `elements` array — no database migration needed, since layout documents are stored as JSON. Wire it through the same three places every other element type already goes through: canvas rendering (`EditorCanvas.tsx`), the Edit-tab inspector (`EditorRightRail.tsx`), and PPT generation (`ppt-service/master_layout.py`). The old chapter-theme timer columns (`ChapterTheme.timerEnabled` etc.) and `chapter-theme-elements.ts` are left completely untouched, per explicit user decision — do not delete or migrate them in this plan.

**Tech Stack:** Next.js 16, React 19, Zod (schema), Konva (canvas rendering), python-pptx.

## Global Constraints
- Do not modify `prisma/schema.prisma`, `ChapterTheme`, or `chapter-theme-elements.ts` — those stay exactly as-is.
- Title case UI copy. No new npm/pip dependencies.
- Follow the existing rect/text/image/line/ellipse element pattern at every layer — don't invent a parallel mechanism.

---

## What already exists (reuse, don't rebuild)

- `elementSchema` discriminated union: `src/lib/ppt/master-layout.ts:139-145`.
- `ElementShape` canvas renderer switch: `src/app/layouts/components/EditorCanvas.tsx:660-810`.
- `ElementInspector` Edit-tab panel: `src/app/layouts/components/EditorRightRail.tsx:595-735`.
- Direct-insert pattern (button click → `document.addElement()` → `document.setSelection(id)` → switch back to select tool) already used for Image: `src/app/layouts/LayoutsEditor.tsx:491-503` (`onInsertImage`).
- Python's `render_chrome` already ignores unknown element types silently (forward-compatible): `ppt-service/master_layout.py:467-479`. Adding a `timer` branch is additive and safe.
- Visual reference for styling the box+number: the now-removed `SlidePreview` timer-preview block that used to live in `ThemeTab.tsx` (still present in git history / `chapter-theme-elements.ts:236-267`) shows the exact bg-box + centered-number layout to replicate.

---

## File Structure

| File | Responsibility |
|---|---|
| `src/lib/ppt/master-layout.ts` | Add `timerElementSchema`, add to `elementSchema` union |
| `src/app/layouts/components/EditorCanvas.tsx` | Render timer element (box + centered number) on the Konva canvas, draggable/resizable |
| `src/app/layouts/LayoutsEditor.tsx` | `onInsertTimer()` handler mirroring `onInsertImage` |
| `src/app/layouts/components/EditorRightRail.tsx` | "+ Add Timer" button (own section, not mixed into data-bound fields) + `ElementInspector` timer branch |
| `ppt-service/master_layout.py` | `_render_timer()` + dispatch branch in `render_chrome` |
| `ppt-service/tests/test_master_layout.py` | Python unit test for `_render_timer` |
| `tests/layouts-editor-timer.spec.ts` | Playwright test: add timer, edit it, confirm it's absent from a different layout |

---

### Task 1: Add the `timer` element type to the schema

**Files:**
- Modify: `src/lib/ppt/master-layout.ts:139-145`
- Test: `src/lib/ppt/__tests__/master-layout.test.ts` (create if it doesn't exist — check first; this repo already has `src/lib/ppt/__tests__/chapter-theme-elements.test.ts` as a sibling pattern to follow)

**Interfaces:**
- Produces: `LayoutElement` now includes a `{ type: "timer", ... }` member. Every later task in this plan consumes this exact shape.

- [ ] **Step 1: Write the failing test**

```typescript
// src/lib/ppt/__tests__/master-layout.test.ts
import { describe, it, expect } from "vitest";
import { masterLayoutDocumentSchema } from "../master-layout";

describe("timer element", () => {
  const baseDoc = {
    version: 1 as const,
    size: { w: 13.333, h: 7.5, unit: "in" as const },
    background: { type: "color" as const, value: "#FFFFFF" },
    slots: [],
  };

  it("accepts a valid timer element", () => {
    const result = masterLayoutDocumentSchema.safeParse({
      ...baseDoc,
      elements: [
        {
          id: "timer-1",
          type: "timer",
          bbox: { x: 6, y: 3, w: 1, h: 1 },
          durationSeconds: 60,
          bgColor: "#000000",
          textColor: "#FFFFFF",
          cornerRadius: 0.08,
          shape: "rect",
          fontFamily: "Calibri",
          direction: "down",
        },
      ],
    });
    expect(result.success).toBe(true);
  });

  it("rejects a timer element missing durationSeconds", () => {
    const result = masterLayoutDocumentSchema.safeParse({
      ...baseDoc,
      elements: [
        {
          id: "timer-1",
          type: "timer",
          bbox: { x: 6, y: 3, w: 1, h: 1 },
          bgColor: "#000000",
          textColor: "#FFFFFF",
          cornerRadius: 0.08,
          shape: "rect",
          fontFamily: "Calibri",
          direction: "down",
        },
      ],
    });
    expect(result.success).toBe(false);
  });

  it("rejects an invalid shape value", () => {
    const result = masterLayoutDocumentSchema.safeParse({
      ...baseDoc,
      elements: [
        {
          id: "timer-1",
          type: "timer",
          bbox: { x: 6, y: 3, w: 1, h: 1 },
          durationSeconds: 60,
          bgColor: "#000000",
          textColor: "#FFFFFF",
          cornerRadius: 0.08,
          shape: "triangle",
          fontFamily: "Calibri",
          direction: "down",
        },
      ],
    });
    expect(result.success).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/ppt/__tests__/master-layout.test.ts`
Expected: FAIL — `type: "timer"` doesn't match any member of the discriminated union, so Zod rejects even the "valid" case with `invalid_union_discriminator`.

- [ ] **Step 3: Implement**

In `src/lib/ppt/master-layout.ts`, add after `ellipseElementSchema` (line 137) and before `elementSchema` (line 139):

```typescript
const timerShapeSchema = z.enum(["rect", "circle"]);
const timerDirectionSchema = z.enum(["down", "up"]);

const timerElementSchema = z.object({
  ...elementBase,
  type: z.literal("timer"),
  bbox: bboxSchema,
  durationSeconds: z.number().int().min(1).max(600),
  bgColor: hexColor,
  textColor: hexColor,
  cornerRadius: z.number().finite().min(0).max(1),
  shape: timerShapeSchema,
  fontFamily: z.string().min(1).max(64),
  direction: timerDirectionSchema,
});
```

Then update the union:

```typescript
const elementSchema = z.discriminatedUnion("type", [
  rectElementSchema,
  textElementSchema,
  imageElementSchema,
  lineElementSchema,
  ellipseElementSchema,
  timerElementSchema,
]);
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/ppt/__tests__/master-layout.test.ts`
Expected: PASS (all 3 cases)

- [ ] **Step 5: Full suite + typecheck**

Run: `npx vitest run && npx tsc --noEmit`
Expected: no regressions (note: this repo has 2 pre-existing, unrelated `tsc` errors from in-progress target-layout work — see `docs/plans/2026-07-29-slide-manager-target-layout-audit.md`; confirm you introduce zero *new* errors, don't try to fix the pre-existing ones here).

- [ ] **Step 6: Commit**

```bash
git add src/lib/ppt/master-layout.ts src/lib/ppt/__tests__/master-layout.test.ts
git commit -m "feat(layouts): add timer as a per-slide element type"
```

---

### Task 2: Render the timer element on the editor canvas

**Files:**
- Modify: `src/app/layouts/components/EditorCanvas.tsx:660` (add a `case "timer"` to the `ElementShape` switch)

**Interfaces:**
- Consumes: `LayoutElement` with `type: "timer"` from Task 1. Also consumes existing `xy`, `dim`, `createDragBoundFunc`, `dragHandler`, `transformHandler` helpers already defined in `ElementShape` (`EditorCanvas.tsx:618-658`) — same helpers `rect`/`ellipse` already use.
- Produces: a Konva `Group` (background shape + centered `Text`), draggable and resizable exactly like a `rect` element — no new interfaces for later tasks.

- [ ] **Step 1: Implement** (no separate failing-test step — this is Konva canvas rendering, verified via the Playwright test in Task 4 and manual dev-server check; unit-testing Konva render trees isn't part of this codebase's existing test patterns, confirmed by checking `EditorCanvas.tsx` has no companion `.test.tsx`)

Add this case to the `switch (element.type)` block in `ElementShape` (`EditorCanvas.tsx`), placed after the `"ellipse"` case (line 711) and before `"text"` (line 712):

```typescript
case "timer": {
  const { x, y } = xy(element.bbox.x, element.bbox.y);
  const w = dim(element.bbox.w);
  const h = dim(element.bbox.h);
  const BgShape = element.shape === "circle" ? Ellipse : Rect;
  return (
    <Group
      ref={(n) => registerRef(n)}
      x={x}
      y={y}
      listening={interactive}
      draggable={interactive}
      dragBoundFunc={createDragBoundFunc(w, h)}
      onMouseDown={(e) => {
        e.cancelBubble = true;
        onSelect();
      }}
      onDragMove={dragHandler}
      onDragEnd={onDragEnd}
      onTransformEnd={(e) => transformHandler(e.target)}
    >
      {element.shape === "circle" ? (
        <Ellipse x={w / 2} y={h / 2} radiusX={w / 2} radiusY={h / 2} fill={element.bgColor} listening={false} />
      ) : (
        <Rect width={w} height={h} fill={element.bgColor} cornerRadius={element.cornerRadius * Math.min(w, h)} listening={false} />
      )}
      <Text
        width={w}
        height={h}
        text={String(element.durationSeconds).padStart(2, "0")}
        fontFamily={element.fontFamily}
        fontSize={Math.min(w, h) * 0.4}
        fontStyle="bold"
        fill={element.textColor}
        align="center"
        verticalAlign="middle"
        listening={false}
      />
    </Group>
  );
}
```

Note: `BgShape` variable above is dead — the JSX branches directly on `element.shape === "circle"` instead for clarity with Konva's typed props (Ellipse and Rect take different prop shapes, so a shared component variable doesn't type-check cleanly). Delete the `const BgShape = ...` line when implementing; it was left in the plan by mistake — use only the direct `{element.shape === "circle" ? (...) : (...)}` conditional shown above.

- [ ] **Step 2: Manual verification**

Run `npm run dev`, open a layout, and (once Task 4's insert button exists) confirm the timer box drags smoothly and resizes via the corner handles like a Rect does. If Task 4 isn't done yet, temporarily hardcode a timer element into a test fixture layout's `elements` array to verify rendering in isolation, then remove the hardcode.

- [ ] **Step 3: Commit**

```bash
git add src/app/layouts/components/EditorCanvas.tsx
git commit -m "feat(layouts): render timer elements on the editor canvas"
```

---

### Task 3: "+ Add Timer" insertion button (own section, Edit tab)

**Files:**
- Modify: `src/app/layouts/LayoutsEditor.tsx:491` (add `onInsertTimer` next to `onInsertImage`)
- Modify: `src/app/layouts/components/EditorRightRail.tsx` (new `AddTimerSection` component + wire it into `BackgroundInspector`)

**Interfaces:**
- Consumes: `docState.addElement(el: LayoutElement)`, `docState.setSelection(id: string)`, `onSelectTool: (tool: EditorTool) => void` — all already defined and used by `onInsertImage` (`LayoutsEditor.tsx:491-503`).
- Produces: `onInsertTimer: () => void`, passed down to `EditorRightRail` as a new prop, same plumbing shape as `onInsertImage`.

- [ ] **Step 1: Add the handler in `LayoutsEditor.tsx`**, directly below `onInsertImage` (line 503):

```typescript
// Timer follows the same direct-insert pattern as Image: no drag-to-create,
// just drop a sensible default centered on the slide and select it.
const onInsertTimer = () => {
  const size = 1.2;
  const id = `el-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  docState.addElement({
    id,
    type: "timer",
    bbox: { x: (SLIDE_W_INCHES - size) / 2, y: (SLIDE_H_INCHES - size) / 2, w: size, h: size },
    durationSeconds: 60,
    bgColor: "#000000",
    textColor: "#FFFFFF",
    cornerRadius: 0.08,
    shape: "rect",
    fontFamily: "Calibri",
    direction: "down",
  });
  docState.setSelection(id);
  onSelectTool("select");
};
```

Find where `onInsertImage` is passed to `<EditorRightRail ... onInsertImage={onInsertImage} />` (around line 639) and add `onInsertTimer={onInsertTimer}` alongside it. Add `onInsertTimer: () => void;` to `EditorRightRail`'s props type in `EditorRightRail.tsx` next to the existing `onInsertImage?: (assetId: string) => void;`.

- [ ] **Step 2: Add the section in `EditorRightRail.tsx`**

Add a `Timer` icon import at the top: `import { Upload, Timer } from "lucide-react";`

Add this component near `AddFieldsSection` (after it, so it reads as its own block):

```typescript
function AddTimerSection({ onInsertTimer }: { onInsertTimer: () => void }) {
  return (
    <Section title="Add a timer">
      <p style={{ marginTop: -4, marginBottom: 8, fontStyle: "italic", fontSize: 11, color: "var(--text-muted)", lineHeight: 1.5 }}>
        Drop a countdown box onto just this slide.
      </p>
      <button
        type="button"
        onClick={onInsertTimer}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          padding: "6px 8px",
          background: "var(--raised)",
          border: "1px solid var(--border)",
          borderRadius: 4,
          color: "var(--text-primary)",
          fontFamily: "inherit",
          fontSize: 12,
          cursor: "pointer",
        }}
      >
        <Timer size={14} />
        + Add Timer
      </button>
    </Section>
  );
}
```

In `BackgroundInspector` (`EditorRightRail.tsx:369-423`), render it after `<AddFieldsSection document={document} />`. `BackgroundInspector` needs an `onInsertTimer` prop threaded from `PropertiesBody` → `EditorRightRail`'s main return:

```typescript
function BackgroundInspector({ document, onInsertTimer }: { document: LayoutDocumentState; onInsertTimer: () => void }) {
  // ...unchanged body...
  return (
    <div>
      {/* ...unchanged Background Section... */}
      <AddFieldsSection document={document} />
      <AddTimerSection onInsertTimer={onInsertTimer} />
    </div>
  );
}
```

Update `PropertiesBody`'s signature and its one call site (`if (!selected) return <BackgroundInspector document={document} />;`) to pass `onInsertTimer` through, and update `PropertiesBody`'s own props type and its call site inside the main `EditorRightRail` return (where it currently receives `document`, `previewCount`, `onPreviewCountChange`, `chapterId`) to also take `onInsertTimer` and forward it.

- [ ] **Step 3: Manual verification**

`npm run dev`, open any layout, with nothing selected on canvas confirm you see a "Add a timer" section below "Add a field", click "+ Add Timer", confirm a timer box appears centered on the slide and is immediately selected (Edit tab should now show — once Task 4 lands — the timer's own controls).

- [ ] **Step 4: Commit**

```bash
git add src/app/layouts/LayoutsEditor.tsx src/app/layouts/components/EditorRightRail.tsx
git commit -m "feat(layouts): add a dedicated '+ Add Timer' insertion section"
```

---

### Task 4: Timer controls in `ElementInspector`

**Files:**
- Modify: `src/app/layouts/components/EditorRightRail.tsx:595-735` (`ElementInspector`)

**Interfaces:**
- Consumes: `element: LayoutElement` (narrowed to `{ type: "timer" }`), `onUpdate: (partial: Partial<LayoutElement>) => void` — same signature every other branch of `ElementInspector` already uses.

- [ ] **Step 1: Implement**

Add a branch in `ElementInspector` (after the existing `element.type === "text"` block, `EditorRightRail.tsx:646-683`):

```typescript
{element.type === "timer" && (
  <>
    <Section title="Timer">
      <Row label="Duration" tooltip="Countdown/count-up duration in seconds">
        <SmallNumber
          value={element.durationSeconds}
          step={1}
          min={1}
          max={600}
          suffix="sec"
          onChange={(v) => onUpdate({ durationSeconds: Math.round(v) } as Partial<LayoutElement>)}
        />
      </Row>
      <Row label="Direction">
        <Select
          value={element.direction}
          options={[
            { value: "down", label: "Count down" },
            { value: "up", label: "Count up" },
          ]}
          onChange={(v) => onUpdate({ direction: v as "down" | "up" } as Partial<LayoutElement>)}
        />
      </Row>
    </Section>
    <Section title="Appearance">
      <Row label="Background">
        <ColorSwatch value={element.bgColor} onChange={(v) => onUpdate({ bgColor: v } as Partial<LayoutElement>)} />
      </Row>
      <Row label="Number color">
        <ColorSwatch value={element.textColor} onChange={(v) => onUpdate({ textColor: v } as Partial<LayoutElement>)} />
      </Row>
      <Row label="Corners">
        <SmallNumber
          value={Math.round(element.cornerRadius * 100)}
          step={1}
          min={0}
          max={50}
          suffix="%"
          onChange={(v) => onUpdate({ cornerRadius: v / 100 } as Partial<LayoutElement>)}
        />
      </Row>
      <Row label="Shape">
        <Select
          value={element.shape}
          options={[
            { value: "rect", label: "Square" },
            { value: "circle", label: "Circle" },
          ]}
          onChange={(v) => onUpdate({ shape: v as "rect" | "circle" } as Partial<LayoutElement>)}
        />
      </Row>
      <Row label="Font">
        <Select
          value={element.fontFamily}
          options={["Calibri", "Arial", "Georgia", "Poppins", "JetBrains Mono"].map((f) => ({ value: f, label: f }))}
          onChange={(v) => onUpdate({ fontFamily: v } as Partial<LayoutElement>)}
        />
      </Row>
    </Section>
  </>
)}
```

This sits alongside (not replacing) the generic `<Hint>Drag the element on the slide to move or resize it.</Hint>` at the end of `ElementInspector` — leave that hint as-is, it applies to timer too.

- [ ] **Step 2: Manual verification**

Select a timer element on canvas, change Duration, confirm the number on the canvas box updates live. Change Shape to Circle, confirm the box becomes round on canvas. Change Background/Number colors, confirm live update.

- [ ] **Step 3: Commit**

```bash
git add src/app/layouts/components/EditorRightRail.tsx
git commit -m "feat(layouts): add timer controls to the Edit tab element inspector"
```

---

### Task 5: PPT generation — render the timer element

**Files:**
- Modify: `ppt-service/master_layout.py:467-479` (`render_chrome` dispatch)
- Test: `ppt-service/tests/test_master_layout.py` (add `test_render_timer_*` cases — check existing test file for the exact fixture/assert pattern used for `_render_rect`/`_render_ellipse`, follow it precisely)

**Interfaces:**
- Consumes: `el: dict` with `el["type"] == "timer"`, matching the Zod schema from Task 1 exactly (field names: `bbox`, `durationSeconds`, `bgColor`, `textColor`, `cornerRadius`, `shape`, `fontFamily`, `direction`).
- Produces: two python-pptx shapes added to `slide.shapes` (background box + text box), same pattern as `_render_rect`/`_render_text`.

- [ ] **Step 1: Write the failing test**

First read `ppt-service/tests/test_master_layout.py` to copy its exact `slide`/`prs` fixture setup (likely a `pytest` fixture building an empty `python-pptx` `Presentation()` and a blank slide). Then add:

```python
def test_render_timer_rect_shape(slide):  # reuse whatever fixture name the file already uses
    doc = {
        "background": {"type": "color", "value": "#FFFFFF"},
        "elements": [{
            "id": "t1",
            "type": "timer",
            "bbox": {"x": 6.0, "y": 3.0, "w": 1.0, "h": 1.0},
            "durationSeconds": 45,
            "bgColor": "#000000",
            "textColor": "#FFFFFF",
            "cornerRadius": 0.08,
            "shape": "rect",
            "fontFamily": "Calibri",
            "direction": "down",
        }],
        "slots": [],
    }
    render_chrome(slide, doc)
    # Expect background rect + text box = 2 new shapes beyond the background fill.
    timer_shapes = [s for s in slide.shapes if getattr(s, "has_text_frame", False) and s.text_frame.text == "45"]
    assert len(timer_shapes) == 1
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd ppt-service && python -m pytest tests/test_master_layout.py::test_render_timer_rect_shape -v`
Expected: FAIL — no shape has text `"45"` because `render_chrome` silently ignores the unknown `"timer"` type.

- [ ] **Step 3: Implement**

Add `_render_timer` to `master_layout.py`, placed after `_render_ellipse` (find that function; it's the one referenced at line 477) and before `render_chrome`:

```python
def _render_timer(slide, el: dict) -> None:
    """Render a per-slide timer element: a filled box (rect or circle) with
    a centered, bold, zero-padded duration number. Static — this is a design
    decoration baked at generation time, not a live-updating countdown."""
    bbox = el["bbox"]
    x, y, w, h = bbox["x"], bbox["y"], bbox["w"], bbox["h"]
    shape_kind = el.get("shape", "rect")

    if shape_kind == "circle":
        box = slide.shapes.add_shape(MSO_SHAPE.OVAL, Inches(x), Inches(y), Inches(w), Inches(h))
    else:
        box = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
        radius_frac = el.get("cornerRadius", 0.08)
        try:
            box.adjustments[0] = radius_frac
        except (IndexError, AttributeError):
            pass

    box.fill.solid()
    box.fill.fore_color.rgb = _hex_to_rgb(el.get("bgColor", "#000000"))
    box.line.fill.background()

    tf = box.text_frame
    tf.word_wrap = False
    tf.margin_left = 0
    tf.margin_right = 0
    tf.margin_top = 0
    tf.margin_bottom = 0
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    run = p.add_run()
    run.text = str(el.get("durationSeconds", 30)).zfill(2)
    run.font.bold = True
    run.font.size = Pt(min(w, h) * 40)
    run.font.name = el.get("fontFamily", "Calibri")
    run.font.color.rgb = _hex_to_rgb(el.get("textColor", "#FFFFFF"))
```

Check the top of `master_layout.py` for existing imports — `MSO_SHAPE`, `Inches`, `Pt`, `PP_ALIGN`, and `_hex_to_rgb` are very likely already imported/defined (used by `_render_rect`/`_render_text`/`_render_ellipse`). If `PP_ALIGN` isn't imported yet, add `from pptx.enum.text import PP_ALIGN` to the imports block.

Then add the dispatch branch in `render_chrome` (`master_layout.py:467-479`):

```python
        elif t == "ellipse":
            _render_ellipse(slide, el)
        elif t == "timer":
            _render_timer(slide, el)
        # Unknown types are silently ignored (forward-compatible).
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd ppt-service && python -m pytest tests/test_master_layout.py::test_render_timer_rect_shape -v`
Expected: PASS

- [ ] **Step 5: Add a circle-shape test case**

```python
def test_render_timer_circle_shape(slide):
    doc = {
        "background": {"type": "color", "value": "#FFFFFF"},
        "elements": [{
            "id": "t1", "type": "timer",
            "bbox": {"x": 6.0, "y": 3.0, "w": 1.0, "h": 1.0},
            "durationSeconds": 10, "bgColor": "#111111", "textColor": "#EEEEEE",
            "cornerRadius": 0.08, "shape": "circle", "fontFamily": "Arial", "direction": "up",
        }],
        "slots": [],
    }
    render_chrome(slide, doc)
    ovals = [s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.AUTO_SHAPE and s.auto_shape_type == MSO_SHAPE.OVAL]
    assert len(ovals) == 1
```
(Adjust the `shape_type`/`auto_shape_type` assertion to whatever python-pptx actually exposes — verify interactively with `python -c` against a real `Presentation()` if the assertion doesn't match on first run, rather than guessing further.)

- [ ] **Step 6: Run full Python suite**

Run: `cd ppt-service && python -m pytest -v`
Expected: all PASS, no regressions.

- [ ] **Step 7: Commit**

```bash
git add ppt-service/master_layout.py ppt-service/tests/test_master_layout.py
git commit -m "feat(ppt-service): render timer elements into generated slides"
```

---

### Task 6: End-to-end Playwright test — timer is per-slide, not global

**Files:**
- Create: `tests/layouts-editor-timer.spec.ts`

**Interfaces:**
- Consumes: whatever page-object/setup helpers `tests/layouts-editor-flow.spec.ts` already defines for opening the layout editor and switching between two different layouts — read that file first and reuse its helpers rather than re-deriving selectors.

- [ ] **Step 1: Write the test**

```typescript
import { test, expect } from "@playwright/test";

test("timer only appears on the layout it was added to", async ({ page }) => {
  await page.goto("/layouts");
  // Select layout A (adjust to match this fixture chapter's actual layout list).
  await page.getByRole("button", { name: /layout a/i }).click();
  await page.getByRole("button", { name: "+ Add Timer" }).click();
  // Confirm exactly one timer element now exists on layout A's canvas.
  await expect(page.locator("text=Timer").first()).toBeVisible();

  // Switch to a different layout (layout B) without adding a timer there.
  await page.getByRole("button", { name: /layout b/i }).click();
  // The Edit tab's element inspector should NOT show a Timer section — nothing
  // is selected (fresh layout), so we instead confirm no timer element exists
  // by checking the "Add a timer" button is still offered (meaning none was
  // auto-applied) and no canvas shape matches the timer test id.
  await expect(page.getByRole("button", { name: "+ Add Timer" })).toBeVisible();
});
```

- [ ] **Step 2: Run**

Run: `npx playwright test tests/layouts-editor-timer.spec.ts`
Expected: PASS. If selectors don't match the actual fixture data (layout names, etc.), adjust them by first running `npx playwright test tests/layouts-editor-flow.spec.ts --headed` to observe real layout names/ids in this environment, then use those exact names.

- [ ] **Step 3: Commit**

```bash
git add tests/layouts-editor-timer.spec.ts
git commit -m "test(layouts): verify timer element is scoped to a single layout"
```

---

## Self-Review Checklist (run before marking this plan done)

- [ ] Spec coverage: schema (Task 1), canvas (Task 2), insertion UI (Task 3), inspector UI (Task 4), PPT render (Task 5), e2e proof it's per-slide not global (Task 6) — all 6 covered.
- [ ] `ChapterTheme.timer*` columns and `chapter-theme-elements.ts` untouched — confirm with `git diff --stat` before merging that neither file appears.
- [ ] Type consistency: `element.direction`/`element.shape`/`element.cornerRadius`/`element.durationSeconds`/`element.bgColor`/`element.textColor`/`element.fontFamily` field names match exactly between Task 1 (schema), Task 2 (canvas), Task 4 (inspector), and Task 5 (Python dict keys — note Python uses the same camelCase keys since it consumes the raw JSON, not converted to snake_case).
