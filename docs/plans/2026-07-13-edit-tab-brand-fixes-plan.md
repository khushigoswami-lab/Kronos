# Edit Tab Fixes + Brand Panel Bug Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "Preview text" box to template slots, declutter the Edit tab's unused Field-name control, fix three dead slot-level controls (italic, horizontal align, missing vertical align), replace two silent asset-missing failures with a visible on-slide placeholder, wire solid-color header/footer band fallbacks, implement the background Fit modes for real, and confirm the existing (currently non-functional) Colors-tab preset picker becomes live.

**Architecture:** No new subsystems. Targeted fixes across `src/lib/ppt/master-layout.ts` (slot schema), `src/app/layouts/components/EditorRightRail.tsx` (Edit tab), `src/app/layouts/components/EditorCanvas.tsx` (Konva slot/background renderers), `src/lib/ppt/chapter-theme-elements.ts` (canvas+export merge), `src/app/layouts/components/BrandOverlay.tsx` (interactive canvas overlay), and `ppt-service/master_layout.py` (Python renderer). Each task is independently testable and independently shippable. Design doc: `docs/plans/2026-07-13-edit-tab-brand-fixes-design.md`.

## Global Constraints

- Kronos's own chapter deliberately never receives any of this branding in its real generated deck (a separate, pre-existing, intentional exemption in `ppt-service/slide_templates.py`'s `is_kronos_chapter` check) — **do not touch that exemption**. Every fix in this plan must work correctly for every *other* chapter; Kronos is out of scope entirely.
- No PPTX-export wiring for slot-level font/alignment via `templates_person.py` — a separate, larger, pre-existing gap, out of scope for this plan.
- No per-meeting real content authoring (typing one real slide's actual final words) — a genuinely new, bigger feature requiring its own design, logged as a follow-up, not part of this plan.
- Undo/redo per-keystroke history noise — known minor papercut, not addressed here.
- Position/size numeric inputs in the Edit panel — not requested, not added.
- Follow the codebase's existing pattern of extracting pure, Konva-free helper functions for anything that needs a unit test (react-konva components render via `<canvas>`, which isn't meaningfully testable under jsdom — see `src/app/layouts/lib/brand-overlay-geometry.ts` for the established precedent).
- All hex-color zod fields in this codebase use `.max(9)` (supports `#RRGGBB` and `#RRGGBBAA`); string content fields use `.max(200)` (short labels) or `.max(500)` (longer text) — match these conventions for any new zod field.

---

### Task 1: "Preview text" field for Title/Subtitle/Body slots

**Files:**
- Modify: `src/lib/ppt/master-layout.ts:179-197` (titleSlotSchema, subtitleSlotSchema, bodySlotSchema)
- Modify: `src/app/layouts/components/EditorRightRail.tsx` (SlotInspector, ~line 682-697)
- Modify: `src/app/layouts/components/EditorCanvas.tsx:1109-1155` (MOCK_TEXT_BY_KIND, SlotMockText)
- Create: `src/app/layouts/lib/slot-render-helpers.ts`
- Test: `src/lib/ppt/__tests__/master-layout.test.ts`
- Test: `src/app/layouts/lib/__tests__/slot-render-helpers.test.ts`

**Interfaces:**
- Produces: `resolveSlotPreviewText(slot: { kind: "title" | "subtitle" | "body"; text?: string }): string` — the exact string `SlotMockText` should display. Consumed by Task 3 too (same file).

- [ ] **Step 1: Write the failing schema test**

Add to `src/lib/ppt/__tests__/master-layout.test.ts` (after the existing `"validates a photo_grid slot with photoShape"` test, ~line 75):

```typescript
  it("accepts an optional text override on a title slot", () => {
    const doc = minimalDoc([
      {
        id: "s1",
        kind: "title",
        bbox: { x: 0.5, y: 0.35, w: 12.333, h: 0.9 },
        defaultFont: { family: "Calibri", size: 36, weight: 700, color: "#0F172A" },
        align: "center",
        text: "Welcome to Kronos",
      },
    ]);
    expect(masterLayoutDocumentSchema.safeParse(doc).success).toBe(true);
  });

  it("rejects a title slot text override longer than 500 characters", () => {
    const doc = minimalDoc([
      {
        id: "s1",
        kind: "title",
        bbox: { x: 0.5, y: 0.35, w: 12.333, h: 0.9 },
        defaultFont: { family: "Calibri", size: 36, weight: 700, color: "#0F172A" },
        align: "center",
        text: "x".repeat(501),
      },
    ]);
    expect(masterLayoutDocumentSchema.safeParse(doc).success).toBe(false);
  });
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/lib/ppt/__tests__/master-layout.test.ts -t "text override"`
Expected: FAIL — `text` is not a recognized key on the `title` slot schema, so zod strips it silently and the first test's `safeParse` still succeeds (zod objects strip unknown keys by default rather than reject them) — so instead the SECOND test (max length) is the one that must fail first, since without the field zod has nothing to reject and `success` would incorrectly be `true`. Confirm the second test fails with `expected true to be false` before proceeding — that's the correct failure signal here (a passing max-length test would mean nothing is validating it yet).

- [ ] **Step 3: Add the field to the three slot schemas**

In `src/lib/ppt/master-layout.ts`, add one line to each of `titleSlotSchema`, `subtitleSlotSchema`, and `bodySlotSchema` (lines 179-197):

```typescript
const titleSlotSchema = z.object({
  ...slotBase,
  kind: z.literal("title"),
  defaultFont: fontSpecSchema,
  align: hAlign,
  /** Optional sample text to preview font/color/alignment choices. Not real
   * exported content — the PPT generation pipeline fills slots with actual
   * per-meeting data at generation time (once that pipeline is wired up). */
  text: z.string().max(500).optional(),
});

const subtitleSlotSchema = z.object({
  ...slotBase,
  kind: z.literal("subtitle"),
  defaultFont: fontSpecSchema,
  align: hAlign,
  text: z.string().max(500).optional(),
});

const bodySlotSchema = z.object({
  ...slotBase,
  kind: z.literal("body"),
  defaultFont: fontSpecSchema.optional(),
  text: z.string().max(500).optional(),
});
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/lib/ppt/__tests__/master-layout.test.ts -t "text override"`
Expected: PASS (2 passed)

- [ ] **Step 5: Write the failing helper test**

Create `src/app/layouts/lib/__tests__/slot-render-helpers.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { resolveSlotPreviewText } from "../slot-render-helpers";

describe("resolveSlotPreviewText", () => {
  it("returns the slot's own text when set", () => {
    expect(resolveSlotPreviewText({ kind: "title", text: "Welcome to Kronos" })).toBe(
      "Welcome to Kronos",
    );
  });

  it("falls back to the mock string for the slot kind when text is unset", () => {
    expect(resolveSlotPreviewText({ kind: "title" })).toBe("Slide Title");
    expect(resolveSlotPreviewText({ kind: "subtitle" })).toBe("Subtitle copy goes here");
  });

  it("falls back to the mock string when text is an empty string", () => {
    expect(resolveSlotPreviewText({ kind: "title", text: "" })).toBe("Slide Title");
  });
});
```

- [ ] **Step 6: Run test to verify it fails**

Run: `npx vitest run src/app/layouts/lib/__tests__/slot-render-helpers.test.ts`
Expected: FAIL — `src/app/layouts/lib/slot-render-helpers.ts` doesn't exist yet.

- [ ] **Step 7: Create the helper module**

Create `src/app/layouts/lib/slot-render-helpers.ts`:

```typescript
const MOCK_TEXT_BY_KIND: Record<"title" | "subtitle" | "body", string> = {
  title: "Slide Title",
  subtitle: "Subtitle copy goes here",
  body:
    "Body text — fills with slide content at generation time. Admins set " +
    "default font, color, and alignment here.",
};

/** Resolves what SlotMockText should display: the admin's own preview-text
 * override when set, otherwise the generic per-kind mock string. This is
 * a preview-only string — it never reaches the real PPTX export, which
 * fills slots with actual per-meeting data at generation time. */
export function resolveSlotPreviewText(slot: {
  kind: "title" | "subtitle" | "body";
  text?: string;
}): string {
  return slot.text ? slot.text : MOCK_TEXT_BY_KIND[slot.kind];
}
```

- [ ] **Step 8: Run test to verify it passes**

Run: `npx vitest run src/app/layouts/lib/__tests__/slot-render-helpers.test.ts`
Expected: PASS (3 passed)

