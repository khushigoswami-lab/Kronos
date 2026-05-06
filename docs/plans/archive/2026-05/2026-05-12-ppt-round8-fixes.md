# PPT Round 8 — Slide-Manager Drag Reliability + Sticky Save Bar

> **Mode**: Planning only. Execution + verification happen in a SEPARATE fresh chat (same pattern as Rounds 6 + 7).
>
> **Predecessor**: Round 7 ([docs/plans/archive/2026-05/2026-05-08-ppt-round7-fixes.md](./archive/2026-05/2026-05-08-ppt-round7-fixes.md)) shipped + archived. Latest gitlab/main HEAD: `30a8688`. Round 8 covers ONE UI fix: make /slide-manager drag-and-drop the single source of truth for slide ordering, with a discoverable explicit-Save UX modeled on /designations.

---

## Context

User reported: *"Power team announcement is coming at the end rather than where it is dragged"*. Initial planning pass scoped this as TWO MRs — a Kronos SQL data fix (move `slide_80c_powerteam_announcement` from displayOrder 151 to 125) PLUS a UI investigation. After audit + user discussion (2026-05-12 → 2026-05-13), the plan is reduced to ONE MR with a different shape:

> *"Each drag should work perfectly in the UI and same should be the case for ppt no changes should happen. Since dragging slide manager is the actual engine for this nothing else. I dont want to write based of the db rather when generating would be fine I guess. So if we swap or move I would rather ask that a save button similar to https://kronos.letsdoitsmartly.com/designations Pops up if needed so that the member also knows what to do."*

User-locked direction:
1. **Drop the SQL fix.** Don't write one-off DB migrations to fix individual ordering issues. The Kronos Powerteam misplacement gets corrected by the chapter admin manually dragging it in /slide-manager after this MR ships.
2. **Drag is the only reordering engine.** /slide-manager drag-and-drop must be reliable for any slide → any position, including across sections.
3. **Explicit Save with a sticky pop-up bar.** Drag stages changes locally; a save bar pops up like /designations' so the admin clearly knows there's pending work and what action to take.

What's already in place (verified 2026-05-12 against gitlab/main `30a8688`):
- /slide-manager already stages drag changes in `localSlides` + tracks `hasUnsavedChanges`. Save flow batches `reorderSlides.mutateAsync(localSlides.map(s => s.id))` then per-slide `updateSlide.mutateAsync({ section, isEnabled })` for fields whose local value differs from the server's.
- /designations uses a generic, drop-in `<UnsavedChangesBar />` component at [src/components/layout/UnsavedChangesBar.tsx](../../src/components/layout/UnsavedChangesBar.tsx). Sticky pop-up, only renders when `hasChanges=true`, includes Cmd/Ctrl+S, `beforeunload` guard, success flash, change-count badge, accessible labels.
- The current /slide-manager Save UX uses INLINE Save / Discard buttons in the page header (page.tsx:760-770). Those buttons get scrolled past as the user drags, so they're missable — a likely contributor to the user's "Save? what Save?" experience.

The intended outcome:
- Replace inline Save/Discard buttons with the same `<UnsavedChangesBar />` /designations uses.
- Reproduce + fix any real drag-and-drop or save-pipeline bug uncovered by deterministic local repro.
- Verify: drag any slide (within a section, across sections) → bar appears with change count → Save → DB persists → reload shows the new position → deck regen reflects it.
- After deploy, the user drags Powerteam Announcement from its current position (151) into the Announcements section between Birthday and Door Prizes themselves. No SQL needed.

---

## Pre-flight — DONE during planning (2026-05-12 → 2026-05-13). Locked baseline below.

All discovery completed during this planning turn. Execution chat needs ZERO additional lookups before Wave A. If > 24h has elapsed since 2026-05-13, dispatch a quick re-verify (gitlab/main HEAD + drag flow at the same line numbers).

### Locked baseline

**A. gitlab/main HEAD**: `30a8688` (Round 7 final + post-Round-7 standalone-suppress regression fix).

**B. Kronos prod DB state for the Powerteam scenario** (informational; no SQL fix this round):

```
displayOrder | slideKey                          | label                  | section        | isEnabled
124          | slide_03a_birthdays               | Birthday Announcement  | Announcements  | f
140          | slide_88_door_prizes              | Door Prizes            | Final Closing  | t
151          | slide_80c_powerteam_announcement  | Powerteam Announcement | Announcements  | t   ← misplaced
```

User will move Powerteam to the slot between Birthday (124) and whatever the next Announcements slide is, manually via drag, after this MR ships.

**C. Code state** (gitlab/main `30a8688`):

