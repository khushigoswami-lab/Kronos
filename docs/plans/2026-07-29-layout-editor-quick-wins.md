# Layout Editor Quick Wins Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Three small, independent fixes to the layout editor's Edit tab: allow 1 person in a photo grid (not just 2–8), let admins add the same field type more than once per layout, and confirm text color controls are discoverable.

**Architecture:** All three are localized front-end changes in `src/app/layouts/components/EditorRightRail.tsx`. No schema, API, or Python service changes — the PPT-generation backend already supports everything these UI changes unlock (verified below).

**Tech Stack:** Next.js 16, React 19, TypeScript. No new dependencies.

## Global Constraints
- Title case everywhere in UI copy (per CLAUDE.md).
- No fuzzy matching / no new dependencies.
- Every task ends in a working, independently testable state.

---

## What already exists (reuse, don't rebuild)

- `arrange_photos_in_bbox` in `ppt-service/master_layout.py:92` already has a dedicated `count == 1` branch ([master_layout.py:126-142](../../ppt-service/master_layout.py#L126)) — single-photo centering is fully implemented and tested on the Python side. The only blocker is the front-end `CountSelector` options array.
- `get_slot(doc, kind, index)` / `slots_of_kind(doc, kind)` in `ppt-service/master_layout.py:73-87` already look up slots **by index within a kind**, not by uniqueness of `kind`. Multiple slots of the same kind (e.g. two `body` slots) are already a first-class, tested concept (used today by `weekly_presentation`). So allowing duplicate field types in the editor requires no backend change.
- Font color pickers already exist: `FontEditor` in `EditorRightRail.tsx` (the "Font" section's "Color" row, using `ColorSwatch`) is rendered for canvas Text elements (`ElementInspector`, `element.type === "text"`) and for Title/Subtitle/Names/Body slots (`SlotInspector`). No code change needed for task 3 — see Task 3 below for what actually gets verified/adjusted.

---

### Task 1: Allow 1 person in the photo grid "Preview people" selector

**Files:**
- Modify: `src/app/layouts/components/EditorRightRail.tsx:932-937` (the `<Section title="Preview people">` block inside `SlotInspector`)
- Test: `tests/layouts-editor-photo-count.spec.ts` (new Playwright test — this repo's layout editor tests live in `tests/*.spec.ts`, see `tests/layouts-editor-flow.spec.ts` for the existing pattern)

**Interfaces:**
- Consumes: `CountSelector` component (already defined at `EditorRightRail.tsx:1493`), signature `{ value: number; options: number[]; onChange: (v: number) => void }` — unchanged.
- Produces: nothing new — this only changes the `options` array passed to an existing component.

- [ ] **Step 1: Write the failing test**

```typescript
// tests/layouts-editor-photo-count.spec.ts
import { test, expect } from "@playwright/test";

test("photo grid preview-people selector offers 1 through 8", async ({ page }) => {
  await page.goto("/layouts");
  // Select a layout that has a photo_grid slot, then click it on the canvas
  // to open the SlotInspector. (Adjust selectors to match the fixture layout
  // used by tests/layouts-editor-flow.spec.ts — reuse its setup helper.)
  await page.getByRole("button", { name: /photo/i }).first().click();
  const countButtons = page.locator("text=Preview people").locator("..").locator("button");
  await expect(countButtons).toHaveCount(8);
  await expect(countButtons.first()).toHaveText("1");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx playwright test tests/layouts-editor-photo-count.spec.ts`
Expected: FAIL — `expect(countButtons).toHaveCount(8)` receives `7` (current options are `[2,3,4,5,6,7,8]`).

- [ ] **Step 3: Implement**

In `EditorRightRail.tsx`, change:

```typescript
<CountSelector
  value={Math.min(previewCount, 8)}
  options={[2, 3, 4, 5, 6, 7, 8]}
  onChange={onPreviewCountChange}
/>
```

to:

```typescript
<CountSelector
  value={Math.min(previewCount, 8)}
  options={[1, 2, 3, 4, 5, 6, 7, 8]}
  onChange={onPreviewCountChange}
/>
```

No other change needed — `Math.min(previewCount, 8)` already tolerates a value of 1, and `arrange_photos_in_bbox` already has the `count == 1` branch confirmed above.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx playwright test tests/layouts-editor-photo-count.spec.ts`
Expected: PASS

- [ ] **Step 5: Manual verification**

In the running dev server (`npm run dev`), open a layout with a photo grid, set "Preview people" to 1, click **Preview** — confirm a single centered photo renders (not an error, not a 2-photo layout with one blank slot).

- [ ] **Step 6: Commit**

```bash
git add src/app/layouts/components/EditorRightRail.tsx tests/layouts-editor-photo-count.spec.ts
git commit -m "feat(layouts): allow 1 person in photo grid preview selector"
```

---

### Task 2: Allow adding the same field more than once per layout

**Files:**
- Modify: `src/app/layouts/components/EditorRightRail.tsx:450-459` (`AddFieldsSection`, the `placedNames` filter)
- Test: `tests/layouts-editor-multi-field.spec.ts` (new)

**Interfaces:**
- Consumes: `document.addSlot(slot: LayoutSlot)` (`useLayoutDocument.ts:116`) — unchanged, already generates a fresh unique `id` per call via `nextSlotIdSeq()` (`EditorRightRail.tsx:428-432`).
- Produces: nothing new — removes a filter, doesn't add an API.

**Current code** (`EditorRightRail.tsx:450-459`):
```typescript
function AddFieldsSection({ document }: { document: LayoutDocumentState }) {
  const templateKey = document.doc.templateKey;
  const placedNames = new Set(document.doc.slots.map((s) => s.name).filter(Boolean));
  const rawFields =
    templateKey && (TEMPLATE_KEYS as readonly string[]).includes(templateKey)
      ? TEMPLATE_FIELDS[templateKey as TemplateKey].filter(
          (f) => !placedNames.has(f.name),
        )
      : COMMON_FIELDS.filter((f) => !placedNames.has(f.name));
  const fields = rawFields.filter((f) => f.name !== "logo" && f.kind !== "logo");
```

- [ ] **Step 1: Write the failing test**

```typescript
// tests/layouts-editor-multi-field.spec.ts
import { test, expect } from "@playwright/test";

test("Add a field buttons stay visible after adding, so the same field can be added twice", async ({ page }) => {
  await page.goto("/layouts");
  // Open a blank/free-form layout so the background inspector's
  // "Add a field" section is visible (no selection on canvas).
  const addTitleBtn = page.getByRole("button", { name: /^\+ Title/ });
  await expect(addTitleBtn).toBeVisible();
  await addTitleBtn.click();
  // Click the background/empty canvas area to deselect and return to
  // the "Add a field" list.
  await page.locator(".editor-canvas-backdrop").click({ position: { x: 5, y: 5 } });
  await expect(addTitleBtn).toBeVisible(); // still there — can add a 2nd Title
  await addTitleBtn.click();
  const titleSlotsOnCanvas = page.locator('[data-slot-kind="title"]');
  await expect(titleSlotsOnCanvas).toHaveCount(2);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx playwright test tests/layouts-editor-multi-field.spec.ts`
Expected: FAIL — after the first click, `+ Title` disappears from the list (`placedNames` now contains `"title"`), so `expect(addTitleBtn).toBeVisible()` times out.

- [ ] **Step 3: Implement**

Remove the "already placed" filtering — every field in the list stays clickable regardless of what's already on the layout:

```typescript
function AddFieldsSection({ document }: { document: LayoutDocumentState }) {
  const templateKey = document.doc.templateKey;
  const rawFields =
    templateKey && (TEMPLATE_KEYS as readonly string[]).includes(templateKey)
      ? TEMPLATE_FIELDS[templateKey as TemplateKey]
      : COMMON_FIELDS;
  const fields = rawFields.filter((f) => f.name !== "logo" && f.kind !== "logo");
```

(Everything below this — the `onAdd` handler, the empty-state message, the button list render — is unchanged. `document.setSelection(id)` at the end of `onAdd` still selects the newly-added instance so the admin can immediately reposition/restyle it.)

Also update the copy so it's clear repeats are allowed — in the "Add a field" paragraph (`EditorRightRail.tsx:544-555`):

```typescript
<p style={{ marginTop: -4, marginBottom: 8, fontStyle: "italic", fontSize: 11, color: "var(--text-muted)", lineHeight: 1.5 }}>
  Click to drop a labeled box on the slide — click again to add another copy of the same field. Move and style each one after.
</p>
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx playwright test tests/layouts-editor-multi-field.spec.ts`
Expected: PASS

- [ ] **Step 5: Add a `data-slot-kind` attribute for testability (if not already present)**

Check `SlotOverlay` in `src/app/layouts/components/EditorCanvas.tsx` (the component rendering each slot on the Konva canvas). Konva shapes don't support DOM `data-*` attributes directly — if the test above can't select by `[data-slot-kind]`, replace that assertion with a check against `document.doc.slots.filter(s => s.kind === "title").length` via an exposed test hook, or simplify the Playwright test to assert on the visible canvas element count using Konva's `name` attribute (`node.name("slot-title")`) and a canvas-aware locator helper already used by `tests/layouts-editor-flow.spec.ts`. Match whatever pattern that existing test file already uses for canvas assertions — read it first before finalizing this test's selectors.

- [ ] **Step 6: Full suite**

Run: `npx playwright test tests/layouts-editor-flow.spec.ts tests/layouts-editor-multi-field.spec.ts tests/layouts-editor-photo-count.spec.ts`
Expected: all PASS, no regressions in the existing flow test.

- [ ] **Step 7: Commit**

```bash
git add src/app/layouts/components/EditorRightRail.tsx tests/layouts-editor-multi-field.spec.ts
git commit -m "feat(layouts): allow adding the same field type multiple times per layout"
```

---

### Task 3: Confirm text color is discoverable (no functional change expected)

This is a verification task, not a build task — Task 3 in the original request ("what if user wants to change text color") maps to a control that already exists. Do not add a duplicate color picker.

- [ ] **Step 1:** Start the dev server (`npm run dev`), open the layout editor, click a canvas **Text** element. Confirm the Edit tab shows a "Font" section with a "Color" row and a working color swatch + hex input.
- [ ] **Step 2:** Click a **Title**, **Subtitle**, **Names**, or **Body** slot. Confirm the same "Font" → "Color" control appears (via `SlotInspector`'s `FontEditor` usage, `EditorRightRail.tsx:946-956`).
- [ ] **Step 3:** If both are confirmed working, no code change is needed — close this task. If either is missing or broken, file it as a bug (not part of this plan) with exact repro steps, since that would indicate a regression rather than a missing feature.
- [ ] **Step 4:** Report back to the user with a screenshot or short screen recording showing the existing Color control, since their original ask suggests they hadn't found it.

No commit for this task unless Step 3 surfaces an actual bug.