- [ ] **Step 9: Wire the helper into SlotMockText**

In `src/app/layouts/components/EditorCanvas.tsx`, delete the local `MOCK_TEXT_BY_KIND` constant (lines 1109-1115) and import the helper instead. Add to the existing import block near the top of the file (wherever other `../lib/*` imports live, e.g. next to the `seed-assets`/`assets-context` imports):

```typescript
import { resolveSlotPreviewText } from "../lib/slot-render-helpers";
```

Then change `SlotMockText` (around line 1128) from:

```typescript
  const text = MOCK_TEXT_BY_KIND[slot.kind];
```

to:

```typescript
  const text = resolveSlotPreviewText(slot);
```

- [ ] **Step 10: Add the "Preview text" box to SlotInspector**

In `src/app/layouts/components/EditorRightRail.tsx`, inside `SlotInspector` (the function starting ~line 555), add a new block immediately before the existing `<Section title={friendlyTitle}>` block that renders the Field name row (~line 586), gated to the three slot kinds that support it:

```typescript
      {(slot.kind === "title" || slot.kind === "subtitle" || slot.kind === "body") && (
        <Section title="Preview text">
          <TextArea
            value={(slot as { text?: string }).text ?? ""}
            onChange={(text) => onUpdate({ text: text || undefined } as Partial<LayoutSlot>)}
            placeholder="Sample text to preview your styling"
          />
          <p
            style={{
              marginTop: 4,
              marginBottom: 0,
              fontSize: 10,
              fontStyle: "italic",
              color: "var(--text-muted)",
              lineHeight: 1.4,
            }}
          >
            Sample text only — the real title is filled in automatically when
            slides are generated.
          </p>
        </Section>
      )}

```

Add the `TextArea` primitive alongside the existing `TextInput` primitive (after `TextInput`'s definition, ~line 931):

```typescript
function TextArea({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      rows={3}
      style={{ ...inputStyle, width: "100%", resize: "vertical", fontFamily: "inherit" }}
    />
  );
}
```

- [ ] **Step 11: Run the full targeted test files**

Run: `npx vitest run src/lib/ppt/__tests__/master-layout.test.ts src/app/layouts/lib/__tests__/slot-render-helpers.test.ts`
Expected: all PASS

- [ ] **Step 12: Type-check**

Run: `npx tsc --noEmit`
Expected: clean

- [ ] **Step 13: Commit**

```bash
git add src/lib/ppt/master-layout.ts src/app/layouts/components/EditorRightRail.tsx src/app/layouts/components/EditorCanvas.tsx src/app/layouts/lib/slot-render-helpers.ts src/lib/ppt/__tests__/master-layout.test.ts src/app/layouts/lib/__tests__/slot-render-helpers.test.ts
git commit -m "feat(layouts): add Preview text box for Title/Subtitle/Body slots"
```

---

### Task 2: Relocate Field name into a collapsed "Advanced" section

**Files:**
- Modify: `src/app/layouts/components/EditorRightRail.tsx` (SlotInspector, ~lines 584-629)

**Interfaces:**
- Consumes: Task 1's new "Preview text" `<Section>` (this task moves the Field name section to render immediately after it).

- [ ] **Step 1: Move the Field name block below Preview text, inside a closed `<details>`**

This is a JSX reorganization with no new logic — no test needed beyond confirming the app still compiles and the existing Field name behavior (already covered indirectly by any TEMPLATE_FIELDS-related tests, none of which touch this component) is unchanged. In `SlotInspector`, replace:

```typescript
      <Section title={friendlyTitle}>
        <Row label="Field name">
          <span style={{ display: "inline-flex", flexDirection: "column", gap: 4 }}>
            <Select
              value={isCustom ? "__custom__" : currentName}
              options={[
                { value: "", label: "(unnamed)" },
                ...fieldOptions.map((f) => ({
                  value: f.name,
                  label: `${f.label} — ${f.name}`,
                })),
                { value: "__custom__", label: "Custom…" },
              ]}
              onChange={(v) => {
                if (v === "__custom__") {
                  onUpdate({ name: currentName || "custom" } as Partial<LayoutSlot>);
                } else if (v === "") {
                  onUpdate({ name: undefined } as Partial<LayoutSlot>);
                } else {
                  onUpdate({ name: v } as Partial<LayoutSlot>);
                }
              }}
            />
            {isCustom ? (
              <TextInput
                value={currentName}
                onChange={(raw) => {
                  // Slugify on type so the UI never shows uppercase / spaces.
                  const slug = raw
                    .trim()
                    .toLowerCase()
                    .replace(/[^a-z0-9_]+/g, "_")
                    .replace(/^_+|_+$/g, "")
                    .slice(0, 64);
                  onUpdate({
                    name: slug || undefined,
                  } as Partial<LayoutSlot>);
                }}
                placeholder="e.g. company_name"
              />
            ) : null}
          </span>
        </Row>
      </Section>
```

with:

```typescript
      <div style={{ marginBottom: 8 }}>
        <span style={{ fontSize: 11, fontWeight: 600, color: "var(--text-primary)" }}>
          {friendlyTitle}
        </span>
      </div>

      <details style={{ marginBottom: 20 }}>
        <summary
          style={{
            cursor: "pointer",
            fontSize: 11,
            fontWeight: 600,
            color: "var(--text-secondary)",
            marginBottom: 8,
          }}
        >
          Advanced (data binding)
        </summary>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
          <Row label="Field name">
            <span style={{ display: "inline-flex", flexDirection: "column", gap: 4 }}>
              <Select
                value={isCustom ? "__custom__" : currentName}
                options={[
                  { value: "", label: "(unnamed)" },
                  ...fieldOptions.map((f) => ({
                    value: f.name,
                    label: `${f.label} — ${f.name}`,
                  })),
                  { value: "__custom__", label: "Custom…" },
                ]}
                onChange={(v) => {
                  if (v === "__custom__") {
                    onUpdate({ name: currentName || "custom" } as Partial<LayoutSlot>);
                  } else if (v === "") {
                    onUpdate({ name: undefined } as Partial<LayoutSlot>);
                  } else {
                    onUpdate({ name: v } as Partial<LayoutSlot>);
                  }
                }}
              />
              {isCustom ? (
                <TextInput
                  value={currentName}
                  onChange={(raw) => {
                    const slug = raw
                      .trim()
                      .toLowerCase()
                      .replace(/[^a-z0-9_]+/g, "_")
                      .replace(/^_+|_+$/g, "")
                      .slice(0, 64);
                    onUpdate({
                      name: slug || undefined,
                    } as Partial<LayoutSlot>);
                  }}
                  placeholder="e.g. company_name"
                />
              ) : null}
            </span>
          </Row>
        </div>
      </details>
```

Note: the old block's `<Section title={friendlyTitle}>` wrapper is replaced by a plain heading `<div>` since the slot-kind title now just labels the whole panel (matching how `ElementInspector`'s `<Section title={friendlyTitle}>` at the top of that function still works the same way — no change needed there).

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: clean

- [ ] **Step 3: Manual verification**

Run: `npm run dev`, open `/layouts`, select a Title slot. Confirm: "Preview text" box appears first, then a collapsed "Advanced (data binding)" section below it that expands to reveal the Field name dropdown, and selecting a field name still works exactly as before.

- [ ] **Step 4: Commit**

```bash
git add src/app/layouts/components/EditorRightRail.tsx
git commit -m "refactor(layouts): move Field name into a collapsed Advanced section"
```

---

### Task 3: Fix dead slot Italic + Horizontal align; add slot Vertical align

**Files:**
- Modify: `src/app/layouts/lib/slot-render-helpers.ts` (from Task 1)
- Modify: `src/app/layouts/components/EditorCanvas.tsx` (SlotMockText ~1117-1155, PerPhotoNameMock ~1005-1081)
- Modify: `src/lib/ppt/master-layout.ts` (add `verticalAlign` to titleSlotSchema/subtitleSlotSchema/namesSlotSchema)
- Modify: `src/app/layouts/components/EditorRightRail.tsx` (SlotInspector Alignment section, ~lines 699-715)
- Test: `src/app/layouts/lib/__tests__/slot-render-helpers.test.ts`
- Test: `src/lib/ppt/__tests__/master-layout.test.ts`

