# Slide Manager "Target Layout" Feature — Audit & Finish Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish and verify the per-slide "which layout should this slide use" feature that's already ~90% built in the working tree (uncommitted), so it satisfies the user's ask: "in slide manager, for each slide, let them pick which layout from the library that slide should use."

**Architecture:** No new architecture — this is a completion pass on existing uncommitted code. The user's screenshot shows a "Target: All Slides (126)" dropdown already present in the layout editor toolbar. This plan audits what's there, fixes the two concrete TypeScript errors currently blocking `npx tsc --noEmit`, verifies the feature end-to-end, and confirms it actually matches what the user asked for (or identifies the gap if it doesn't).

**Tech Stack:** Next.js 16, Prisma, React 19 — no new tech.

## Global Constraints
- Do not rewrite the existing target-layout mechanism from scratch — it's already built; this plan finishes and verifies it.
- Fix only what's broken; don't refactor working code you find along the way.

---

## Decisions Locked
1. This plan **does not** duplicate or replace the existing `POST /api/chapters/[chapterId]/slide-definitions/target-layout` route, `useTargetLayout` hook, or `SlideTargetDropdown` component — all three already implement scope-based layout assignment (`ALL` / `MEMBER_SLIDES` / `STATIC_SLIDES` / `CUSTOM` with `selectedSlideKeys`). Confirmed by reading `target-layout/route.ts` in full during planning.
2. The two pre-existing `tsc --noEmit` errors (seen when planning the Timer/Video/Icon plans in this same batch) are **caused by this in-progress feature**, not by anything unrelated:
   - `LayoutsEditor.tsx:379` — `Property 'masterLayoutId' does not exist on type 'SlideDefinition'` — the hand-written `SlideDefinition` TS interface in `src/hooks/useSlideDefinitions.ts:7-29` was never updated to include the `masterLayoutId` field, even though the Prisma model already has it (`prisma/schema.prisma:867-868`) and the API route's `prisma.slideDefinition.findMany()` call (`src/app/api/chapters/[chapterId]/slide-definitions/route.ts:118-121`) has no `select` clause, so it already returns the field over the wire — the gap is purely the front-end type.
   - `LayoutsEditor.tsx:545` passes an `onApplyToAllSlides` prop to `<EditorToolbar>`, but `EditorToolbar.tsx`'s props type (`EditorToolbar.tsx:56-91`) never declares it — an orphaned prop from unfinished wiring.

---

## What already exists (reuse, don't rebuild)

- `POST .../slide-definitions/target-layout` — full scope-based assignment logic including the `$transaction` that sets `Chapter.activeMasterLayoutId`/`activeLayoutSnapshot` for scope `ALL`, bulk `updateMany` for `MEMBER_SLIDES`/`STATIC_SLIDES`, and (verify during Task 1) a `CUSTOM` branch using `selectedSlideKeys`.
- `useTargetLayout` hook (`src/app/layouts/hooks/useTargetLayout.ts`) — calls the route, invalidates `["chapter", chapterId]` and `["slide-definitions", chapterId]` query keys on success.
- `SlideTargetDropdown` component (referenced from `useTargetLayout.ts`'s import — locate and read it during Task 1) and `SlideTargetSelection` type it exports.
- `LayoutsEditor.tsx`'s hydration effect (lines 370-390-ish) that reconstructs the current dropdown selection from `slides` on load — already computes `isAllMember`/`isAllStatic` etc.

---

### Task 1: Read the full in-progress implementation before touching anything

**Files:** (read-only in this task)
- `src/app/layouts/components/SlideTargetDropdown.tsx` (or wherever it lives — confirm exact path via `grep -rl SlideTargetDropdown src/`)
- `src/app/api/chapters/[chapterId]/slide-definitions/target-layout/route.ts` (full file — only the `ALL`/`MEMBER_SLIDES`/`STATIC_SLIDES` branches were read during planning; read the `CUSTOM` branch too)
- `src/app/layouts/LayoutsEditor.tsx` full diff: `git diff HEAD -- src/app/layouts/LayoutsEditor.tsx`
- `src/app/layouts/components/EditorToolbar.tsx` full diff: `git diff HEAD -- src/app/layouts/components/EditorToolbar.tsx`
- `tests/layouts-editor-flow.spec.ts` (untracked — check if it already covers target-layout selection)

- [ ] **Step 1:** Run `git diff HEAD -- src/app/layouts/LayoutsEditor.tsx src/app/layouts/components/EditorToolbar.tsx "src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/route.ts"` and read the entire diff top to bottom.
- [ ] **Step 2:** Read `tests/layouts-editor-flow.spec.ts` in full (untracked file, already exists in the working tree per `git status`).
- [ ] **Step 3:** Write a short findings note (not committed, just for your own next-step clarity) answering: (a) does `CUSTOM` scope let you pick specific individual slides by key, matching "for each slide, pick which layout"? (b) what does `onApplyToAllSlides` actually do and is it fully wired to a button in `EditorToolbar`, or just declared and never called? (c) does `tests/layouts-editor-flow.spec.ts` already exercise the target dropdown, and does it currently pass?
- [ ] **Step 4:** Run the existing test file as-is: `npx playwright test tests/layouts-editor-flow.spec.ts` — record pass/fail. This is your baseline before any fix.

No commit for this task — it's pure investigation.

---

### Task 2: Fix the two `tsc --noEmit` errors

**Files:**
- Modify: `src/hooks/useSlideDefinitions.ts:7-29`
- Modify: `src/app/layouts/components/EditorToolbar.tsx:56-91`

**Interfaces:**
- Produces: `SlideDefinition.masterLayoutId: string | null`, `EditorToolbarProps.onApplyToAllSlides` — both consumed by the already-written call sites in `LayoutsEditor.tsx`, no changes needed there.

- [ ] **Step 1: Confirm the API actually returns the field**

Run the dev server, open browser devtools Network tab, load `/layouts`, find the `GET /api/chapters/<id>/slide-definitions` response, confirm each slide object includes a `masterLayoutId` key (`null` or a layout id string). If it's genuinely missing from the response despite the Prisma query having no `select` clause, check whether a later `.map()` in the route re-shapes the response and drops it — read `src/app/api/chapters/[chapterId]/slide-definitions/route.ts` past line 200 for the final response construction before concluding it's present.

- [ ] **Step 2: Add the field to the TS interface**

In `src/hooks/useSlideDefinitions.ts`, add to the `SlideDefinition` interface (after `isCustom: boolean;`, line 17):

```typescript
  /** Per-slide layout override — null means "inherit the chapter's active layout". */
  masterLayoutId: string | null;
```

- [ ] **Step 3: Run tsc, confirm this error is gone**

Run: `npx tsc --noEmit`
Expected: the `LayoutsEditor.tsx:379` error is gone; the `onApplyToAllSlides` error remains (fixed in Step 4-6 below).

- [ ] **Step 4: Read what `onApplyToAllSlides` is supposed to do**

In `LayoutsEditor.tsx` around line 545-576 (per the earlier grep), read the full definition of the function passed as `onApplyToAllSlides`. Confirm its exact signature (parameters, return type — the grep showed `async (id, name) => {...}`, confirm the real parameter types by reading the surrounding code, don't guess).

- [ ] **Step 5: Add the prop to `EditorToolbar`'s type and consume it**

In `EditorToolbar.tsx`, add to the props destructuring (near `onTargetSelectionChange`, line 72) and the type (near line 91):

```typescript
  onApplyToAllSlides,
```
```typescript
  onApplyToAllSlides?: (id: string, name: string) => Promise<void>; // match the exact signature confirmed in Step 4 — adjust types if they differ from this sketch
```

Then find (or add, if genuinely missing) the button/UI element in `EditorToolbar.tsx` that should call it — search the file for any existing "Apply to all slides" button text or similar that calls a local no-op instead of this prop. If no such button exists yet, this prop was wired one layer too early (parent passes it down but no child UI triggers it yet) — add a small button next to the target-layout dropdown:

```typescript
{onApplyToAllSlides ? (
  <button
    type="button"
    onClick={() => onApplyToAllSlides(/* the exact args confirmed in Step 4 */)}
    title="Apply the current layout to all matching slides"
    style={{ /* match this toolbar's existing button style — copy from a neighboring button rather than inventing new styling */ }}
  >
    Apply to All Slides
  </button>
) : null}
```

- [ ] **Step 6: Run tsc, confirm both errors are gone**

Run: `npx tsc --noEmit`
Expected: zero errors.

- [ ] **Step 7: Commit**

```bash
git add src/hooks/useSlideDefinitions.ts src/app/layouts/components/EditorToolbar.tsx
git commit -m "fix(layouts): wire up masterLayoutId type and onApplyToAllSlides prop for target-layout picker"
```

---

### Task 3: End-to-end verification against the user's actual ask

**Files:** none — verification only, plus a possible small follow-up if a gap is found.

- [ ] **Step 1:** `npm run dev`, open `/layouts` for a chapter with more than one saved layout for the same slide type.
- [ ] **Step 2:** Use the "Target" dropdown (top toolbar, per the user's screenshot: "Target: All Slides (126)") to switch scope to something narrower (e.g. a single custom slide), confirm the layout picker lets you assign a *specific* layout to a *specific* slide, distinct from the chapter's default.
- [ ] **Step 3:** Reload the page. Confirm the per-slide override persists (the hydration effect in `LayoutsEditor.tsx:376-390` should reconstruct the same selection from `slides` on load).
- [ ] **Step 4:** Generate a preview/PPT for that chapter and confirm the overridden slide actually renders with the assigned layout, not the chapter default.
- [ ] **Step 5:** Report back to the user with what you found: does the existing dropdown do exactly what they asked (per-slide layout choice), or is there a genuine gap (e.g., `CUSTOM` scope exists but the UI for picking *individual* slides one at a time is clunky/missing)? If a real gap surfaces, stop here and describe it precisely rather than guessing a fix — this plan's scope is "finish what's there," not "redesign the picker."

- [ ] **Step 6: Run full regression**

Run: `npx tsc --noEmit && npm run lint && npm run test:unit && npx playwright test tests/layouts-editor-flow.spec.ts`
Expected: all green.

No commit for this task unless Step 5 surfaces a small, well-scoped fix — in that case, treat it as its own follow-up task with its own TDD cycle, not folded silently into this one.

---

### Task 4: "+ Add Layout" per-row action in the Slide Manager list

This is the actual, concrete ask (confirmed against a screenshot of `src/app/(dashboard)/slide-manager/page.tsx`'s row action cluster: Eye / Pencil / "Move to section" (`FolderInput`) / Copy / `Switch`). It's a **different, simpler** surface than the Layout Editor's bulk "Target" dropdown from Tasks 1-3 — this lets an admin assign a layout to one specific slide directly from the list, without opening the Layout Editor at all.

**Files:**
- Modify: `src/hooks/useSlideDefinitions.ts:100` (`useUpdateSlide`'s mutation payload type)
- Modify: `src/app/(dashboard)/slide-manager/page.tsx` (new `LayoutPickerDialog` + button in the row action cluster, ~line 428, right before the `Copy`/clone button)
- Test: `src/app/(dashboard)/slide-manager/__tests__/add-layout-action.test.tsx` (this directory already has test files following a `use client` component test pattern — read `r10-add-slide-universal-title.test.tsx` first and match its setup/mocking style exactly)

**Interfaces:**
- Consumes: `GET /api/master-layout?chapterId=...` (confirm exact query param name by reading `src/app/api/master-layout/route.ts` before use) to list this chapter's saved layouts; `useUpdateSlide(chapterId)` mutation (existing hook, `useSlideDefinitions.ts:97-114`) to persist the choice; the already-existing `PUT /api/chapters/[chapterId]/slide-definitions/[slideId]` route, which **already** accepts `masterLayoutId: z.string().nullable().optional()` (confirmed at `slide-definitions/[slideId]/route.ts:26`) — no backend change needed for this task, only front-end wiring.
- Produces: nothing new for later tasks — this is the last task in the plan.

- [ ] **Step 1: Confirm the layouts-list endpoint's shape**

Read `src/app/api/master-layout/route.ts` in full. Confirm: does `GET` accept a `chapterId` query param and return `{ layouts: { id: string; name: string }[] }` (or similar)? Note the exact field names — don't guess them in Step 3.

- [ ] **Step 2: Widen `useUpdateSlide`'s payload type**

In `src/hooks/useSlideDefinitions.ts:100`, change:

```typescript
mutationFn: async ({ slideId, ...data }: { slideId: string; label?: string; isEnabled?: boolean; section?: string; config?: Record<string, unknown> }) => {
```

to:

```typescript
mutationFn: async ({ slideId, ...data }: { slideId: string; label?: string; isEnabled?: boolean; section?: string; config?: Record<string, unknown>; masterLayoutId?: string | null }) => {
```

No other change in this function — `data` is already spread directly into the request body, so `masterLayoutId` passes through unchanged.

- [ ] **Step 3: Write the failing test**

```typescript
// src/app/(dashboard)/slide-manager/__tests__/add-layout-action.test.tsx
// Match the exact render/mock setup used by r10-add-slide-universal-title.test.tsx —
// read that file first and copy its provider wrapping, fetch-mocking, and
// query-client setup verbatim rather than reinventing it here.

it("shows an Add Layout button per row, opens a picker, and saves the chosen layout", async () => {
  // 1. Mock GET /api/chapters/:id/slide-definitions to return one slide.
  // 2. Mock GET /api/master-layout?chapterId=... to return two layouts:
  //    [{ id: "layout-1", name: "Classic Title" }, { id: "layout-2", name: "Bold Title" }].
  // 3. Mock PUT /api/chapters/:id/slide-definitions/:slideId to accept
  //    { masterLayoutId: "layout-2" } and return 200.
  // 4. Render the page, click the "Add Layout" button on the slide's row.
  // 5. Confirm the picker dialog shows both layout names.
  // 6. Click "Bold Title", confirm the PUT mock was called with
  //    { masterLayoutId: "layout-2" }.
});
```

- [ ] **Step 4: Run test to verify it fails**

Run: `npm run test:unit -- add-layout-action`
Expected: FAIL — no "Add Layout" button exists yet.

- [ ] **Step 5: Implement the button + dialog**

In `page.tsx`, import `LayoutGrid` is already imported (line 91) but unused for this purpose — reuse it. Add state for the open dialog (co-locate near the component's other per-row dialog state, e.g. wherever `SlideContentPanel`'s open/close state lives) and a query to fetch layouts (`useQuery(["master-layouts", chapterId], () => fetch(...).then(r => r.json()))`, gated `enabled: dialogOpenForSlideId !== null` so it only fetches when the picker is actually open).

Add the button in the row action cluster, right before the `Copy`/clone button (`page.tsx:428`):

```typescript
<Button
  variant="ghost"
  size="sm"
  onPointerDown={(e) => e.stopPropagation()}
  onClick={(e) => {
    e.stopPropagation();
    setLayoutPickerSlideId(slide.id);
  }}
  disabled={isPending}
  aria-label={`Add layout for ${slide.label}`}
  title="Add Layout"
  className="h-11 w-11 sm:h-7 sm:w-7 p-0 cursor-pointer text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
>
  <LayoutGrid className="h-3.5 w-3.5" />
</Button>
```

Add the dialog (once per page, not per row — mirrors how `SlideContentPanel`/`SlidePreviewPanel` are presumably single instances driven by an "open for slide X" id state; read how those two panels are wired for the exact pattern to copy):

```typescript
<Dialog open={layoutPickerSlideId !== null} onOpenChange={(open) => !open && setLayoutPickerSlideId(null)}>
  <DialogContent>
    <DialogHeader>
      <DialogTitle>Choose a layout for this slide</DialogTitle>
    </DialogHeader>
    <div className="flex flex-col gap-2">
      {layoutsQuery.data?.layouts.map((layout) => (
        <Button
          key={layout.id}
          variant="outline"
          className="justify-start"
          onClick={() => {
            updateSlide.mutate(
              { slideId: layoutPickerSlideId!, masterLayoutId: layout.id },
              { onSuccess: () => setLayoutPickerSlideId(null) },
            );
          }}
        >
          {layout.name}
        </Button>
      ))}
    </div>
  </DialogContent>
</Dialog>
```

(Match field names exactly to what Step 1 confirmed — the sketch above assumes `{ layouts: { id, name }[] }`; adjust if the real shape differs.)

- [ ] **Step 6: Run test to verify it passes**

Run: `npm run test:unit -- add-layout-action`
Expected: PASS

- [ ] **Step 7: Manual verification**

`npm run dev`, open Slide Manager, click the new layout-grid icon on a row, confirm the dialog lists this chapter's saved layouts, pick one, confirm the row's state updates (and, per Task 3's verification, that generating a PPT for that slide now uses the picked layout).

- [ ] **Step 8: Full regression**

Run: `npx tsc --noEmit && npm run lint && npm run test:unit`
Expected: all green, zero new errors.

- [ ] **Step 9: Commit**

```bash
git add src/hooks/useSlideDefinitions.ts "src/app/(dashboard)/slide-manager/page.tsx" \
  "src/app/(dashboard)/slide-manager/__tests__/add-layout-action.test.tsx"
git commit -m "feat(slide-manager): add a per-row Add Layout action to assign a layout to a single slide"
```

---

## Self-Review Checklist

- [ ] Spec coverage: read-before-touching (Task 1), both concrete `tsc` errors fixed (Task 2), end-to-end proof against the user's literal request (Task 3), per-row "+ Add Layout" action in Slide Manager (Task 4).
- [ ] No duplicate mechanism introduced — Tasks 1-3 touch only `useSlideDefinitions.ts` and `EditorToolbar.tsx`; Task 4 touches `useSlideDefinitions.ts` (same file, additive) and `slide-manager/page.tsx`. Confirm via `git diff --stat` that nothing else changed.
- [ ] If Task 3 finds a real gap, it's reported, not silently patched outside TDD discipline.
- [ ] Task 4 reuses the existing single-slide `PUT .../slide-definitions/[slideId]` route rather than the bulk `target-layout` route — confirm no new API route was added for this.
