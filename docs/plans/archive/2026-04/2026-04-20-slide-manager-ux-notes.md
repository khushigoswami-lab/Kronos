# Slide Manager UX Notes — Cross-Section Drag + Clone

**Context:** `src/app/(dashboard)/slide-manager/page.tsx` renders `SlideDefinition` rows grouped by `section`, sortable within section via @dnd-kit. Extending with (1) cross-section drag-drop that rewrites the dropped item's `section` field and position, and (2) per-row Clone action. This note locks decisions before Tasks C2–C5.

## UX decisions (from ui-ux-pro-max)

1. **Drop-target styling — signal receptivity subtly.** While dragging, every section container gets a 1px dashed `border-primary/40` + `bg-primary/5` tint. The section under the pointer upgrades to solid `border-primary` + `bg-primary/10`. No scale/shadow (layout shift violates "stable hover states"). Transition `150ms ease-out`. Respect `prefers-reduced-motion`.
2. **Clone button — inline icon button, next to the drag handle.** Density > discoverability for admin UI. Lucide `Copy` icon, `w-6 h-6`, `aria-label="Clone slide"`, visible on row hover/focus only — keeps rows scannable. Drag handle left; Clone + Delete right.
3. **Clone label — " (Copy)" suffix, auto-incrementing to "(Copy 2)", "(Copy 3)" on collision in same section.** Preserves semantic grouping; numeric IDs are opaque to admins. Check collisions client-side on create.

## Technical approach (from frontend-design)

- **SortableContext strategy:** single shared `DndContext` at page root, one `SortableContext` per section (`verticalListSortingStrategy`). Single-context-spanning-all breaks keyboard nav across sections and prevents empty-section drops. Per-section contexts + shared `DndContext` give keyboard traversal within section plus cross-context drops via `closestCorners`.
- **Droppable region:** add `useDroppable` to each section container (id `section:<name>`) *in addition* to item sortables. Required for empty sections and the space below the last item — `useSortable`-only drops need an item target.
- **Section-change detection:** in `onDragEnd`, resolve `over.id`. If it starts with `section:`, target = suffix, insert at end. Otherwise look up target item's section. If `active.data.current.section !== targetSection`, emit a section-change mutation (update `section` field + reorder). Use `onDragOver` for optimistic cross-container reordering (standard dnd-kit multi-container pattern).

## Implementation checklist (Tasks C2–C5)

- [ ] Single `DndContext`; one `SortableContext` per section; `useDroppable` on each section container id `section:<name>`.
- [ ] Dashed receptive + solid hover styling on section containers during drag; reduced-motion safe.
- [ ] `onDragOver` cross-container reordering; `onDragEnd` commits section + position to backend.
- [ ] Row-level `Copy` icon button (hover/focus-visible); label suffix `(Copy)` with `(Copy N)` collision fallback.
- [ ] Keyboard drag-drop verified across sections; empty section accepts drops.