**Interfaces:**
- Consumes: `resolveSlotPreviewText` from Task 1 (same file gains two more exports).
- Produces: `resolveSlotFontStyle(font: { italic?: boolean; weight: number }): string` and `resolveSlotVerticalAlign(slot: { verticalAlign?: "top" | "middle" | "bottom" }, kind: "title" | "subtitle" | "body"): "top" | "middle" | "bottom"` — consumed by `SlotMockText`.

- [ ] **Step 1: Write the failing helper tests**

Add to `src/app/layouts/lib/__tests__/slot-render-helpers.test.ts`:

```typescript
import { resolveSlotFontStyle, resolveSlotVerticalAlign } from "../slot-render-helpers";

describe("resolveSlotFontStyle", () => {
  it("returns 'normal' for non-bold, non-italic", () => {
    expect(resolveSlotFontStyle({ weight: 400 })).toBe("normal");
  });

  it("returns 'bold' for weight >= 600, not italic", () => {
    expect(resolveSlotFontStyle({ weight: 700 })).toBe("bold");
  });

  it("returns 'italic' for italic, weight < 600", () => {
    expect(resolveSlotFontStyle({ weight: 400, italic: true })).toBe("italic");
  });

  it("returns 'italic bold' for italic + weight >= 600", () => {
    expect(resolveSlotFontStyle({ weight: 700, italic: true })).toBe("italic bold");
  });
});

describe("resolveSlotVerticalAlign", () => {
  it("returns the slot's own verticalAlign when set", () => {
    expect(resolveSlotVerticalAlign({ verticalAlign: "bottom" }, "title")).toBe("bottom");
  });

  it("defaults body to 'top' when unset", () => {
    expect(resolveSlotVerticalAlign({}, "body")).toBe("top");
  });

  it("defaults title/subtitle to 'middle' when unset", () => {
    expect(resolveSlotVerticalAlign({}, "title")).toBe("middle");
    expect(resolveSlotVerticalAlign({}, "subtitle")).toBe("middle");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/app/layouts/lib/__tests__/slot-render-helpers.test.ts`
Expected: FAIL — `resolveSlotFontStyle`/`resolveSlotVerticalAlign` don't exist yet.

- [ ] **Step 3: Add the two helpers**

Append to `src/app/layouts/lib/slot-render-helpers.ts`:

```typescript
/** Konva `fontStyle` string from a font spec's weight + italic flag.
 * Mirrors ElementShape's existing element-level logic so slots and plain
 * text elements behave identically once wired to the same renderer prop. */
export function resolveSlotFontStyle(font: { weight: number; italic?: boolean }): string {
  const bold = font.weight >= 600;
  if (font.italic && bold) return "italic bold";
  if (font.italic) return "italic";
  if (bold) return "bold";
  return "normal";
}

const DEFAULT_VERTICAL_ALIGN: Record<"title" | "subtitle" | "body", "top" | "middle" | "bottom"> = {
  title: "middle",
  subtitle: "middle",
  body: "top",
};

/** Resolves a slot's effective vertical alignment: the admin's own choice
 * when set, otherwise a sensible per-kind default (matching the hardcoded
 * defaults SlotMockText used before this field existed). */
export function resolveSlotVerticalAlign(
  slot: { verticalAlign?: "top" | "middle" | "bottom" },
  kind: "title" | "subtitle" | "body",
): "top" | "middle" | "bottom" {
  return slot.verticalAlign ?? DEFAULT_VERTICAL_ALIGN[kind];
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/app/layouts/lib/__tests__/slot-render-helpers.test.ts`
Expected: PASS (10 passed — 3 from Task 1 + 7 new)

- [ ] **Step 5: Write the failing schema test for verticalAlign**

Add to `src/lib/ppt/__tests__/master-layout.test.ts`:

```typescript
  it("accepts an optional verticalAlign on a title slot", () => {
    const doc = minimalDoc([
      {
        id: "s1",
        kind: "title",
        bbox: { x: 0.5, y: 0.35, w: 12.333, h: 0.9 },
        defaultFont: { family: "Calibri", size: 36, weight: 700, color: "#0F172A" },
        align: "center",
        verticalAlign: "bottom",
      },
    ]);
    expect(masterLayoutDocumentSchema.safeParse(doc).success).toBe(true);
  });
```

- [ ] **Step 6: Run test to verify it fails**

Run: `npx vitest run src/lib/ppt/__tests__/master-layout.test.ts -t "verticalAlign"`
Expected: this test alone can't distinguish stripped-vs-rejected the same way the Task 1 max-length test could (there's no length limit to violate). Instead, verify by asserting the *parsed* value round-trips: change the test to also assert `(result.success && result.data.slots[0] as { verticalAlign?: string }).verticalAlign === "bottom"` and confirm THAT assertion fails first (the field is silently stripped without the schema change) — run: `npx vitest run src/lib/ppt/__tests__/master-layout.test.ts -t "verticalAlign"` and expect a failure on the round-trip assertion, not a `safeParse` rejection.

Update the test to:

```typescript
  it("accepts an optional verticalAlign on a title slot and round-trips it", () => {
    const doc = minimalDoc([
      {
        id: "s1",
        kind: "title",
        bbox: { x: 0.5, y: 0.35, w: 12.333, h: 0.9 },
        defaultFont: { family: "Calibri", size: 36, weight: 700, color: "#0F172A" },
        align: "center",
        verticalAlign: "bottom",
      },
    ]);
    const result = masterLayoutDocumentSchema.safeParse(doc);
    expect(result.success).toBe(true);
    if (result.success) {
      const slot = result.data.slots[0] as { verticalAlign?: string };
      expect(slot.verticalAlign).toBe("bottom");
    }
  });
```

- [ ] **Step 7: Add `verticalAlign` to the three slot schemas**

In `src/lib/ppt/master-layout.ts`, add to `titleSlotSchema`, `subtitleSlotSchema` (both use `align: hAlign`):

```typescript
  align: hAlign,
  verticalAlign: vAlign.optional(),
```

`namesSlotSchema` also gets `verticalAlign: vAlign.optional()` added the same way (for consistency — the Alignment section in Task 3 Step 9 below covers title/subtitle/names identically, matching the existing Horizontal-align gating).

- [ ] **Step 8: Run tests to verify they pass**

Run: `npx vitest run src/lib/ppt/__tests__/master-layout.test.ts`
Expected: all PASS

- [ ] **Step 9: Wire italic + horizontal align + vertical align into SlotMockText**

In `src/app/layouts/components/EditorCanvas.tsx`, update the import from Task 1's helper module to include the two new functions:

```typescript
import {
  resolveSlotPreviewText,
  resolveSlotFontStyle,
  resolveSlotVerticalAlign,
} from "../lib/slot-render-helpers";
```

In `SlotMockText`, change:

```typescript
      fontStyle={font.weight >= 600 ? "bold" : "normal"}
      fill={font.color}
      align={slot.kind === "body" ? "left" : "center"}
      verticalAlign={slot.kind === "body" ? "top" : "middle"}
```

to:

```typescript
      fontStyle={resolveSlotFontStyle(font)}
      fill={font.color}
      align={(slot as { align?: "left" | "center" | "right" }).align ?? (slot.kind === "body" ? "left" : "center")}
      verticalAlign={resolveSlotVerticalAlign(slot, slot.kind)}
```

(`body` slots have no `align` field per the schema — `bodySlotSchema` intentionally omits it — so the `??` fallback keeps `body` always left-aligned, matching the existing, correct asymmetry noted in the design doc.)

- [ ] **Step 10: Add the Vertical alignment control to SlotInspector**

In `src/app/layouts/components/EditorRightRail.tsx`, the existing Alignment section (~lines 699-715) currently only renders Horizontal. Replace:

```typescript
      {slot.kind === "title" || slot.kind === "subtitle" || slot.kind === "names" ? (
        <Section title="Alignment">
          <Row label="Horizontal">
            <Select
              value={(slot as { align?: "left" | "center" | "right" }).align ?? "left"}
              options={[
                { value: "left", label: "Left" },
                { value: "center", label: "Center" },
                { value: "right", label: "Right" },
              ]}
              onChange={(v) =>
                onUpdate({ align: v as "left" | "center" | "right" } as Partial<LayoutSlot>)
              }
            />
          </Row>
        </Section>
      ) : null}
```

with:

```typescript
      {slot.kind === "title" || slot.kind === "subtitle" || slot.kind === "names" ? (
        <Section title="Alignment">
          <Row label="Horizontal">
            <Select
              value={(slot as { align?: "left" | "center" | "right" }).align ?? "left"}
              options={[
                { value: "left", label: "Left" },
                { value: "center", label: "Center" },
                { value: "right", label: "Right" },
              ]}
              onChange={(v) =>
                onUpdate({ align: v as "left" | "center" | "right" } as Partial<LayoutSlot>)
              }
            />
          </Row>
          <Row label="Vertical">
            <Select
              value={(slot as { verticalAlign?: "top" | "middle" | "bottom" }).verticalAlign ?? "middle"}
              options={[
                { value: "top", label: "Top" },
                { value: "middle", label: "Middle" },
                { value: "bottom", label: "Bottom" },
              ]}
              onChange={(v) =>
                onUpdate({
                  verticalAlign: v as "top" | "middle" | "bottom",
                } as Partial<LayoutSlot>)
              }
            />
          </Row>
        </Section>
      ) : null}
```

- [ ] **Step 11: Wire the same italic/align fix into `PerPhotoNameMock` (names slots)**

`names` slots also show Italic (via the shared `FontEditor`) and Horizontal alignment controls in `SlotInspector` (`slot.kind === "names"` is included in both gates), but `PerPhotoNameMock` hardcodes `fontStyle="bold"` and `align="center"` for both its name and role/company `<Text>` elements, ignoring the slot's own settings. Fix it the same way:

In `src/app/layouts/components/EditorCanvas.tsx`, add an `align` prop to `PerPhotoNameMock`'s props type and thread it from the slot at its call site (~line 946):

```typescript
            {namesFont ? (
              <PerPhotoNameMock
                photoX={px}
                photoY={py}
                photoW={pw}
                photoH={ph}
                index={i}
                count={safeCount}
                font={namesFont}
                align={(slot as { align?: "left" | "center" | "right" }).align ?? "center"}
                pxPerInch={pxPerInch}
              />
            ) : null}
```

In `PerPhotoNameMock`'s own signature, add `align: "left" | "center" | "right";` to its props type, then change both `<Text>` elements' hardcoded values:

```typescript
        fontStyle="bold"
        fill={font.color}
        align="center"
```

to (name `<Text>`):

```typescript
        fontStyle={resolveSlotFontStyle(font)}
        fill={font.color}
        align={align}
```

and the second (role/company) `<Text>`'s `align="center"` to `align={align}` as well (its `fontStyle` prop is currently unset/default, so no italic change needed there — it inherits normal weight already via no `fontStyle` prop, which is intentionally lighter than the name line).

- [ ] **Step 12: Type-check and lint**

Run: `npx tsc --noEmit` — expect clean.
Run: `npx eslint src/app/layouts/components/EditorCanvas.tsx src/app/layouts/components/EditorRightRail.tsx src/app/layouts/lib/slot-render-helpers.ts` — expect no new errors.

- [ ] **Step 13: Manual verification**

Run: `npm run dev`, open `/layouts`, select a Title slot, check Italic — confirm the canvas mock text now renders in italic. Change Horizontal alignment — confirm the mock text moves. Change Vertical alignment to Bottom — confirm it drops to the bottom of the slot's bbox. Repeat Italic + Horizontal alignment checks on a `names` slot — confirm the per-photo sample names also respond.

- [ ] **Step 14: Commit**

```bash
git add src/app/layouts/lib/slot-render-helpers.ts src/app/layouts/lib/__tests__/slot-render-helpers.test.ts src/app/layouts/components/EditorCanvas.tsx src/app/layouts/components/EditorRightRail.tsx src/lib/ppt/master-layout.ts src/lib/ppt/__tests__/master-layout.test.ts
git commit -m "fix(layouts): wire slot italic/align/verticalAlign into the live canvas preview"
```

---

### Task 4: Visible placeholder instead of silent skip for missing image assets

**Files:**
- Modify: `ppt-service/master_layout.py` (`_render_image`, `_render_background`)
- Test: `ppt-service/tests/test_master_layout.py`

**Interfaces:**
- Produces: `_render_image`/`_render_background` now draw a light dashed placeholder rectangle with an "Image not found" label in place of a silently-skipped element. No new function signatures — same call sites, same parameters.

- [ ] **Step 1: Update the existing test's expectation (it currently asserts the OLD silent-skip behavior)**

In `ppt-service/tests/test_master_layout.py`, `test_render_chrome_image_with_missing_asset_skips_silently` (line 242-266) currently asserts `len(slide.shapes) == 1` (background only, image silently dropped). Rename and update it:

```python
def test_render_chrome_image_with_missing_asset_draws_placeholder():
    """An assetId not present in the lookup renders a visible placeholder
    instead of silently vanishing -- so admins notice a missing upload
    instead of an inexplicably blank slide."""
    prs = Presentation()
    prs.slide_width = Emu(int(13.333 * 914400))
    prs.slide_height = Emu(int(7.5 * 914400))
    slide = prs.slides.add_slide(prs.slide_layouts[6])

    doc = {
        "version": 1,
        "size": {"w": 13.333, "h": 7.5, "unit": "in"},
        "background": {"type": "color", "value": "#FFFFFF"},
        "elements": [
            {
                "id": "img1",
                "type": "image",
                "bbox": {"x": 0, "y": 0, "w": 1, "h": 1},
                "assetId": "missing-asset-id",
            },
        ],
        "slots": [],
    }
    render_chrome(slide, doc, asset_lookup={})

    # Background rect + placeholder rect + placeholder label textbox = 3
    assert len(slide.shapes) == 3
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest ppt-service/tests/test_master_layout.py -k placeholder -v`
Expected: FAIL — `assert 1 == 3` (current code still silently skips).

- [ ] **Step 3: Add a placeholder-drawing helper and wire it into `_render_image`**

In `ppt-service/master_layout.py`, add a new helper function right before `_render_image` (after `_render_line`'s sibling functions, keeping the file's existing top-to-bottom ordering — insert immediately above `_render_image` at line 285):

```python
def _render_missing_asset_placeholder(slide, bbox: dict) -> None:
    """Draws a visible placeholder in place of an element whose image asset
    couldn't be resolved -- so a missing/stale upload produces a visibly
    broken slide instead of a silently blank one. Used by both _render_image
    and _render_background.
    """
    box = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE,
        left=Inches(bbox["x"]),
        top=Inches(bbox["y"]),
        width=Inches(bbox["w"]),
        height=Inches(bbox["h"]),
    )
    box.fill.solid()
    box.fill.fore_color.rgb = RGBColor(0xF3, 0xF4, 0xF6)
    box.line.color.rgb = RGBColor(0xEF, 0x44, 0x44)
    box.line.width = Pt(1.5)
    box.line.dash_style = 4  # MSO_LINE_DASH_STYLE.DASH

    label_h = min(0.3, bbox["h"])
    label = slide.shapes.add_textbox(
        left=Inches(bbox["x"]),
        top=Inches(bbox["y"] + (bbox["h"] - label_h) / 2),
        width=Inches(bbox["w"]),
        height=Inches(label_h),
    )
    tf = label.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = "Image not found"
    p.alignment = PP_ALIGN.CENTER
    p.font.size = Pt(max(8, min(14, bbox["h"] * 20)))
    p.font.color.rgb = RGBColor(0xB9, 0x1C, 0x1C)
```

Then change `_render_image` (currently):

```python
def _render_image(slide, el: dict, asset_lookup: Dict[str, str]) -> None:
    bbox = el["bbox"]
    asset_id = el["assetId"]
    path = asset_lookup.get(asset_id)
    if not path or not os.path.exists(path):
        # Asset missing — skip silently in A1. The editor enforces presence
        # but we don't want the whole render to fail on a stale assetId.
        return
```

to:

```python
def _render_image(slide, el: dict, asset_lookup: Dict[str, str]) -> None:
    bbox = el["bbox"]
    asset_id = el["assetId"]
    path = asset_lookup.get(asset_id)
    if not path or not os.path.exists(path):
        # Asset missing (stale assetId, or an upload that hasn't finished
        # writing to disk yet) — draw a visible placeholder instead of
        # silently vanishing, so the failure is noticed instead of hidden.
        _render_missing_asset_placeholder(slide, bbox)
        return
```

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest ppt-service/tests/test_master_layout.py -k placeholder -v`
Expected: PASS

- [ ] **Step 5: Write the failing test for `_render_background`**

Add to `ppt-service/tests/test_master_layout.py`:

```python
def test_render_background_image_missing_asset_draws_placeholder():
    """A background image whose asset can't be resolved also gets a visible
    placeholder, not a silently blank slide background."""
    prs = Presentation()
    prs.slide_width = Emu(int(13.333 * 914400))
    prs.slide_height = Emu(int(7.5 * 914400))
    slide = prs.slides.add_slide(prs.slide_layouts[6])

    doc = {
        "version": 1,
        "size": {"w": 13.333, "h": 7.5, "unit": "in"},
        "background": {"type": "image", "assetId": "missing-bg", "fit": "cover"},
        "elements": [],
        "slots": [],
    }
    render_chrome(slide, doc, asset_lookup={})

    # Placeholder rect + placeholder label textbox = 2 (no separate
    # background rect drawn, since the color-background path is skipped
    # entirely for the image branch)
    assert len(slide.shapes) == 2