| File | Current state | M28 touch? |
|---|---|---|
| [src/app/(dashboard)/slide-manager/page.tsx](../../src/app/\(dashboard\)/slide-manager/page.tsx) | One global `<DndContext>` at line 981 (`closestCorners` collision); per-section `<SortableContext>` at line 382; per-section `useDroppable` at lines 356-357 (`section:${section}`); `handleDragEnd` lines 620-663 stages drag via `setLocalSlides` + `setHasUnsavedChanges(true)` (no auto-save); `handleSave` lines 682-710 fires reorder then per-slide section/isEnabled updates; Save / Discard buttons render INLINE at lines 760-770 conditional on `hasUnsavedChanges` | YES — replace inline Save/Discard with `<UnsavedChangesBar />`; investigate + fix any drag bug |
| [src/components/layout/UnsavedChangesBar.tsx](../../src/components/layout/UnsavedChangesBar.tsx) | Already exists. Generic, prop-driven (`hasChanges`, `changeCount`, `isSaving`, `canSave`, `disabledReason`, `onSave`). Sticky positioning, mobile bottom / desktop top, Cmd/Ctrl+S, `beforeunload` guard, success flash, change-count label, error ring when `!canSave` | NO — drop-in import only |
| [src/app/(dashboard)/designations/page.tsx](../../src/app/\(dashboard\)/designations/page.tsx) | Reference implementation. Uses `<UnsavedChangesBar />` at line 376; tracks `hasChanges` + `baselineAssignments` snapshot; success path = `setHasChanges(false)` + reset baseline + toast | NO — read-only reference |
| [src/lib/designations/count-assignment-changes.ts](../../src/lib/designations/count-assignment-changes.ts) | Pure diff helper for `<UnsavedChangesBar />`'s `changeCount` prop on /designations | NO — Round 8 writes its own slide-flavored variant |
| [src/hooks/useSlideDefinitions.ts](../../src/hooks/useSlideDefinitions.ts) | `useReorderSlides` (lines 110-126) — PUTs `{ orderedIds }`, invalidates query; `useUpdateSlide` (lines 73-89) — PUTs `{ section?, isEnabled?, label?, config? }`, invalidates query | Possibly — if Stage 1 finds cache invalidation timing is the bug |
| [src/app/api/chapters/[chapterId]/slide-definitions/reorder/route.ts](../../src/app/api/chapters/[chapterId]/slide-definitions/reorder/route.ts) | PUT, body `{ orderedIds: string[] }`, sets `displayOrder = idx + 1` for each in a transaction. Does NOT touch `section` (correct) | NO |
| [src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/route.ts](../../src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/route.ts) | PUT, accepts `{ label?, isEnabled?, section?, templateKey?, config? }`. Updates one slide in one Prisma `update` call | NO |

**D. Edit-dialog flow** stays as-is per user direction. The dialog (`SlideContentPanel`) has its own Save button that commits one slide on click. The new sticky bar is for drag-derived changes only — that's the user-locked decision.

**E. Postgres + PPT trigger** (unchanged across rounds):

```
SSH:        ssh bni@192.168.2.25
DB exec:    docker exec -i bni-tlr-db-1 psql -U bni_user -d bni_tlr -c "<sql>"
PPT host:   kronos-ppt-service-1
Latest deck: /app/static/downloads/BNI_Kronos_Meeting_*.pptx
Trigger:    curl -k -X POST -H "Content-Type: application/json" \
              -d '{"chapterId":"612ceca3-d861-473f-981e-45e24f249c9b"}' \
              https://kronos.letsdoitsmartly.com/api/ppt/auto-generate
```

### Drift gate at execution start