```

- [ ] **Step 6: Run test to verify it fails**

Run: `python -m pytest ppt-service/tests/test_master_layout.py -k background_image_missing -v`
Expected: FAIL — `assert 0 == 2` (current code returns with zero shapes drawn).

- [ ] **Step 7: Wire the placeholder into `_render_background`**

In `ppt-service/master_layout.py`, change the image branch of `_render_background` (currently):

```python
    elif bg["type"] == "image":
        path = asset_lookup.get(bg["assetId"])
        if not path or not os.path.exists(path):
            return
```

to:

```python
    elif bg["type"] == "image":
        path = asset_lookup.get(bg["assetId"])
        if not path or not os.path.exists(path):
            _render_missing_asset_placeholder(
                slide, {"x": 0, "y": 0, "w": SLIDE_W_IN_FALLBACK, "h": SLIDE_H_IN_FALLBACK}
            )
            return
```

`_render_background` doesn't otherwise know the slide's inch dimensions (it only has `slide.part.package.presentation_part.presentation.slide_width/height` in EMU) — add two module-level constants near the top of the file, right after the existing `REF_BODY_*` constants (~line 42):

```python
# Slide dimensions in inches — matches SLIDE_W_INCHES/SLIDE_H_INCHES in
# src/lib/ppt/master-layout.ts. Used by _render_background's placeholder
# path, which doesn't have a per-element bbox to draw into (unlike
# _render_image, which always has el["bbox"]).
SLIDE_W_IN_FALLBACK = 13.333
SLIDE_H_IN_FALLBACK = 7.5
```

- [ ] **Step 8: Run test to verify it passes**

Run: `python -m pytest ppt-service/tests/test_master_layout.py -k background_image_missing -v`
Expected: PASS

- [ ] **Step 9: Run the full Python test file**

Run: `python -m pytest ppt-service/tests/test_master_layout.py -v`
Expected: all PASS

- [ ] **Step 10: Commit**

```bash
git add ppt-service/master_layout.py ppt-service/tests/test_master_layout.py
git commit -m "fix(ppt-service): draw a visible placeholder instead of silently skipping missing image assets"
```

---

### Task 5: Solid-color header/footer band fallback

**Files:**
- Modify: `src/lib/ppt/chapter-theme-elements.ts:139-158`
- Modify: `src/app/layouts/components/BrandOverlay.tsx` (`BrandBandShape`, and its two call sites in `BrandOverlay`)
- Modify: `ppt-service/master_layout.py` (`render_chrome`'s rect dispatch already exists — no change needed there; verify only)
- Test: `src/lib/ppt/__tests__/chapter-theme-elements.test.ts`

**Interfaces:**
- Consumes: `theme.colorPrimary` / `theme.colorSecondary` (already present on `ChapterThemeBrandFields`? **No** — must be added, they're currently missing from that interface even though they exist on the Prisma model).
- Produces: `mergeChapterThemeIntoDocument` now pushes a `rect`-type element (instead of omitting the band entirely) when `headerEnabled`/`footerEnabled` is true but no asset is set.

- [ ] **Step 1: Add `colorPrimary`/`colorSecondary` to `ChapterThemeBrandFields`**

In `src/lib/ppt/chapter-theme-elements.ts`, add two fields to the `ChapterThemeBrandFields` interface (after `bgEnabled: boolean;`, ~line 32):

```typescript
  colorPrimary: string | null;
  colorSecondary: string | null;
```

- [ ] **Step 2: Write the failing tests**

Add to `src/lib/ppt/__tests__/chapter-theme-elements.test.ts`. First, add the two new fields to `baseTheme()`'s default object (after `bgOpacity: null,`, keeping the existing `colorPrimary`/`colorSecondary` lines already present there — they're already in the fixture from `@prisma/client`'s full `ChapterTheme` type, so no fixture change is needed, only new tests):

```typescript
  test("renders a solid-color header band when headerEnabled but no image is set", () => {
    const doc = defaultLayoutDocument();
    const theme = baseTheme({
      headerEnabled: true,
      headerAssetId: null,
      headerHeightIn: 0.8,
      colorPrimary: "#C41230",
    });
    const result = mergeChapterThemeIntoDocument(doc, theme, {});
    expect(result!.elements).toHaveLength(1);
    const el = result!.elements[0];
    expect(el.id).toBe("chapter-theme-header");
    expect(el.type).toBe("rect");
    if (el.type === "rect") {
      expect(el.bbox).toEqual({ x: 0, y: 0, w: SLIDE_W_INCHES, h: 0.8 });
      expect(el.fill).toEqual({ type: "solid", color: "#C41230" });
    }
  });

  test("falls back to the default header color when colorPrimary is unset", () => {
    const doc = defaultLayoutDocument();
    const theme = baseTheme({ headerEnabled: true, headerAssetId: null });
    const result = mergeChapterThemeIntoDocument(doc, theme, {});
    const el = result!.elements.find((e) => e.id === "chapter-theme-header");
    if (el?.type === "rect") {
      expect(el.fill).toEqual({ type: "solid", color: "#C41230" });
    }
  });

  test("renders a solid-color footer band when footerEnabled but no image is set", () => {
    const doc = defaultLayoutDocument();
    const theme = baseTheme({
      footerEnabled: true,
      footerAssetId: null,
      footerHeightIn: 0.5,
      colorSecondary: "#1A1A2E",
    });
    const result = mergeChapterThemeIntoDocument(doc, theme, {});
    const el = result!.elements.find((e) => e.id === "chapter-theme-footer");
    expect(el?.type).toBe("rect");
    if (el?.type === "rect") {
      expect(el.bbox).toEqual({ x: 0, y: 7.0, w: SLIDE_W_INCHES, h: 0.5 });
      expect(el.fill).toEqual({ type: "solid", color: "#1A1A2E" });
    }
  });

  test("still renders an image header band when headerAssetId is set", () => {
    const doc = defaultLayoutDocument();
    const theme = baseTheme({ headerEnabled: true, headerAssetId: "asset-header" });
    const result = mergeChapterThemeIntoDocument(doc, theme, {});
    const el = result!.elements.find((e) => e.id === "chapter-theme-header");
    expect(el?.type).toBe("image");
  });
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run src/lib/ppt/__tests__/chapter-theme-elements.test.ts -t "solid-color"`
Expected: FAIL — current code's `if (theme.headerEnabled && theme.headerAssetId)` guard means nothing is pushed at all when there's no asset, so `result!.elements` is empty (`toHaveLength(1)` fails).

- [ ] **Step 4: Change the merge logic**

In `src/lib/ppt/chapter-theme-elements.ts`, replace the header block:

```typescript
  if (theme.headerEnabled && theme.headerAssetId) {
    brandElements.push({
      id: "chapter-theme-header",
      type: "image",
      bbox: { x: 0, y: 0, w: SLIDE_W_INCHES, h: theme.headerHeightIn ?? DEFAULT_HEADER_HEIGHT_IN },
      assetId: theme.headerAssetId,
      ...(theme.headerOpacity != null ? { opacity: theme.headerOpacity } : {}),
    });
  }
```

with:

```typescript
  if (theme.headerEnabled) {
    const headerBbox = {
      x: 0,
      y: 0,
      w: SLIDE_W_INCHES,
      h: theme.headerHeightIn ?? DEFAULT_HEADER_HEIGHT_IN,
    };
    if (theme.headerAssetId) {
      brandElements.push({
        id: "chapter-theme-header",
        type: "image",
        bbox: headerBbox,
        assetId: theme.headerAssetId,
        ...(theme.headerOpacity != null ? { opacity: theme.headerOpacity } : {}),
      });
    } else {
      brandElements.push({
        id: "chapter-theme-header",
        type: "rect",
        bbox: headerBbox,
        fill: { type: "solid", color: theme.colorPrimary ?? "#C41230" },
        ...(theme.headerOpacity != null ? { opacity: theme.headerOpacity } : {}),
      });
    }
  }
```

And the footer block:

```typescript
  if (theme.footerEnabled && theme.footerAssetId) {
    const h = theme.footerHeightIn ?? DEFAULT_FOOTER_HEIGHT_IN;
    brandElements.push({
      id: "chapter-theme-footer",
      type: "image",
      bbox: { x: 0, y: SLIDE_H_INCHES - h, w: SLIDE_W_INCHES, h },
      assetId: theme.footerAssetId,
      ...(theme.footerOpacity != null ? { opacity: theme.footerOpacity } : {}),
    });
  }
```

with:

```typescript
  if (theme.footerEnabled) {
    const h = theme.footerHeightIn ?? DEFAULT_FOOTER_HEIGHT_IN;
    const footerBbox = { x: 0, y: SLIDE_H_INCHES - h, w: SLIDE_W_INCHES, h };
    if (theme.footerAssetId) {
      brandElements.push({
        id: "chapter-theme-footer",
        type: "image",
        bbox: footerBbox,
        assetId: theme.footerAssetId,
        ...(theme.footerOpacity != null ? { opacity: theme.footerOpacity } : {}),
      });
    } else {
      brandElements.push({
        id: "chapter-theme-footer",
        type: "rect",
        bbox: footerBbox,
        fill: { type: "solid", color: theme.colorSecondary ?? "#1A1A2E" },
        ...(theme.footerOpacity != null ? { opacity: theme.footerOpacity } : {}),
      });
    }
  }
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run src/lib/ppt/__tests__/chapter-theme-elements.test.ts`
Expected: all PASS (existing tests + 4 new). Note: the `rect` element type doesn't support `opacity` per the zod schema (`rectElementSchema` at `master-layout.ts:82-91` — check: it DOES have `opacity: z.number().finite().min(0).max(1).optional()`, confirmed present, so this compiles cleanly).

- [ ] **Step 6: Update BrandOverlay's BrandBandShape to render the solid-color case**

In `src/app/layouts/components/BrandOverlay.tsx`, `BrandBandShape` currently only renders a `KonvaImage` (and returns nothing visible when `assetId` has no resolvable image). Update its props and body:

```typescript
function BrandBandShape({
  id,
  assetId,
  color,
  heightIn,
  opacity,
  anchor,
  xy,
  dim,
  pxPerInch,
  slideOriginY,
  onResize,
}: {
  id: string;
  assetId: string | null;
  color: string;
  heightIn: number;
  opacity: number;
  anchor: "top" | "bottom";
  xy: XYFn;
  dim: DimFn;
  pxPerInch: number;
  slideOriginY: number;
  onResize: (heightIn: number) => void;
}) {
  const img = useAssetImage(assetId);
  const yIn = anchor === "top" ? 0 : SLIDE_H_INCHES - heightIn;
  const { x, y } = xy(0, yIn);
  const gripY = anchor === "top" ? y + dim(heightIn) : y;

  return (
    <Group id={id}>
      {assetId && img ? (
        <KonvaImage
          x={x}
          y={y}
          width={dim(SLIDE_W_INCHES)}
          height={dim(heightIn)}
          image={img}
          opacity={opacity}
          listening={false}
        />
      ) : (
        <Rect
          x={x}
          y={y}
          width={dim(SLIDE_W_INCHES)}
          height={dim(heightIn)}
          fill={color}
          opacity={opacity}
          listening={false}
        />
      )}
      <Rect
        x={x}
        y={gripY - 3}
        width={dim(SLIDE_W_INCHES)}
        height={6}
        fill="rgba(255,255,255,0.01)"
        listening
        draggable
        onDragMove={(e) => {
          const pointerYIn = (e.target.y() + 3 - slideOriginY) / pxPerInch;
          const newHeightIn = anchor === "top" ? pointerYIn : SLIDE_H_INCHES - pointerYIn;
          onResize(newHeightIn);
          e.target.y(gripY - 3);
        }}
      />
    </Group>
  );
}
```

- [ ] **Step 7: Update the two call sites in `BrandOverlay`**

Change both the header and footer band renders (currently gated on `theme.headerAssetId`/`theme.footerAssetId`) to render whenever the band is enabled at all, passing the new `color` prop:

```typescript
      {/* Header band — height-only resize via a bottom-edge grip. Renders
          as an image when uploaded, or a solid colorPrimary fill otherwise. */}
      {theme.headerEnabled && (
        <BrandBandShape
          id="chapter-theme-header-band"
          assetId={theme.headerAssetId}
          color={theme.colorPrimary ?? "#C41230"}
          heightIn={theme.headerHeightIn ?? 0.6}
          opacity={theme.headerOpacity ?? 1}
          anchor="top"
          xy={xy}
          dim={dim}
          pxPerInch={pxPerInch}
          slideOriginY={slideOriginY}
          onResize={(heightIn) => onUpdateTheme({ headerHeightIn: clampBandHeightIn(heightIn) })}
        />
      )}

      {/* Footer band — height-only resize via a top-edge grip. Renders as
          an image when uploaded, or a solid colorSecondary fill otherwise. */}
      {theme.footerEnabled && (
        <BrandBandShape
          id="chapter-theme-footer-band"
          assetId={theme.footerAssetId}
          color={theme.colorSecondary ?? "#1A1A2E"}
          heightIn={theme.footerHeightIn ?? 0.4}
          opacity={theme.footerOpacity ?? 1}
          anchor="bottom"
          xy={xy}
          dim={dim}
          pxPerInch={pxPerInch}
          slideOriginY={slideOriginY}
          onResize={(heightIn) => onUpdateTheme({ footerHeightIn: clampBandHeightIn(heightIn) })}
        />
      )}
```

(`theme.colorPrimary`/`theme.colorSecondary` are already present on `ChapterThemeData`, per `useChapterTheme.ts` — no change needed there.)

- [ ] **Step 8: Type-check and lint**

Run: `npx tsc --noEmit` — expect clean.
Run: `npx eslint src/lib/ppt/chapter-theme-elements.ts src/app/layouts/components/BrandOverlay.tsx` — expect no new errors.

- [ ] **Step 9: Manual verification**

Run: `npm run dev`, open `/layouts` → Theme → Brand for a non-Kronos chapter. Toggle the Header band on WITHOUT uploading an image — confirm a solid red (`colorPrimary` default) band appears on the live canvas at the top, draggable/resizable via its edge grip same as the image case. Same for Footer. Then upload an image — confirm it switches to showing the image instead.

- [ ] **Step 10: Commit**

```bash
git add src/lib/ppt/chapter-theme-elements.ts src/app/layouts/components/BrandOverlay.tsx src/lib/ppt/__tests__/chapter-theme-elements.test.ts
git commit -m "feat(chapter-theme): render solid-color header/footer bands when no image is uploaded"
```

---

### Task 6: Background Fit modes (cover/contain/fill) actually work

**Files:**
- Modify: `src/app/layouts/components/EditorCanvas.tsx` (`SlideBackground`, ~lines 599-659)
- Modify: `ppt-service/master_layout.py` (`_render_background`)
- Create: `src/app/layouts/lib/background-fit.ts`
- Test: `src/app/layouts/lib/__tests__/background-fit.test.ts`
- Test: `ppt-service/tests/test_master_layout.py`

**Interfaces:**
- Produces: `computeBackgroundFitRect(fit: "cover"|"contain"|"fill", slideW: number, slideH: number, imgW: number, imgH: number): { x: number; y: number; w: number; h: number }` — pure geometry, consumed by both `SlideBackground` (TS/Konva) and mirrored in Python (as a small inline computation using the same formula, since ppt-service doesn't import TS code).

- [ ] **Step 1: Write the failing geometry tests**

Create `src/app/layouts/lib/__tests__/background-fit.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { computeBackgroundFitRect } from "../background-fit";