If execution runs > 24h after 2026-05-13: spend 1 minute confirming gitlab/main HEAD is still `30a8688` (or whatever's latest) and that page.tsx still has the same `handleDragEnd` / `handleSave` / inline Save block at the documented line numbers. If anything has shifted significantly, surface a one-line delta to user before starting Wave A. Otherwise skip silently.

---

# Round 8 Implementation Plan

## Strategy

ONE MR. The earlier two-MR shape (M27 SQL + M28 UI) is collapsed into M28-only per user direction.

| MR | Branch | Worktree | Changes | Notes |
|---|---|---|---|---|
| **M28** | `fix/slide-manager-staged-save-and-drag` | `.worktrees/r8-slide-manager-save-bar/` | C43 | TWO sub-stages run sequentially in the same worktree: Stage 1 = repro any actual drag/save bug locally; Stage 2 = swap Save UI to `<UnsavedChangesBar />` + apply the targeted patch from Stage 1's findings. |

**Single MR rationale**: the UI redesign (sticky bar) and the drag investigation share a single component file (page.tsx) and benefit from being verified together. Splitting them creates a window where the user-visible "Save" affordance changes twice (once when the bar lands, once if a drag bug fix follows). Bundling avoids that.

**Sequencing**: Stage 1 → Stage 2 within the same MR. Wave A dispatches one execution agent that runs Stage 1 first, then Stage 2 with Stage 1's findings.

### Exact files touched (post-audit, locked 2026-05-13)

| File | Change | Reason |
|---|---|---|
| [src/app/(dashboard)/slide-manager/page.tsx](../../src/app/\(dashboard\)/slide-manager/page.tsx) | (a) Import `UnsavedChangesBar` from `@/components/layout/UnsavedChangesBar`. (b) Remove the inline Save / Discard / "Unsaved changes" badge block at lines ~760-770 + 792. (c) Render `<UnsavedChangesBar hasChanges={hasUnsavedChanges} changeCount={changeCount} isSaving={isSaving} canSave={!isSaving} onSave={handleSave} />` at the page root. (d) Wire a separate `<Button onClick={handleDiscard}>Discard</Button>` somewhere persistent (sticky bar only has Save; Discard goes inline near the page header OR as a secondary slot if the bar is extended — design call in Stage 2). (e) Apply Stage 1's targeted fix if any (likely small adjustment in `handleSave` ordering, `handleDragEnd` collision, or `useReorderSlides`/`useUpdateSlide` invalidation). | Sticky save UX + bug fix |
| [src/lib/slide-manager/count-slide-changes.ts](../../src/lib/slide-manager/count-slide-changes.ts) | **CREATE** — pure helper `countSlideChanges(baseline: SlideRow[], current: SlideRow[]): number` returning the number of slides whose `displayOrder` OR `section` differs between the two arrays (matched by `id`). Drives the bar's `changeCount` badge. | Mirror `count-assignment-changes.ts` pattern |
| [src/hooks/useSlideDefinitions.ts](../../src/hooks/useSlideDefinitions.ts) | Possibly — only if Stage 1 identifies cache-invalidation timing as the bug. Likely shape: align query keys + add an explicit `await refetch()` in the success handler so reorder + section update commit in one batch. | Conditional |
| `tests/unit/r8-slide-manager-save-bar.test.tsx` | **CREATE** — unit tests for `<UnsavedChangesBar />` integration + drag-to-save round-trip + cross-section drag persistence. | TDD evidence |
| `tests/unit/r8-count-slide-changes.test.ts` | **CREATE** — unit tests for `countSlideChanges()` (no diff, displayOrder diff, section diff, multi-slide diff, edge cases). | TDD evidence |

NOT touched:
- `<UnsavedChangesBar />` itself — generic, already correct.
- /designations — reference only, do NOT change.
- `SlideContentPanel` (edit dialog) — its own Save button flow stays as-is per user direction.
- Reorder / updateSlide API routes — both correctly typed; no contract change needed.
- Any catalog file (`meeting_config.py`, `ppt-slides.ts`) — runtime catalog stays identical.
- No DB migration in this MR.

---

## MR M28 — C43 Sticky Save bar + cross-section drag investigation

### Stage 1 — Repro investigation (read-only subagent, ~30 min)

Goal: deterministically reproduce the user's "drag doesn't persist" symptom in the local dev stack so Stage 2 has a known root cause.

Steps:
1. Spin up local dev stack: `docker compose up -d db && npm run dev`. Hit http://localhost:3000/slide-manager.
2. Pick a small chapter (or seed one) with at least 5 slides spread across 2+ sections.
3. **Drag scenario A — within section**: drag slide #2 to slide #4's slot. Click Save. Reload. Confirm the new order persists.
4. **Drag scenario B — across sections**: drag a slide from Section X to Section Y. Click Save. Reload. Confirm the slide is now in Section Y, not Section X.
5. **Drag scenario C — drop on empty section**: drag a slide onto a section header / empty section drop zone. Click Save. Reload. Confirm placement.
6. For each scenario, instrument the flow with temporary `console.log` (or React DevTools) to verify EACH of:
   - (a) Visual drag works (slide visually moves during drag).
   - (b) `handleDragEnd` fires with the expected `active.id` + `over.id`.
   - (c) `localSlides` actually updates (new index AND new section).
   - (d) `setHasUnsavedChanges(true)` fires.
   - (e) On Save click, `reorderSlides.mutateAsync` is called and returns 200.
   - (f) For cross-section: `updateSlide.mutateAsync({ section })` is called for the moved slide and returns 200.
   - (g) On reload, the GET /api/chapters/.../slide-definitions response shows the slide with the new `section` AND `displayOrder`.
   - (h) The /slide-manager UI renders the slide in the new section group.
   - (i) Triggering deck regen places the slide at the new position.
7. The first failed step is the bug location.
8. Cross-check candidates the audit suggests:
   - **Save-flow ordering**: `handleSave` calls `reorderSlides.mutateAsync` first then `updateSlide.mutateAsync` for section changes. If reorder's onSuccess invalidates the query and the UI refetches BEFORE the section update lands, the just-moved slide flashes back to its old section.
   - **Cache invalidation**: `useReorderSlides` and `useUpdateSlide` each invalidate independently. If query keys differ subtly (chapterId vs not, exact-match vs prefix), one might miss.
   - **Collision detection**: `closestCorners` may not pick the cross-section drop reliably when sections are tall — the algorithm may snap to the nearest sortable item in the SAME section instead of the section drop zone. Switch to `pointerWithin` or a layered detector.
   - **Drop-zone visual feedback missing**: section's `useDroppable` returns `isOver` (page.tsx:357) but if the section group doesn't render any visual change for `isOver=true`, the user can't tell the drop is registering. Cosmetic but causes "drag doesn't work" reports.
   - **Stale closure**: `handleSave` reads `localSlides` from a closure that may not have the latest state if multiple drags fire rapidly back-to-back.

Subagent reports the failed step + the matching root-cause candidate + a minimal repro recipe. NO code changes in Stage 1.

### Stage 2 — Patch + sticky-bar redesign (write subagent)

Stage 2 ships a single MR containing both fixes. TDD: write failing tests for both halves first, then implement.

**Half A — UnsavedChangesBar adoption** (always):

1. Create `src/lib/slide-manager/count-slide-changes.ts` with the pure diff helper. Include unit tests in `tests/unit/r8-count-slide-changes.test.ts`.
2. In page.tsx:
   - Snapshot the SERVER state into a `baselineSlides` ref / state when the slides query first resolves AND on every successful save.
   - Compute `changeCount = countSlideChanges(baselineSlides, localSlides)` via `useMemo`.
   - Replace the inline Save / Discard / "Unsaved changes" badge block (page.tsx:760-770 + 792) with a `<UnsavedChangesBar hasChanges={hasUnsavedChanges} changeCount={changeCount} isSaving={reorderSlides.isPending || updateSlide.isPending} canSave={true} onSave={handleSave} />` rendered at the page root (outside any scrollable container).
   - Keep a Discard control. Two acceptable shapes — Stage 2 picks one:
     - **A1** (preferred): inline `<Button variant="ghost" onClick={handleDiscard}>Discard</Button>` near the page title, visible only when `hasUnsavedChanges`. Doesn't fight the bar; matches the /designations layout where Discard isn't in the bar either.
     - **A2**: extend `<UnsavedChangesBar />` to accept an optional `onDiscard` prop + render a secondary button. Bigger change to a shared component — only do this if A1 looks visually wrong on mobile.
   - On successful save, set `baselineSlides = localSlides` so `changeCount` resets to 0 and the bar fades.
3. Toast on save success ("Slide order saved") + on save error.
4. Verify Cmd/Ctrl+S triggers `handleSave` (the bar's keyboard listener handles this — just confirm `canSave` stays true while the user has work pending).
5. Verify `beforeunload` warns when closing the tab with unsaved drag work (the bar handles this).

**Half B — targeted bug fix** (whatever Stage 1 identified):

Likely shapes per Stage 1 findings:

- **Save-flow ordering bug** → restructure `handleSave`:
  - Compute the diff (which slides changed `section` or `isEnabled`) FIRST, snapshot it.
  - Fire all per-slide `updateSlide.mutateAsync` calls in parallel via `Promise.all`.
  - AFTER they all resolve, fire `reorderSlides.mutateAsync(localSlides.map(s => s.id))`.
  - On reorder's onSuccess, refetch the slides query once.
  - Rationale: section changes complete before reorder triggers any cache invalidation.
- **Cache invalidation timing bug** → in `useReorderSlides` + `useUpdateSlide`, ensure both use the same `["slide-definitions", chapterId]` query key, and the success handler for the LAST mutation in the save batch is the one that calls `queryClient.invalidateQueries`.
- **Collision detection bug** → switch `<DndContext collisionDetection={closestCorners}>` to `collisionDetection={pointerWithin}` OR a layered detector that prefers section-zone hits over slide-zone hits.
- **Drop-zone visual bug** → in the section-group render, when the section's `useDroppable.isOver === true`, apply a visible affordance (border highlight + background tint + an inline "drop here to move into <section>" label).
- **Stale closure bug** → wrap `handleSave` in `useCallback([localSlides, ...])` OR read the latest state via a ref.

In all cases, write a TDD test in `tests/unit/r8-slide-manager-save-bar.test.tsx`:
1. Mocked queries return a baseline snapshot.
2. Render `<AdminSlideManagerPage>`.
3. Assert: bar is NOT visible initially (`hasChanges=false`).
4. Simulate a cross-section drag via dnd-kit's testing helpers OR a direct call to `handleDragEnd` with a synthetic event from `Section A → Section B`.
5. Assert: bar IS visible with `changeCount === 1`.
6. Click Save (or `act(() => handleSave())`).
7. Assert: `reorderSlides` mutation called with new order; `updateSlide` mutation called with `{ section: 'B' }` for the moved slide; calls happen in the order required by Stage 2's fix.
8. Assert: bar disappears after save resolves.
9. Cmd/Ctrl+S test: assert pressing the shortcut while `hasChanges=true` triggers `handleSave`.
10. `beforeunload` test: assert `e.returnValue` is set when `hasChanges=true`.

### Verification (after merge + prod deploy)

Manual UI verification on prod (https://kronos.letsdoitsmartly.com):

1. **Sticky bar shows up**: open /slide-manager, drag any slide. Sticky bar appears with "1 unsaved change" (or similar) at top of viewport on desktop / bottom on mobile. Inline Save/Discard buttons are GONE from the page header.
2. **Drag-within-section round-trip**: drag a slide within a section to a new position → Save → reload → new order persists.
3. **Drag-across-section round-trip**: drag a slide from Section A to Section B → Save → reload → slide in Section B group with correct displayOrder.
4. **Powerteam fix (USER-DRIVEN)**: chapter admin (or execution agent for verification) drags `slide_80c_powerteam_announcement` from displayOrder 151 into the Announcements section between Birthday Announcement and the next slide → Save → reload → confirm Powerteam now in Announcements at the chosen slot.
5. **Cmd/Ctrl+S**: drag, then press Ctrl+S → Save fires.
6. **Close-tab guard**: drag, then attempt to close the tab → browser confirmation prompt fires.
7. **Discard**: drag, click Discard → `localSlides` reverts to baseline → bar disappears.
8. **Deck regenerate**: trigger fresh deck via the auto-generate POST. python-pptx-inspect the resulting deck. Powerteam appears at its new position. Other slides render unchanged from pre-fix.
9. **DB confirm**:
   ```bash
   ssh bni@192.168.2.25 'docker exec -i bni-tlr-db-1 psql -U bni_user -d bni_tlr -c "
     SELECT \"slideKey\", \"section\", \"displayOrder\"
     FROM \"SlideDefinition\"
     WHERE \"chapterId\" = (SELECT id FROM \"Chapter\" WHERE slug='\''kronos'\'')
       AND \"slideKey\" = '\''slide_80c_powerteam_announcement'\'';"'
   ```
   Confirm the row reflects the post-drag position.

**Regression gate** — none of these may break:
- Round 4 M8 Power Slot interleave (5 media items still inside Weekly Presentation block).
- Round 4 M9 FFF interleave (cards between R&T members; no standalone duplicate after Round 7's re-suppression).
- Round 6 M19 cloned-slide title default ("President Announcement" still on cloned rows).
- Round 6 M22 Add Slide blank dialog (still works; no regression in 4-field shape).
- Round 6 M24 Kronos Weekly displayOrder block (66-72 stays the same; nothing in this MR shifts it).
- Round 7 M25 Education Slot multi-asset dispatch.
- /slide-manager edit dialog (`SlideContentPanel`) — its own Save button stays per user direction; the new sticky bar does NOT swallow the dialog Save.
- /designations — its `<UnsavedChangesBar />` use case stays untouched.
- Drag-within-section (Round 5 M13 invariant) still works.
- Enable/disable toggles (`handleToggle`) still work AND mark the bar dirty if user wants drag-only — execution decides per Stage 2: either include `isEnabled` toggles in the bar's `changeCount` (consistent with current `handleSave` shape) or keep toggles auto-saving (separate from drag). Default per user message ("drag is the engine"): keep toggles inside the bar's batch since that mirrors the existing staged behavior. If that adds complexity, fall back to dragging-only.

### M28 pre-push gate + push + MR

```bash
cd .worktrees/r8-slide-manager-save-bar
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
git push -u gitlab fix/slide-manager-staged-save-and-drag
curl -k -s -X POST "https://192.168.2.30/api/v4/projects/1/merge_requests" \
  -H "PRIVATE-TOKEN: $GITLAB_TOKEN" -H "Content-Type: application/json" \
  -d '{"source_branch":"fix/slide-manager-staged-save-and-drag","target_branch":"main",
       "title":"fix(slide-manager): C43 sticky Save bar + reliable cross-section drag",
       "description":"See plan section M28.","remove_source_branch":true}'
```

---

## End-to-end verification (after M28 deployed)

Run autonomously by the execution chat (no user pause).

1. **Bar UX live**: Hit /slide-manager on prod. Drag any slide. Sticky bar shows. Inline Save/Discard buttons gone.
2. **Drag round-trip**: drag a slide within section → Save → reload → persists. Drag across sections → Save → reload → persists.
3. **Powerteam drag fix**: from /slide-manager, drag `slide_80c_powerteam_announcement` to its target Announcements slot, click Save, regenerate the deck, confirm new position via python-pptx scan and DB query.
4. **Regression gate**: every prior-round invariant (listed in M28 Verification) still passes. No drift on /designations, /ppt-builder, /slide-manager edit-dialog flows.

If any step fails: dispatch a fix subagent, ship a hotfix MR, re-verify. No user pause.

---

## Cross-cutting "trap files"

- [src/app/(dashboard)/slide-manager/page.tsx](../../src/app/\(dashboard\)/slide-manager/page.tsx) (M28) — narrow scope to the Save UI block + handleSave/handleDragEnd if Stage 1 found a real bug. Do NOT touch the slide list rendering, AddSlideDialog, edit dialog (`SlideContentPanel`), enable/disable handler.
- [src/components/layout/UnsavedChangesBar.tsx](../../src/components/layout/UnsavedChangesBar.tsx) — generic; do NOT modify unless Stage 2 picks the A2 shape (extend with `onDiscard` prop). If extended, also re-verify /designations still looks correct (it passes `undefined`).
- [src/hooks/useSlideDefinitions.ts](../../src/hooks/useSlideDefinitions.ts) — touch only if Stage 1 identifies cache invalidation as the bug. Coordinate query keys; any change must be consistent across `useReorderSlides`, `useUpdateSlide`, and the slides list hook.
- No DB migration in this round. No Python/PPT-service touch. No /designations touch.

---

## Required reading for the execution chat

- [docs/plans/archive/2026-05/2026-05-08-ppt-round7-fixes.md](./archive/2026-05/2026-05-08-ppt-round7-fixes.md) — Round 7 baseline.
- [docs/plans/archive/2026-05/2026-05-05-ppt-round6-fixes.md](./archive/2026-05/2026-05-05-ppt-round6-fixes.md) — Round 6 M13/M14 drag-reorder context.
- [src/app/(dashboard)/slide-manager/page.tsx](../../src/app/\(dashboard\)/slide-manager/page.tsx) — read in full once.
- [src/app/(dashboard)/designations/page.tsx](../../src/app/\(dashboard\)/designations/page.tsx) — `<UnsavedChangesBar />` integration reference. Especially lines 184-200 (baseline snapshot pattern) + lines 308-333 (`handleSave`) + line 376 (bar render).
- [src/components/layout/UnsavedChangesBar.tsx](../../src/components/layout/UnsavedChangesBar.tsx) — props + behavior.
- [src/lib/designations/count-assignment-changes.ts](../../src/lib/designations/count-assignment-changes.ts) — pattern for `countSlideChanges()` helper.
- [src/hooks/useSlideDefinitions.ts](../../src/hooks/useSlideDefinitions.ts) — mutation hooks + cache invalidation.
- [docs/AGENT_EXECUTION_GUIDE.md](../AGENT_EXECUTION_GUIDE.md) — worktree + MR + deploy patterns.

---

## Skill stack (mandatory — invoke aggressively)

- `superpowers:using-superpowers`
- `superpowers:executing-plans` — read this plan as the spec; do not re-plan.
- `superpowers:using-git-worktrees`
- `superpowers:subagent-driven-development` — orchestrator mode. M28 dispatches TWO sequential subagents within the same worktree: Stage 1 read-only repro, Stage 2 fix.
- `superpowers:dispatching-parallel-agents` — relevant only if a hotfix is needed during End-to-end verification (parallel diagnose + fix).
- `superpowers:test-driven-development` — red-green: failing tests first for the bar integration AND for the bug fix path Stage 1 identified.
- `superpowers:verification-before-completion` — manual prod drag round-trip is mandatory before claiming success.
- `superpowers:debugging` — Stage 1 needs systematic narrowing to identify the failure step; this skill is the playbook.
- `frontend-design:frontend-design` — applied to the bar adoption + any drop-zone visual feedback fix Stage 2 makes.
- `ui-ux-pro-max` — applied to: (a) the discard button placement (A1 vs A2 decision); (b) the cross-section drag affordance review; (c) ensuring the sticky bar copy + change-count reads cleanly ("3 unsaved changes" vs "Reorder pending").

### Skill use cheat sheet

| Stage | Subagent-driven | TDD | Verify-before-complete | Parallel-dispatch | UI design |
|---|---|---|---|---|---|
| Stage 1 (repro) | yes (1 read-only subagent) | n/a (investigation) | n/a (Stage 2 verifies) | n/a | n/a |
| Stage 2 (fix + bar) | yes (1 write subagent) | yes (bar integration tests + bug-fix tests + countSlideChanges tests) | yes (full prod manual round-trip) | n/a | **YES — frontend-design + ui-ux-pro-max** |

---

## Execution discipline

- ALL coding, testing, verification done by subagents only. Main agent stays orchestrator.
- No raw deck inspection in main context. Subagents return concise summaries.
- **AUTONOMY MANDATE**: do NOT wait for user verification. Self-verify via:
  - `curl -k https://kronos.letsdoitsmartly.com/...` for HTTP API.
  - SSH DB queries (Postgres connection above).
  - GitLab pipeline polling at `https://192.168.2.30/api/v4/projects/1/pipelines/<id>` (with `-k` + `PRIVATE-TOKEN`).
  - python-pptx inspection inside `kronos-ppt-service-1` for deck regression checks.
  - Headless browser drag automation (Playwright is already a dev dep) for the prod drag verification — record + report.
- Pre-flight is DONE during planning. Drift gate at execution start only if > 24h elapsed.
- Surface ONE final report to user when MR is merged, deployed, and end-to-end verification passes.
- After MR merges + verifies: update memory per [docs/AGENT_EXECUTION_GUIDE.md](../AGENT_EXECUTION_GUIDE.md). Mark Round 8 RESOLVED in `project_pending_features.md` with note: "drag-and-drop now the only ordering mechanism; no more one-off SQL displayOrder fixes".
- **Carve-out**: still pause for user confirmation before genuinely destructive actions (`git push --force` to main, `DROP TABLE`, `rm -rf` outside worktrees, etc.) per CLAUDE.md.

---

## Open items — ALL RESOLVED 2026-05-13

| Item | Resolution | Locked into plan |
|---|---|---|
| SQL fix for Powerteam | DROPPED. User will manually drag after this MR. | Strategy + M28 Verification step 4 |
| Save UX shape | Reuse `<UnsavedChangesBar />` from /designations. Generic, drop-in. | M28 file table + Stage 2 Half A |
| Edit-dialog flow | Stays as-is. Sticky bar covers drag-derived changes; dialog has its own Save. | M28 file table + Trap Files |
| Discard placement | Inline button near page title (A1) preferred; only escalate to extending `<UnsavedChangesBar />` (A2) if A1 looks wrong on mobile. | Stage 2 Half A |
| Toggle (enable/disable) inside the bar's batch | Default: stays inside the existing staged batch (matches current `handleSave` which already updates `isEnabled` for changed slides). | M28 Verification regression gate |
| Drag-bug root cause | Stage 1's job. 5 candidates identified (save-flow ordering, cache invalidation, collision detection, drop-zone visual, stale closure). | Stage 1 + Stage 2 Half B |

---

## Post-merge cleanup

1. Move this plan to `docs/plans/archive/2026-05/` once the MR verifies in prod.
2. Update `MEMORY.md` + `project_pending_features.md` with Round 8 shipped state. Add a short note on the new convention: "/slide-manager drag is the only ordering tool; do not write SQL fixes for displayOrder issues unless drag is broken AND a hotfix is impossible."
3. If user has more changes coming, start Round 9.

---

## Fresh-chat execution prompt (paste into a new Claude Code chat in d:\Projects\GoGreen)

> Execute Round 8 of PPT fixes per the plan at `docs/plans/2026-05-12-ppt-round8-fixes.md`. Round 7 (commit baseline post-M26 = `30a8688`) is fully shipped + verified. ONE MR to ship: M28 (sticky `<UnsavedChangesBar />` adoption in /slide-manager + investigate-then-fix any cross-section drag bug). No SQL migration this round — drag is the single source of truth for slide ordering going forward.
>
> **Step 0 — Skill stack** (mandatory):
> - `superpowers:using-superpowers`
> - `superpowers:executing-plans` (read the plan as spec; do NOT re-plan)
> - `superpowers:using-git-worktrees`
> - `superpowers:subagent-driven-development` (orchestrator mode — TWO sequential subagents in the same worktree: Stage 1 read-only repro, Stage 2 write fix)
> - `superpowers:dispatching-parallel-agents` (relevant only if a hotfix is needed mid-verification)
> - `superpowers:test-driven-development` (red-green for bar adoption + bug fix + countSlideChanges helper)
> - `superpowers:verification-before-completion`
> - `superpowers:debugging` (Stage 1 systematic repro narrowing)
> - `frontend-design:frontend-design` + `ui-ux-pro-max` (Stage 2 sticky bar polish + Discard placement)
>
> Read [docs/AGENT_EXECUTION_GUIDE.md](docs/AGENT_EXECUTION_GUIDE.md) once at start.
>
> **Step 1 — Pre-flight**: ALREADY DONE during planning (see plan's "Locked baseline" section). If starting within 24h of 2026-05-13, **skip pre-flight entirely**, go to Step 2. If > 24h elapsed, dispatch a quick re-verify (gitlab/main HEAD + page.tsx line numbers for `handleDragEnd` ~620, `handleSave` ~682, inline Save block ~760-770) and diff vs locked baseline; halt and report only if drift detected.
>
> **Step 2 — Wave A**: dispatch ONE worktree subagent at `.worktrees/r8-slide-manager-save-bar/` on branch `fix/slide-manager-staged-save-and-drag`. Subagent runs Stage 1 then Stage 2 sequentially:
> - **Stage 1 (read-only)**: Spin up local dev stack, reproduce drag/save bug per the 7-step diagnostic in plan section M28 Stage 1. Identify failed step + matching root-cause candidate (save-flow ordering / cache invalidation / collision detection / drop-zone visual / stale closure). Report findings.
> - **Stage 2 (write)**: TDD. Create `tests/unit/r8-count-slide-changes.test.ts` + `tests/unit/r8-slide-manager-save-bar.test.tsx` failing first. Implement: (a) `src/lib/slide-manager/count-slide-changes.ts` pure helper; (b) replace inline Save/Discard in [src/app/(dashboard)/slide-manager/page.tsx](src/app/\(dashboard\)/slide-manager/page.tsx) with `<UnsavedChangesBar />` from [src/components/layout/UnsavedChangesBar.tsx](src/components/layout/UnsavedChangesBar.tsx); add inline Discard near page title (shape A1 from plan); (c) targeted bug fix per Stage 1 finding; (d) baseline snapshot reset on save success. Pre-push gate `npm run lint && npx tsc --noEmit && npm run test:unit && npm run build` → push → MR via `https://192.168.2.30/api/v4/projects/1/merge_requests` (curl `-k` + `PRIVATE-TOKEN`) → poll pipeline → merge after green. Branch + MR title in plan.
>
> **Step 3 — End-to-end verification on prod**: after MR merges AND prod deploys (`ssh bni@192.168.2.25 docker compose ps`), execute the 4-step end-to-end checklist from plan's End-to-end section. Use Playwright (already a dev dep) for headless drag-round-trip automation. Trigger fresh deck regen via `curl -k -X POST -H "Content-Type: application/json" -d '{"chapterId":"612ceca3-d861-473f-981e-45e24f249c9b"}' https://kronos.letsdoitsmartly.com/api/ppt/auto-generate`. SSH + python-pptx-inspect for deck regression.
>
> 1. Sticky bar shows on drag; inline Save/Discard removed.
> 2. Drag-within-section + drag-across-section round-trip both persist after reload.
> 3. Powerteam Announcement drag verification: drag `slide_80c_powerteam_announcement` from displayOrder 151 into the Announcements section between Birthday and Door Prizes; confirm DB + deck.
> 4. **REGRESSION GATE**: every prior-round invariant still passes — Power Slot interleave + media embed (R7 C41), FFF interleave + standalone suppress (R7 post-M26), cloned President title (R6 M19), Add Slide blank (R6 M22), Kronos Weekly displayOrder block 66-72 (R6 M24), Education Slot multi-asset dispatch (R7 M25), drag-within-section (R5 M13), edit dialog (`SlideContentPanel`) save flow, /designations bar (untouched).
>
> Postgres: `ssh bni@192.168.2.25 'docker exec -i bni-tlr-db-1 psql -U bni_user -d bni_tlr -c "<sql>"'`.
>
> **AUTONOMY MANDATE — DO NOT WAIT FOR ME**:
> - Do NOT pause on any verification step. Self-verify via `curl -k`, SSH DB, GitLab pipeline polls, python-pptx, Playwright.
> - If a verification step fails: dispatch a fix subagent, ship a hotfix MR, re-verify. No user pause.
> - Update memory + archive the plan to `docs/plans/archive/2026-05/` once all checks pass. Note in memory: "drag-and-drop is the only ordering mechanism; no more one-off SQL displayOrder fixes".
> - Send the user exactly ONE final report at the end (which MR merged + deploy SHA + manual drag round-trip results + Powerteam new position + caveats).
> - **Carve-out**: still pause for confirmation before genuinely destructive actions per CLAUDE.md.
>
> The plan has all file paths, line ranges, props, test names, and verification queries pre-locked. Read it once at start, then execute. Begin with Step 0.