describe("computeBackgroundFitRect", () => {
  it("fill always stretches to the full slide regardless of aspect ratio", () => {
    const r = computeBackgroundFitRect("fill", 13.333, 7.5, 400, 100);
    expect(r).toEqual({ x: 0, y: 0, w: 13.333, h: 7.5 });
  });

  it("cover crops a wider-than-slide image to fill height, centering horizontally", () => {
    // image aspect 4:1 (much wider than the 13.333:7.5 ≈ 1.78:1 slide)
    const r = computeBackgroundFitRect("cover", 13.333, 7.5, 400, 100);
    expect(r.h).toBeCloseTo(7.5, 5);
    expect(r.w).toBeGreaterThan(13.333); // overflows horizontally (cropped by slide bounds visually)
    expect(r.x).toBeLessThan(0); // centered — shifted left so the crop is centered
    expect(r.y).toBeCloseTo(0, 5);
  });

  it("cover crops a taller-than-slide image to fill width, centering vertically", () => {
    // image aspect 1:2 (much taller than the slide)
    const r = computeBackgroundFitRect("cover", 13.333, 7.5, 100, 200);
    expect(r.w).toBeCloseTo(13.333, 5);
    expect(r.h).toBeGreaterThan(7.5);
    expect(r.y).toBeLessThan(0);
    expect(r.x).toBeCloseTo(0, 5);
  });

  it("contain letterboxes a wider-than-slide image, centering vertically", () => {
    const r = computeBackgroundFitRect("contain", 13.333, 7.5, 400, 100);
    expect(r.w).toBeCloseTo(13.333, 5);
    expect(r.h).toBeLessThan(7.5);
    expect(r.y).toBeGreaterThan(0); // letterboxed — shifted down to center
    expect(r.x).toBeCloseTo(0, 5);
  });

  it("contain pillarboxes a taller-than-slide image, centering horizontally", () => {
    const r = computeBackgroundFitRect("contain", 13.333, 7.5, 100, 200);
    expect(r.h).toBeCloseTo(7.5, 5);
    expect(r.w).toBeLessThan(13.333);
    expect(r.x).toBeGreaterThan(0);
    expect(r.y).toBeCloseTo(0, 5);
  });

  it("falls back to fill when image dimensions are missing or zero", () => {
    const r = computeBackgroundFitRect("cover", 13.333, 7.5, 0, 0);
    expect(r).toEqual({ x: 0, y: 0, w: 13.333, h: 7.5 });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/app/layouts/lib/__tests__/background-fit.test.ts`
Expected: FAIL — module doesn't exist.

- [ ] **Step 3: Implement the pure geometry function**

Create `src/app/layouts/lib/background-fit.ts`:

```typescript
export interface FitRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Computes the placement rect (in the same units as slideW/slideH — inches
 * on both the canvas and the Python export) for a background image under
 * a given CSS-object-fit-style mode. Mirrors CSS `object-fit` semantics:
 *  - "fill": stretch to exactly slideW x slideH (ignores aspect ratio)
 *  - "cover": scale to fill both dimensions, cropping the overflow, centered
 *  - "contain": scale to fit within both dimensions, letterboxing, centered
 * Falls back to "fill" behavior when image dimensions are unknown or zero,
 * since there's no aspect ratio to compute against. */
export function computeBackgroundFitRect(
  fit: "fill" | "cover" | "contain",
  slideW: number,
  slideH: number,
  imgW: number,
  imgH: number,
): FitRect {
  if (fit === "fill" || imgW <= 0 || imgH <= 0) {
    return { x: 0, y: 0, w: slideW, h: slideH };
  }

  const slideAspect = slideW / slideH;
  const imgAspect = imgW / imgH;

  if (fit === "cover") {
    if (imgAspect > slideAspect) {
      // Image is wider than the slide — fill height, overflow width, center horizontally.
      const h = slideH;
      const w = h * imgAspect;
      return { x: (slideW - w) / 2, y: 0, w, h };
    }
    // Image is taller than the slide — fill width, overflow height, center vertically.
    const w = slideW;
    const h = w / imgAspect;
    return { x: 0, y: (slideH - h) / 2, w, h };
  }

  // contain
  if (imgAspect > slideAspect) {
    // Image is wider — fit width, letterbox height, center vertically.
    const w = slideW;
    const h = w / imgAspect;
    return { x: 0, y: (slideH - h) / 2, w, h };
  }
  // Image is taller — fit height, letterbox width, center horizontally.
  const h = slideH;
  const w = h * imgAspect;
  return { x: (slideW - w) / 2, y: 0, w, h };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/app/layouts/lib/__tests__/background-fit.test.ts`
Expected: PASS (6 passed)

- [ ] **Step 5: Wire the helper into `SlideBackground`**

In `src/app/layouts/components/EditorCanvas.tsx`, `SlideBackground` needs the image's natural pixel dimensions to compute fit — it currently only has `useAssetImage(assetId)` which returns an `HTMLImageElement | null` (which itself has `.naturalWidth`/`.naturalHeight` once loaded). Update the component:

```typescript
import { computeBackgroundFitRect } from "../lib/background-fit";

function SlideBackground({
  x,
  y,
  w,
  h,
  background,
  theme,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  background: LayoutBackground;
  theme: "dark" | "light";
}) {
  const assetId = background.type === "image" ? background.assetId : null;
  const img = useAssetImage(assetId);
  const stroke = theme === "dark" ? "#334155" : "#E2E8F0";

  if (background.type === "image" && img) {
    const fit = background.fit ?? "cover";
    const rect = computeBackgroundFitRect(
      fit,
      w,
      h,
      img.naturalWidth || 0,
      img.naturalHeight || 0,
    );
    return (
      <Group listening={false} clipX={x} clipY={y} clipWidth={w} clipHeight={h}>
        <Rect
          x={x}
          y={y}
          width={w}
          height={h}
          fill="#FFFFFF"
          stroke={stroke}
          strokeWidth={1}
          shadowColor="rgba(0,0,0,0.4)"
          shadowBlur={20}
          shadowOpacity={0.3}
        />
        <KonvaImage
          x={x + rect.x}
          y={y + rect.y}
          width={rect.w}
          height={rect.h}
          image={img}
        />
      </Group>
    );
  }

  return (
    <Rect
      x={x}
      y={y}
      width={w}
      height={h}
      fill={background.type === "color" ? background.value : "#FFFFFF"}
      stroke={stroke}
      strokeWidth={1}
      shadowColor="rgba(0,0,0,0.4)"
      shadowBlur={20}
      shadowOpacity={0.3}
      listening={false}
    />
  );
}
```

(`clipX`/`clipY`/`clipWidth`/`clipHeight` on the wrapping `Group` ensure a "cover"-mode image that overflows the slide bbox is visually cropped to it, matching CSS `object-fit: cover`'s crop behavior — react-konva's `Group` supports these clip props natively.)

- [ ] **Step 6: Type-check**

Run: `npx tsc --noEmit`
Expected: clean

- [ ] **Step 7: Write the failing Python test**

Add to `ppt-service/tests/test_master_layout.py`:

```python
def test_render_background_cover_crops_and_centers_wide_image(tmp_path):
    """Cover mode with a wider-than-slide image fills the slide height and
    crops width symmetrically, instead of stretching to the full bbox."""
    from PIL import Image

    img_path = tmp_path / "wide.png"
    Image.new("RGB", (400, 100), color="red").save(img_path)

    prs = Presentation()
    prs.slide_width = Emu(int(13.333 * 914400))
    prs.slide_height = Emu(int(7.5 * 914400))
    slide = prs.slides.add_slide(prs.slide_layouts[6])

    doc = {
        "version": 1,
        "size": {"w": 13.333, "h": 7.5, "unit": "in"},
        "background": {"type": "image", "assetId": "bg1", "fit": "cover"},
        "elements": [],
        "slots": [],
    }
    render_chrome(slide, doc, asset_lookup={"bg1": str(img_path)})

    assert len(slide.shapes) == 1
    pic = slide.shapes[0]
    # Cover: height fills the slide exactly; width overflows (crops via slide bounds).
    assert abs(pic.height - Emu(int(7.5 * 914400))) < Emu(1000)
    assert pic.width > Emu(int(13.333 * 914400))
    # Horizontally centered: left offset is negative (image starts before slide edge).
    assert pic.left < 0
```

- [ ] **Step 8: Run test to verify it fails**

Run: `python -m pytest ppt-service/tests/test_master_layout.py -k cover_crops -v`
Expected: FAIL — current `_render_background` always stretches to full slide width/height regardless of `fit`.

- [ ] **Step 9: Implement fit-aware placement in `_render_background`**

In `ppt-service/master_layout.py`, add a small placement helper right before `_render_background` (mirrors the TS `computeBackgroundFitRect` — Python can't import the TS module, so this is a small, deliberately duplicated port; keep the two in sync if either changes):

```python
def _compute_background_fit_rect(
    fit: str, slide_w: float, slide_h: float, img_w: int, img_h: int
) -> Tuple[float, float, float, float]:
    """Python port of computeBackgroundFitRect (src/app/layouts/lib/background-fit.ts).
    Returns (x, y, w, h) in inches. Keep in sync with the TS version."""
    if fit == "fill" or img_w <= 0 or img_h <= 0:
        return (0.0, 0.0, slide_w, slide_h)

    slide_aspect = slide_w / slide_h
    img_aspect = img_w / img_h

    if fit == "cover":
        if img_aspect > slide_aspect:
            h = slide_h
            w = h * img_aspect
            return ((slide_w - w) / 2.0, 0.0, w, h)
        w = slide_w
        h = w / img_aspect
        return (0.0, (slide_h - h) / 2.0, w, h)

    # contain
    if img_aspect > slide_aspect:
        w = slide_w
        h = w / img_aspect
        return (0.0, (slide_h - h) / 2.0, w, h)
    h = slide_h
    w = h * img_aspect
    return ((slide_w - w) / 2.0, 0.0, w, h)
```

Then change the image branch of `_render_background` (currently):

```python
    elif bg["type"] == "image":
        path = asset_lookup.get(bg["assetId"])
        if not path or not os.path.exists(path):
            _render_missing_asset_placeholder(
                slide, {"x": 0, "y": 0, "w": SLIDE_W_IN_FALLBACK, "h": SLIDE_H_IN_FALLBACK}
            )
            return
        slide_w = slide.part.package.presentation_part.presentation.slide_width
        slide_h = slide.part.package.presentation_part.presentation.slide_height
        pic = slide.shapes.add_picture(path, 0, 0, width=slide_w, height=slide_h)
        # Send to back.
        pic.element.getparent().remove(pic.element)
        slide.shapes._spTree.insert(2, pic.element)
```

to:

```python
    elif bg["type"] == "image":
        path = asset_lookup.get(bg["assetId"])
        if not path or not os.path.exists(path):
            _render_missing_asset_placeholder(
                slide, {"x": 0, "y": 0, "w": SLIDE_W_IN_FALLBACK, "h": SLIDE_H_IN_FALLBACK}
            )
            return
        from PIL import Image as _PILImage
        try:
            with _PILImage.open(path) as im:
                img_w, img_h = im.size
        except Exception:
            img_w, img_h = 0, 0
        fit = bg.get("fit", "cover")
        x_in, y_in, w_in, h_in = _compute_background_fit_rect(
            fit, SLIDE_W_IN_FALLBACK, SLIDE_H_IN_FALLBACK, img_w, img_h
        )
        pic = slide.shapes.add_picture(
            path,
            left=Inches(x_in),
            top=Inches(y_in),
            width=Inches(w_in),
            height=Inches(h_in),
        )
        # Send to back.
        pic.element.getparent().remove(pic.element)
        slide.shapes._spTree.insert(2, pic.element)
```

- [ ] **Step 10: Run test to verify it passes**

Run: `python -m pytest ppt-service/tests/test_master_layout.py -k cover_crops -v`
Expected: PASS

- [ ] **Step 11: Run the full Python test file**

Run: `python -m pytest ppt-service/tests/test_master_layout.py -v`
Expected: all PASS

- [ ] **Step 12: Manual verification**

Run: `npm run dev`, open `/layouts` for a non-Kronos chapter, set a background image, try Cover/Contain/Fill from the Background section's Fit dropdown — confirm the canvas visibly changes crop/letterbox behavior for each mode (not just always stretching).

- [ ] **Step 13: Commit**

```bash
git add src/app/layouts/lib/background-fit.ts src/app/layouts/lib/__tests__/background-fit.test.ts src/app/layouts/components/EditorCanvas.tsx ppt-service/master_layout.py ppt-service/tests/test_master_layout.py
git commit -m "feat(layouts): implement background Fit modes (cover/contain/fill) on canvas and export"
```

---

### Task 7: Verify the Colors-tab preset picker is now live

**Files:**
- Modify: `src/app/layouts/components/ThemeTab.tsx` (label only, ~line 1032, if needed)

**Interfaces:** None — this task is verification + a possible one-line label tweak, no new logic.

- [ ] **Step 1: Read the current label**

Read `src/app/layouts/components/ThemeTab.tsx` around line 1032 (`<div style={{ ...labelStyle, marginBottom: 6 }}>Presets</div>`). If it already reads "Presets" clearly in context under the "Colors" tab, no change is needed — skip to Step 3. If ambiguous (e.g. could be confused with slide-layout presets elsewhere in the app), change it to "Theme presets".

- [ ] **Step 2: If changed, type-check**

Run: `npx tsc --noEmit`
Expected: clean

- [ ] **Step 3: Manual verification (this is the real point of this task)**

Run: `npm run dev`, open `/layouts` → Theme → Colors for a non-Kronos chapter. Click one of the `COLOR_PRESETS` swatches. Confirm:
1. `colorPrimary`/`colorSecondary` update in the Colors tab's own color rows (already worked before this plan).
2. Switch to the Brand tab — confirm the header/footer band on the live canvas (from Task 5) now actually shows the preset's colors, if the header/footer bands are enabled with no image uploaded.
3. This confirms the preset picker, which previously changed values with no visible effect anywhere, is now functionally live end-to-end.

- [ ] **Step 4: Commit (only if Step 1 changed anything)**

```bash
git add src/app/layouts/components/ThemeTab.tsx
git commit -m "chore(layouts): clarify Colors-tab preset picker label"
```

If no label change was needed, skip this commit — there's nothing to commit for this task, and that's fine; note in the final regression pass that Task 7 was verification-only.

---

### Task 8: Full regression pass

**Files:** none (verification only)

- [ ] **Step 1: Run the full TypeScript test suite**

Run: `npx vitest run`
Expected: all tests pass except the 2 known pre-existing failures in `src/app/api/chapters/[chapterId]/seating/import-csv/__tests__/route.test.ts` (unrelated, pre-existing baseline) and the 2 worker test files that fail to load due to the pre-existing missing `cron-parser` dependency (also unrelated, environmental). Every test added by this plan (Tasks 1, 3, 5, 6 — roughly 2 + 10 + 4 + 6 = 22 new tests) must pass.

- [ ] **Step 2: Run the full Python test suite**

Run: `python -m pytest ppt-service/tests/ -v`
Expected: all pass, including the Task 4 and Task 6 additions/updates to `test_master_layout.py`.

- [ ] **Step 3: Type-check and lint the whole project**

Run: `npx tsc --noEmit` — expect clean.
Run: `npm run lint` — expect no new errors (pre-existing warnings elsewhere are out of scope).

- [ ] **Step 4: Full manual walkthrough**

Run: `npm run dev`, and for one real **non-Kronos** chapter, in order:
1. Select a Title slot in a master layout — confirm the new "Preview text" box updates the canvas live, and the Field name control is tucked into a collapsed "Advanced" section below it.
2. Check Italic and change Horizontal/Vertical alignment on that Title slot — confirm all three visibly change the canvas mock text.
3. In the Brand panel, enable the Header band with no image uploaded — confirm a solid `colorPrimary`-colored band appears on canvas, draggable/resizable. Same for Footer with `colorSecondary`.
4. Upload a background image and cycle through Fit: Cover / Contain / Fill — confirm each visibly changes the crop/letterbox behavior on canvas.
5. Click a Colors-tab preset — confirm it changes the header/footer band colors on canvas (when no image is uploaded for those bands).
6. Generate a real PPTX (or hit `/preview-slide`) for this chapter and confirm: solid-color header/footer bands appear in the exported/previewed slide, background Fit mode is respected, and deliberately remove/rename an uploaded logo's file on disk (or use a stale/bogus assetId) to confirm a visible "Image not found" placeholder appears instead of a silently missing logo.
7. Confirm the Kronos chapter's own real generated deck is completely unaffected by any of the above (still uses its baked `kronos_theme.pptx` exactly as before this plan).

- [ ] **Step 5: Update the design doc if the manual walkthrough surfaces any inaccuracy**

Read `docs/plans/2026-07-13-edit-tab-brand-fixes-design.md` once more against what actually shipped; fix any paragraph that turned out to describe something slightly differently than implemented (matching the correction pattern used in the prior brand-panel-canvas-redesign plan's own Task 9).

- [ ] **Step 6: Commit the design-doc correction, if any was needed**

```bash
git add docs/plans/2026-07-13-edit-tab-brand-fixes-design.md
git commit -m "docs(plans): correct design doc after full regression pass"
```
