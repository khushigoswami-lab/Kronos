# PPT Round 9 — Section Block Enforcement + Move-to-Section Menu

> **Mode**: Planning only. Execution + verification happen in a SEPARATE fresh chat (same pattern as Rounds 6 / 7 / 8).
>
> **Predecessor**: Round 8 (sticky `<UnsavedChangesBar />` + drag wiring) shipped + verified end-to-end. Drag persists to DB correctly. The remaining bug is architectural: section grouping in /slide-manager UI ≠ flat displayOrder distribution in DB, so visual position ≠ slide number ≠ deck render position.

---

## Context

User reported after Round 8:

> *"I activated Power Team announcement inside Announcement section between Total Visitors and Final Closing. Slide first showed 294, after drag+save came to 280, still wrong. All slides should be draggable and the slide number should be updated as per their positioning."*

RCA (verified 2026-05-13):
- Drag → DB persistence: WORKING (Powerteam moved from displayOrder 151 → 122).
- Deck render uses DB displayOrder authoritatively (Round 5 M13 + Round 8 audit confirmed).
- Slide-numbering badge ([src/lib/ppt/slide-numbering.mjs](../../src/lib/ppt/slide-numbering.mjs)) correctly counts enabled slides in displayOrder ascending — no bug.
- **THE BUG**: Kronos prod DB has heavily interleaved sections — Weekly Stats range 119-138 contains Announcements slides at 121-122; Weekly Presentation range 63-145 overlaps with VP Report 74-81, ST Report 82, Speaker Rotation 83-95, R&T 96-101, Reports & Closing 102-113, ST Report Details 114-118, Weekly Stats 119-138, Announcements 121-122, Final Closing 139-144. /slide-manager renders sections grouped by their first-encountered displayOrder, but within each section block the actual displayOrders can be lower or higher than the next section's. User sees Powerteam visually AFTER Total Visitors (in Announcements after Weekly Stats), but Powerteam at 122 < Total Visitors at 130, so deck renders Powerteam at slot 280 (BEFORE Total Visitors at 288).
- User clarification (locked 2026-05-13):
  - Sections are visual organization. Drag/move should pick the right number for the visual flat position.
  - Current Kronos UX section order is canonical.
  - Disabled slides remain visible in /slide-manager but get no slide number (already works).
  - Active clones get numbers (already works).
  - **Cross-section drag UX is too painful** with 146 rows and 21 sections — provide a non-drag path for cross-section moves (Move-to-section dropdown).
  - Toast feedback after any section change confirms the move.
  - Drag stays for within-section reorder.

The intended outcome: every slide's displayOrder reflects its visual flat position; cross-section moves are a one-click menu pick (drag stays for fine-tuning); Add Slide places new slides at the end of the chosen section, not end of deck; Powerteam — and any future misplaced slide — gets fixed by the user via UI, not by SQL.

---

## Pre-flight — DONE during planning (2026-05-13). Concerns mitigated.

All discovery completed during this planning turn. Execution chat needs ZERO additional lookups before Wave A.

### Locked baseline

**A. Chapter scope**: ONE chapter exists in DB (`kronos`, 146 slides, 113 enabled, 21 distinct sections). Migration is automatically Kronos-scoped + all-chapters in one shot. Future chapters seed with canonical SLIDE_SECTIONS from start.

**B. Kronos current section order top-down** (= the canonical user has approved):

| # | Section | min displayOrder | enabled / disabled |
|---|---|---|---|
| 1 | Opening | 1 | 3 / 0 |
| 2 | Announcements & Sponsors | 4 | 8 / 2 |
| 3 | Leadership Team | 14 | 10 / 6 |
| 4 | Clubs & Recognition | 30 | 6 / 0 |
| 5 | Extended LT | 31 | 1 / 0 |
| 6 | Mentors | 37 | 2 / 0 |
| 7 | Sponsor Break | 39 | 0 / 2 |
| 8 | Stats & Education | 41 | 9 / 1 |
| 9 | Champions | 51 | 2 / 0 |
| 10 | Closing | 53 | 8 / 2 |
| 11 | Weekly Presentation | 63 | 10 / 2 |
| 12 | Post-Weekly | (empty in Kronos) | 0 / 0 |
| 13 | VP Report | 74 | 8 / 0 |
| 14 | ST Report | 82 | 1 / 0 |
| 15 | Speaker Rotation | 83 | 9 / 4 |
| 16 | Referrals & Testimonials | 96 | 6 / 0 |
| 17 | Reports & Closing | 102 | 7 / 5 |
| 18 | ST Report Details | 114 | 5 / 0 |
| 19 | Weekly Stats | 119 | 11 / 7 |
| 20 | Announcements | 121 | 1 / 1 |
| 21 | Final Closing | 139 | 6 / 0 |
| 22 | Templates (orphan) | 146 | 0 / 1 |

22 entries. `Post-Weekly` carried forward from [src/lib/ppt-slides.ts](../../src/lib/ppt-slides.ts) catalog (currently has zero Kronos slides; reserved for future). `Templates` appended at end as orphan; its 1 disabled slide stays.

**C. displayOrder consumer audit** (47 references across 16 files):
- ZERO reference-by-value instances. No code compares displayOrder to a hardcoded number.
- All consumers use displayOrder ONLY for relative ordering (orderBy / sort).
- Deck render path uses displayOrder ONLY for relative ordering — Python receives an ordered `slide_order` list and uses array indices.
- Migration is provably risk-free for any specific number change.

**D. /slide-manager existing UI inventory**:
- Per-row actions cluster: drag handle (`GripVertical`) | label + type chip | badges | health pill | role link | slide number | edit pencil (DATA_DRIVEN only) | clone copy (hover-revealed) | toggle switch | delete (custom only).
- NO existing kebab / dropdown-menu / "more actions" anchor on rows.
- shadcn `DropdownMenu` IS installed at `src/components/ui/dropdown-menu.tsx`. Used in 4 places (FetchButton, DateRangeFilter, UserMenu, ExportMenu).
- shadcn `Popover` installed. `Command` + `ContextMenu` NOT installed (skip them).
- shadcn `Select` is what AddSlideDialog uses for section field.
- Toast lib: Sonner (`import { toast } from "sonner"`). Used app-wide.
- `SlideContentPanel` (slide edit dialog) does NOT currently let user change `section`. Backend supports it; UI doesn't expose it.
- lucide-react is the icon library.

**E. Round 8 sticky `<UnsavedChangesBar />`** — STAYS as-is. Round 9 leverages the same staged-save flow.

**F. Postgres + PPT trigger** (unchanged):
```
SSH:        ssh bni@192.168.2.25
DB exec:    docker exec -i bni-tlr-db-1 psql -U bni_user -d bni_tlr -c "<sql>"
PPT host:   kronos-ppt-service-1
Latest deck: /app/static/downloads/BNI_Kronos_Meeting_*.pptx
Trigger:    curl -k -X POST -H "Content-Type: application/json" \
              -d '{"chapterId":"612ceca3-d861-473f-981e-45e24f249c9b"}' \
              https://kronos.letsdoitsmartly.com/api/ppt/auto-generate
```

### Concerns mitigated

| # | Concern | Resolution |
|---|---|---|
| C1 | Migration changes displayOrder for every slide | 47-ref audit found ZERO reference-by-value. SAFE to re-flatten. |
| C2 | Post-Weekly section empty for Kronos | Trivial — kept in canonical for future use; renders as hidden empty group. |
| C3 | Cross-section drag too painful with 146 rows | NEW Move-to-section DropdownMenu on every row. Drag stays for within-section reorder. Toast confirms either path. |
| C4 | Round 8 sticky bar interaction | No change. Bar covers BOTH drag AND menu-driven changes (same `localSlides` + `hasUnsavedChanges` flow). |
| C5 | Chapter scope | Only 1 chapter in DB. Migration runs per-chapter; affects only Kronos today + any future chapters automatically. |
| C6 | Templates orphan handling | Append at end of canonical with subtle "(orphan)" indicator in UI. Disabled row stays disabled, no number. User can delete via /slide-manager later. |
| C7 | Add Slide places at end of deck | FIXED in this round — new slide lands at end of chosen section block, not end of deck. |
| C8 | Backup before migration | Nightly off-host backup already runs (memory `project_temp_backup.md`). Migration is idempotent + Kronos-scoped + reversible by re-running with mapping table. |

### Drift gate at execution start

If execution runs > 24h after 2026-05-13: confirm gitlab/main HEAD + DB state for Powerteam still consistent. If anything has shifted significantly, surface a one-line delta. Otherwise skip silently.

---

# Round 9 Implementation Plan

## Strategy

ONE atomic MR (M29). Six coordinated changes that must ship together — splitting them creates broken intermediate states.

| MR | Branch | Worktree | Changes |
|---|---|---|---|
| **M29** | `fix/slide-manager-section-block-enforcement` | `.worktrees/r9-section-blocks/` | C42-C49 (six pieces) |

The pieces:

1. **Canonical SLIDE_SECTIONS**: replace dynamic derivation in [src/lib/ppt-slides.ts:236](../../src/lib/ppt-slides.ts#L236) with an explicit 22-entry array matching the locked baseline B.
2. **Section-grouped rendering**: replace dynamic `groupedSlides` in [src/app/(dashboard)/slide-manager/page.tsx:596-608](../../src/app/\(dashboard\)/slide-manager/page.tsx#L596) to iterate canonical SLIDE_SECTIONS. Hide empty sections. Append orphan sections at end (alphabetical) with subtle "(orphan)" treatment.
3. **`handleDragEnd` re-flatten**: after splice, regroup `localSlides` into `(canonical_section_index, within-section drag position)` so saved displayOrder always lands every slide inside its section block. Toast `"Moved to <section>"` on cross-section drop.
4. **Move-to-section DropdownMenu** (NEW UI): per-row icon button between edit pencil and toggle. Click → DropdownMenu with canonical sections (excluding current). Pick → updates `localSlides`, repositions slide to end of target section block, marks dirty, Sonner toast. No auto-save (sticky bar covers commit).
5. **Add Slide places at end of chosen section**: [src/app/api/chapters/[chapterId]/slide-definitions/route.ts:112-129](../../src/app/api/chapters/\[chapterId\]/slide-definitions/route.ts#L112) computes new `displayOrder = max(displayOrder where section = chosen) + 1`, then shifts later rows by +1. Falls back to end-of-canonical-block if section is empty.
6. **One-time data migration** at `prisma/migrations/20260513_section_block_displayorder_repair/migration.sql`. Idempotent DO $$ block: for each chapter, for each section in canonical order (Post-Weekly skipped if empty, Templates+orphans appended), take section's slides in current within-section displayOrder, assign new displayOrder = global flat index starting at 1.

### Files (locked 2026-05-13)

| File | Change | Type |
|---|---|---|
| [src/lib/ppt-slides.ts:236](../../src/lib/ppt-slides.ts#L236) | `export const SLIDE_SECTIONS = [...22 entries...] as const;` (explicit array, not derived) | MODIFY |
| [src/app/(dashboard)/slide-manager/page.tsx](../../src/app/\(dashboard\)/slide-manager/page.tsx) (`groupedSlides` ~596-608) | Iterate canonical SLIDE_SECTIONS; hide empty; orphan handling | MODIFY |
| [src/app/(dashboard)/slide-manager/page.tsx](../../src/app/\(dashboard\)/slide-manager/page.tsx) (`handleDragEnd` ~620-663) | Re-flatten via canonical; toast on cross-section | MODIFY |
| [src/app/(dashboard)/slide-manager/page.tsx](../../src/app/\(dashboard\)/slide-manager/page.tsx) (row render ~131-286) | Insert Move-to-section DropdownMenu trigger button | MODIFY |
| [src/app/(dashboard)/slide-manager/page.tsx](../../src/app/\(dashboard\)/slide-manager/page.tsx) (new `handleMoveSlide`) | Updates localSlides section + reposition + toast + setHasUnsavedChanges | MODIFY |
| [src/app/api/chapters/[chapterId]/slide-definitions/route.ts:112-129](../../src/app/api/chapters/\[chapterId\]/slide-definitions/route.ts#L112) | POST handler: place new slide at end of chosen section block | MODIFY |
| `src/lib/slide-manager/section-flatten.ts` | NEW — pure helper: `flattenIntoSectionBlocks(slides, canonical): SlideRow[]` | CREATE |
| `prisma/migrations/20260513_section_block_displayorder_repair/migration.sql` | NEW — idempotent DO $$ re-flatten | CREATE |
| `tests/unit/r9-section-flatten.test.ts` | NEW — pure helper tests (5 cases) | CREATE |
| `tests/unit/r9-handle-drag-end-section-block.test.tsx` | NEW — drag end produces section-clean localSlides | CREATE |
| `tests/unit/r9-handle-move-slide.test.tsx` | NEW — Move dropdown handler updates state + toast + dirty | CREATE |
| `tests/unit/r9-grouped-slides-canonical.test.tsx` | NEW — groupedSlides iterates canonical, hides empty, appends orphans | CREATE |
| `tests/unit/r9-add-slide-section-end.test.ts` | NEW — Add Slide POST places new row at end of chosen section | CREATE |

NOT touched:
- [src/components/layout/UnsavedChangesBar.tsx](../../src/components/layout/UnsavedChangesBar.tsx) — Round 8 component, generic, drop-in.
- [src/components/ui/dropdown-menu.tsx](../../src/components/ui/dropdown-menu.tsx) — already installed shadcn primitive.
- [src/lib/ppt/slide-numbering.mjs](../../src/lib/ppt/slide-numbering.mjs) — slide numbering already correct (skips disabled, counts by displayOrder).
- Reorder + updateSlide API routes — contracts unchanged.
- Python deck-render pipeline — already uses DB displayOrder authoritatively.
- /designations page — reference only.

---

## MR M29 — Section Block Enforcement + Move Menu

### Half A — Canonical SLIDE_SECTIONS (one-line constant)

```ts
// src/lib/ppt-slides.ts (replacing line 236)
export const SLIDE_SECTIONS = [
  "Opening",
  "Announcements & Sponsors",
  "Leadership Team",
  "Clubs & Recognition",
  "Extended LT",
  "Mentors",
  "Sponsor Break",
  "Stats & Education",
  "Champions",
  "Closing",
  "Weekly Presentation",
  "Post-Weekly",
  "VP Report",
  "ST Report",
  "Speaker Rotation",
  "Referrals & Testimonials",
  "Reports & Closing",
  "ST Report Details",
  "Weekly Stats",
  "Announcements",
  "Final Closing",
  "Templates",
] as const;
export type CanonicalSection = (typeof SLIDE_SECTIONS)[number];
```

The `as const` + `CanonicalSection` type lets `flattenIntoSectionBlocks` and `groupedSlides` enforce ordering at compile time.

### Half B — Pure section-flatten helper

```ts
// src/lib/slide-manager/section-flatten.ts
import { SLIDE_SECTIONS } from "@/lib/ppt-slides";

const sectionRank = new Map(SLIDE_SECTIONS.map((s, i) => [s, i]));

export function flattenIntoSectionBlocks<T extends { id: string; section: string; displayOrder: number }>(
  slides: T[],
): T[] {
  // Group by section, preserving each slide's current within-section displayOrder.
  const groups = new Map<string, T[]>();
  for (const slide of slides) {
    if (!groups.has(slide.section)) groups.set(slide.section, []);
    groups.get(slide.section)!.push(slide);
  }
  // Sort within each section by current displayOrder (preserves user's drag tuning).
  for (const arr of groups.values()) arr.sort((a, b) => a.displayOrder - b.displayOrder);
  // Emit canonical sections first (in canonical order), then orphan sections alphabetically.
  const out: T[] = [];
  for (const sec of SLIDE_SECTIONS) {
    const arr = groups.get(sec);
    if (arr?.length) out.push(...arr);
  }
  const orphanSecs = [...groups.keys()].filter((s) => !sectionRank.has(s)).sort();
  for (const sec of orphanSecs) out.push(...groups.get(sec)!);
  return out;
}
```

This is the single function that enforces the section-block invariant. Used by:
- `handleDragEnd` (after splice, re-flatten before writing to localSlides)
- `handleMoveSlide` (after section change, re-flatten)
- The migration's pseudocode (mirrored in SQL)

### Half C — Section-grouped rendering uses canonical

```ts
// src/app/(dashboard)/slide-manager/page.tsx (replacing the dynamic groupedSlides at ~596-608)
const groupedSlides = useMemo(() => {
  const map = new Map<string, SlideDefinition[]>();
  for (const slide of filteredSlides) {
    if (!map.has(slide.section)) map.set(slide.section, []);
    map.get(slide.section)!.push(slide);
  }
  const out: { section: string; slides: SlideDefinition[]; isOrphan: boolean }[] = [];
  for (const sec of SLIDE_SECTIONS) {
    const arr = map.get(sec);
    if (arr?.length) out.push({ section: sec, slides: arr, isOrphan: false });
  }
  const orphanSecs = [...map.keys()].filter((s) => !SLIDE_SECTIONS.includes(s as CanonicalSection)).sort();
  for (const sec of orphanSecs) {
    out.push({ section: sec, slides: map.get(sec)!, isOrphan: true });
  }
  return out;
}, [filteredSlides]);
```

Empty canonical sections are simply not emitted (Post-Weekly when zero Kronos slides). Orphan sections render with a `(orphan)` italic suffix in the section header.

### Half D — `handleDragEnd` produces section-clean localSlides

After splicing the dragged slide into its new visual position, immediately re-flatten:

```ts
// inside handleDragEnd, after the splice + section assignment
const reflatten = flattenIntoSectionBlocks(reordered);
const withNewOrder = reflatten.map((s, i) => ({ ...s, displayOrder: i + 1 }));
setLocalSlides(withNewOrder);
setHasUnsavedChanges(true);
if (movedAcrossSections) {
  toast.success(`Moved to ${dragged.section}`);
}
```

This keeps the existing dnd-kit drag working AND guarantees the post-drag state is section-block-clean even if the user dragged sloppily.

### Half E — Move-to-section DropdownMenu (NEW UI)

**Visual treatment** (per ui-ux-pro-max + frontend-design):

- Trigger button placed in the row's action cluster between the edit pencil and the toggle switch. Variant `ghost`, size `icon`, h-9 w-9 (44pt touch target with padding).
- Icon: `lucide-react` `FolderInput` (semantic: "move into folder/section"). 24×24 viewBox, w-4 h-4 inside the button.
- `aria-label="Move {label} to a different section"`. Tooltip via `title="Move to section…"`.
- Hover state: subtle bg-muted (matches existing edit pencil hover). cursor-pointer. transition-colors duration-200.
- Focus ring visible (default shadcn).
- Always rendered (not hover-revealed), because user explicitly asked for a discoverable cross-section path. Hover-revealed clone icon stays as-is — that's a power-user action; section move is primary.

**Menu contents** (`DropdownMenu` + `DropdownMenuContent` + `DropdownMenuLabel` + `DropdownMenuItem`):

```tsx
<DropdownMenu>
  <DropdownMenuTrigger asChild>
    <Button variant="ghost" size="icon" className="h-9 w-9" aria-label={`Move ${slide.label} to a different section`}>
      <FolderInput className="h-4 w-4" />
    </Button>
  </DropdownMenuTrigger>
  <DropdownMenuContent align="end" className="w-56">
    <DropdownMenuLabel>Move to section</DropdownMenuLabel>
    <DropdownMenuSeparator />
    {SLIDE_SECTIONS.filter((s) => s !== slide.section).map((s) => (
      <DropdownMenuItem key={s} onClick={() => handleMoveSlide(slide.id, s)}>
        {s}
      </DropdownMenuItem>
    ))}
    {orphanSections.length > 0 && (
      <>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs italic text-muted-foreground">Orphan sections</DropdownMenuLabel>
        {orphanSections.filter((s) => s !== slide.section).map((s) => (
          <DropdownMenuItem key={s} onClick={() => handleMoveSlide(slide.id, s)} className="italic">
            {s}
          </DropdownMenuItem>
        ))}
      </>
    )}
  </DropdownMenuContent>
</DropdownMenu>
```

The current section is filtered out (you can't "move to" where you already are). Orphan sections are visually de-emphasized with italics + label.

**`handleMoveSlide` handler**:

```ts
const handleMoveSlide = (slideId: string, targetSection: string) => {
  const updated = localSlides.map((s) =>
    s.id === slideId ? { ...s, section: targetSection } : s,
  );
  const reflatten = flattenIntoSectionBlocks(updated);
  const withNewOrder = reflatten.map((s, i) => ({ ...s, displayOrder: i + 1 }));
  setLocalSlides(withNewOrder);
  setHasUnsavedChanges(true);
  toast.success(`Moved to ${targetSection}`);
};
```

Same shape as drag — section change + re-flatten + dirty + toast. Save flow unchanged (sticky bar commits).

### Half F — Add Slide places at end of chosen section

[src/app/api/chapters/[chapterId]/slide-definitions/route.ts:112-129](../../src/app/api/chapters/\[chapterId\]/slide-definitions/route.ts#L112). Replace the current "MAX(displayOrder) + 1" logic with:

```ts
// Locate the LAST slide in the chosen section (in current DB state).
const lastInSection = await prisma.slideDefinition.findFirst({
  where: { chapterId, section: validatedSection },
  orderBy: { displayOrder: "desc" },
});

let newDisplayOrder: number;
if (lastInSection) {
  // Insert immediately after the last slide of the chosen section.
  newDisplayOrder = lastInSection.displayOrder + 1;
  // Shift everyone whose displayOrder >= newDisplayOrder by +1 to make room.
  await prisma.slideDefinition.updateMany({
    where: { chapterId, displayOrder: { gte: newDisplayOrder } },
    data: { displayOrder: { increment: 1 } },
  });
} else {
  // Section is empty — place at the canonical block boundary.
  // Find the LAST slide of the previous canonical section that has slides.
  // If none, place at displayOrder 1 + shift all.
  newDisplayOrder = await computeSectionBoundaryDisplayOrder(chapterId, validatedSection);
}
// then create with newDisplayOrder
```

`computeSectionBoundaryDisplayOrder` walks SLIDE_SECTIONS, finds the largest displayOrder among prior-canonical-section slides, returns +1; defaults to 1 if no prior.

### Half G — Migration

```sql
-- prisma/migrations/20260513_section_block_displayorder_repair/migration.sql
-- Round 9 C42-C49 — Re-flatten SlideDefinition.displayOrder so each section
-- forms a contiguous block in canonical order. Idempotent: re-running on a
-- section-clean DB is a no-op.

DO $$
DECLARE
  canonical TEXT[] := ARRAY[
    'Opening', 'Announcements & Sponsors', 'Leadership Team',
    'Clubs & Recognition', 'Extended LT', 'Mentors', 'Sponsor Break',
    'Stats & Education', 'Champions', 'Closing', 'Weekly Presentation',
    'Post-Weekly', 'VP Report', 'ST Report', 'Speaker Rotation',
    'Referrals & Testimonials', 'Reports & Closing', 'ST Report Details',
    'Weekly Stats', 'Announcements', 'Final Closing', 'Templates'
  ];
  ch RECORD;
  is_clean BOOLEAN;
  new_order INTEGER;
  sec TEXT;
  s RECORD;
BEGIN
  FOR ch IN SELECT id, slug FROM "Chapter" LOOP
    -- Idempotency check: are sections already contiguous blocks in canonical order?
    SELECT NOT EXISTS (
      SELECT 1
      FROM "SlideDefinition" a
      JOIN "SlideDefinition" b ON a."chapterId" = b."chapterId"
      WHERE a."chapterId" = ch.id
        AND a.section <> b.section
        AND a."displayOrder" < b."displayOrder"
        AND array_position(canonical, a.section) > array_position(canonical, b.section)
        AND a.section = ANY(canonical) AND b.section = ANY(canonical)
    ) INTO is_clean;

    IF is_clean THEN
      RAISE NOTICE 'Round 9 C42 chapter %: already section-clean — skipping', ch.slug;
      CONTINUE;
    END IF;

    -- Park ALL slides at temp negatives to avoid unique-constraint conflicts during shift.
    UPDATE "SlideDefinition"
       SET "displayOrder" = -("displayOrder"), "updatedAt" = NOW()
     WHERE "chapterId" = ch.id;

    new_order := 0;

    -- Iterate canonical sections in order; emit slides preserving within-section relative order.
    FOREACH sec IN ARRAY canonical LOOP
      FOR s IN
        SELECT id FROM "SlideDefinition"
         WHERE "chapterId" = ch.id AND section = sec
         ORDER BY "displayOrder" ASC  -- (-(orig)) — orig DESC; flip below
      LOOP
        new_order := new_order + 1;
        UPDATE "SlideDefinition" SET "displayOrder" = new_order, "updatedAt" = NOW()
         WHERE id = s.id;
      END LOOP;
    END LOOP;

    -- Orphan sections (in DB but not in canonical) — append alphabetically.
    FOR s IN
      SELECT id FROM "SlideDefinition"
       WHERE "chapterId" = ch.id
         AND "displayOrder" < 0
       ORDER BY section ASC, "displayOrder" ASC
    LOOP
      new_order := new_order + 1;
      UPDATE "SlideDefinition" SET "displayOrder" = new_order, "updatedAt" = NOW()
       WHERE id = s.id;
    END LOOP;

    RAISE NOTICE 'Round 9 C42 chapter %: re-flattened % rows', ch.slug, new_order;
  END LOOP;
END $$;
```

The negative-park trick avoids any temporary value collision during the shift. Each chapter runs independently; a partial failure leaves prior chapters in repaired state and the failing chapter's data still in the negative-parked state (an external alarm to investigate, but no displayOrder collisions).

**NOTE**: Because the temp-park flips signs, the inner SELECT after parking returns rows with `displayOrder` = original × -1. `ORDER BY "displayOrder" ASC` on negative numbers gives original DESC. To preserve ORIGINAL ASCENDING within each section, use `ORDER BY "displayOrder" DESC` after parking. **Execution chat: double-check this in the SQL block before running.** A safer approach: park into a separate temp column or use a CTE with the original values pre-computed. The execution agent should choose whichever is clearest — either works.

### Tests

Five test files. TDD: write failing first.

1. `tests/unit/r9-section-flatten.test.ts` — pure helper:
   - 5 slides across 2 sections, all canonical → emits in canonical order, within-section by displayOrder.
   - Empty input → `[]`.
   - Only orphan sections → emits alphabetically.
   - Mixed canonical + orphan → canonical first, orphans last.
   - Stable: re-running on already-flat input is a no-op.

2. `tests/unit/r9-handle-drag-end-section-block.test.tsx`:
   - Render slide-manager with mocked queries.
   - Simulate cross-section drag → assert post-drag `localSlides` is section-clean (sections form contiguous canonical-order blocks).
   - Assert `hasUnsavedChanges = true`.
   - Assert toast called with `"Moved to <section>"`.

3. `tests/unit/r9-handle-move-slide.test.tsx`:
   - Render row, click Move-to-section trigger → menu opens.
   - Click target section → `localSlides` updated, slide repositioned to end of target section block.
   - `hasUnsavedChanges = true`. Toast fired.

4. `tests/unit/r9-grouped-slides-canonical.test.tsx`:
   - Render with mixed canonical + orphan + empty sections.
   - Assert section render order = canonical order.
   - Assert empty canonical sections (e.g., Post-Weekly) NOT in output.
   - Assert orphan sections appear last with `isOrphan: true`.

5. `tests/unit/r9-add-slide-section-end.test.ts`:
   - POST new slide with section "Announcements".
   - Assert new row's `displayOrder` = max(existing Announcements displayOrder) + 1.
   - Assert later rows shifted by +1.
   - Empty target section → falls back to canonical block boundary.

Migration smoke test: spin up local Postgres, seed with the section-interleaved Kronos snapshot, run `npx prisma migrate dev`, query, assert sections are contiguous in canonical order.

### Verification (after merge + prod deploy)

End-to-end manual verification on prod (https://kronos.letsdoitsmartly.com):

1. **DB section blocks**:
   ```bash
   ssh bni@192.168.2.25 'docker exec -i bni-tlr-db-1 psql -U bni_user -d bni_tlr -c "
     SELECT section, MIN(\"displayOrder\") AS min_o, MAX(\"displayOrder\") AS max_o, COUNT(*) AS slides
     FROM \"SlideDefinition\"
     WHERE \"chapterId\" = (SELECT id FROM \"Chapter\" WHERE slug='\''kronos'\'')
     GROUP BY section
     ORDER BY MIN(\"displayOrder\");"'
   ```
   Expected: every (section, max_o) chunk is followed by the next section's min_o = previous max_o + 1. NO overlapping ranges.

2. **/slide-manager order matches canonical**: Hit /slide-manager, scroll top to bottom. Section headers appear in the canonical order from baseline B. Within each section, slides are in their drag-tuned order.

3. **Slide numbers match visual position**: Total Visitors visually before Powerteam → Total Visitors's slide number < Powerteam's. Powerteam visually before Door Prizes → Powerteam's slide number < Door Prizes's. Spot-check 5 random slides.

4. **Move-to-section menu**: Pick any slide. Click Move-to-section icon. Menu shows canonical sections (current excluded). Pick a section → row visually moves to the new section's block, slide number updates, sticky bar shows "1 unsaved change". Click Save → reload → persists. Toast confirms move.

5. **Cross-section drag still works**: Drag a slide across sections. Toast fires. Post-drop visual position matches drop target. Save → reload → persists.

6. **Within-section drag still works**: Drag two slides within Stats & Education → reorder. Save → reload → persists.

7. **Add Slide places at end of chosen section**: Open Add Slide dialog. Pick section "Announcements". Submit. Confirm new row appears at the END of the Announcements section block (not end of deck). DB displayOrder = (Announcements last) + 1.

8. **Powerteam manual fix**: Use Move-to-section menu OR drag to put Powerteam where you want it inside Announcements. Save. Slide number now reflects deck position correctly. Verify with python-pptx scan after deck regen.

9. **Cmd/Ctrl+S, beforeunload, Discard** (Round 8 invariants): all still work.

10. **Disabled slides show with no number** (Round 8 invariant): Birthday Announcement still renders in /slide-manager, no number, can be toggled enable.

11. **Active clones get numbers** (existing invariant): Enable a President clone → it gets a number. Disable → number disappears.

**Regression gate** — none of these may break:
- Round 4 M8 Power Slot interleave (5 media items inside Weekly Presentation block).
- Round 4 M9 FFF interleave (cards between R&T members; no standalone duplicate).
- Round 6 M19 cloned President title.
- Round 6 M22 Add Slide blank dialog.
- Round 6 M24 Kronos Weekly displayOrder block (66-72 stays correct after re-flatten — within Weekly Presentation block).
- Round 7 M25 Education Slot multi-asset dispatch.
- Round 8 sticky save bar + drag wiring.
- /designations page (untouched).
- Slide edit dialog (`SlideContentPanel`) — its own Save button stays.

If any step fails: dispatch a fix subagent, ship a hotfix MR, re-verify. No user pause.

### M29 pre-push gate + push + MR

```bash
cd .worktrees/r9-section-blocks
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
git push -u gitlab fix/slide-manager-section-block-enforcement
curl -k -s -X POST "https://192.168.2.30/api/v4/projects/1/merge_requests" \
  -H "PRIVATE-TOKEN: $GITLAB_TOKEN" -H "Content-Type: application/json" \
  -d '{"source_branch":"fix/slide-manager-section-block-enforcement","target_branch":"main",
       "title":"fix(slide-manager): C42-C49 section-block enforcement + Move-to-section menu",
       "description":"See plan section M29.","remove_source_branch":true}'
```

---

## Cross-cutting "trap files"

- [src/lib/ppt-slides.ts](../../src/lib/ppt-slides.ts) — every consumer of `SLIDE_SECTIONS` (currently dynamic; becomes explicit). The `as const` + `CanonicalSection` type addition may surface TS errors elsewhere. Grep `SLIDE_SECTIONS` and fix any string-typed callers.
- [src/app/(dashboard)/slide-manager/page.tsx](../../src/app/\(dashboard\)/slide-manager/page.tsx) — multiple changes in one file. Keep them tightly scoped: `groupedSlides`, `handleDragEnd`, new row UI, new `handleMoveSlide`. Do NOT touch the slide list rendering primitives, AddSlideDialog internals, edit dialog, enable/disable handler.
- Migration ordering: M29 uses `20260513_*`. No conflict with prior migrations.
- The negative-park trick in the migration: easy to get wrong on the within-section ordering. Execution agent must double-check `ORDER BY` direction after the sign flip OR use a CTE/temp column instead.

---

## Required reading for the execution chat

- This plan in full.
- [src/app/(dashboard)/slide-manager/page.tsx](../../src/app/\(dashboard\)/slide-manager/page.tsx) — read in full once.
- [src/lib/ppt-slides.ts](../../src/lib/ppt-slides.ts) — current SLIDE_SECTIONS derivation.
- [src/components/ui/dropdown-menu.tsx](../../src/components/ui/dropdown-menu.tsx) — primitive in use.
- [src/components/dashboard/ExportMenu.tsx](../../src/components/dashboard/ExportMenu.tsx) — visual reference for the Move dropdown trigger + items.
- [src/components/layout/UnsavedChangesBar.tsx](../../src/components/layout/UnsavedChangesBar.tsx) — Round 8 component (do NOT modify).
- [src/lib/ppt/slide-numbering.mjs](../../src/lib/ppt/slide-numbering.mjs) — slide-numbering algorithm (do NOT modify).
- [docs/AGENT_EXECUTION_GUIDE.md](../AGENT_EXECUTION_GUIDE.md) — worktree + MR + deploy patterns.

---

## Skill stack (mandatory)

- `superpowers:using-superpowers`
- `superpowers:executing-plans` — read this plan as spec; do NOT re-plan.
- `superpowers:using-git-worktrees`
- `superpowers:subagent-driven-development` — orchestrator mode. ONE write subagent + ONE verifier subagent.
- `superpowers:dispatching-parallel-agents` — relevant only for hotfix during End-to-end verification.
- `superpowers:test-driven-development` — red-green for all five test files + migration smoke test.
- `superpowers:verification-before-completion` — manual prod round-trip mandatory.
- `superpowers:debugging` — only if migration produces unexpected results.
- `frontend-design:frontend-design` — applied to the Move-to-section dropdown UI (icon choice, button placement, menu copy, accessibility).
- `ui-ux-pro-max` — applied to: (a) row action cluster spacing post-Move button addition; (b) menu item visual hierarchy (orphan sections de-emphasized); (c) toast copy ("Moved to X"); (d) ensuring 44pt touch targets, cursor-pointer, hover states, focus rings, color contrast for both light and dark themes; (e) review with the pre-delivery checklist (no emojis, no scale-transform hover, glass-card opacity, etc.).

### Skill cheat sheet

| Phase | Subagent | TDD | Verify | UI design |
|---|---|---|---|---|
| Build (Half A-G) | 1 write subagent in `.worktrees/r9-section-blocks/` | 5 test files + migration smoke | n/a | **YES — frontend-design + ui-ux-pro-max** |
| Verify | 1 verify subagent | n/a | full prod manual round-trip | n/a |

---

## Execution discipline

- ALL coding, testing, verification done by subagents only. Main agent stays orchestrator.
- No raw deck inspection in main context. Subagents return concise summaries.
- **AUTONOMY MANDATE**: do NOT wait for user verification. Self-verify via `curl -k`, SSH DB, GitLab pipeline polls, python-pptx, Playwright headless drag/menu automation.
- Pre-flight is DONE during planning. Drift gate at execution start only if > 24h elapsed.
- Surface ONE final report when MR merges, deploys, end-to-end verification passes.
- After MR merges + verifies: update memory per [docs/AGENT_EXECUTION_GUIDE.md](../AGENT_EXECUTION_GUIDE.md). Mark Round 9 RESOLVED in `project_pending_features.md` with note: "section block enforcement live; SLIDE_SECTIONS canonical; Move-to-section menu + drag both update displayOrder via flat-section-block invariant; Add Slide places at end of chosen section; no more SQL displayOrder fixes needed".
- **Carve-out**: still pause for user confirmation before genuinely destructive actions per CLAUDE.md.

---

## Open items — ALL RESOLVED 2026-05-13

| Item | Resolution |
|---|---|
| Canonical SLIDE_SECTIONS (22 entries) | Locked baseline B |
| Cross-section drag UX | Toast + Move-to-section menu (drag stays for within-section) |
| Templates orphan handling | Append at end of canonical alphabetically; row stays disabled |
| Add Slide placement | End of chosen section block, not end of deck |
| Migration scope | All chapters (only Kronos exists today; future-safe) |
| Migration safety | Idempotent; ZERO reference-by-value displayOrder consumers per audit; nightly off-host backup already runs |
| Round 8 sticky bar interaction | Stays as-is; Round 9 changes feed the same `localSlides` + `hasUnsavedChanges` flow |
| Slide numbering | No change; algorithm already correct |

---

## Post-merge cleanup

1. Move this plan to `docs/plans/archive/2026-05/` once MR verifies in prod.
2. Update `MEMORY.md` + `project_pending_features.md` with Round 9 shipped state.
3. Close the loop on the user's "this is the final time I want to work on order and reordering" — going forward all ordering is UI-driven via drag (within-section) and Move menu (cross-section).

---

## Fresh-chat execution prompt (paste into a new Claude Code chat in d:\Projects\GoGreen)

> Execute Round 9 of PPT fixes per the plan at `docs/plans/2026-05-13-ppt-round9-section-blocks.md`. Round 8 (sticky `<UnsavedChangesBar />` + drag) is fully shipped + verified. ONE MR to ship: M29 (section block enforcement + Move-to-section dropdown + Add Slide section-end placement + one-time data migration).
>
> **Step 0 — Skill stack** (mandatory):
> - `superpowers:using-superpowers`
> - `superpowers:executing-plans` (read the plan as spec; do NOT re-plan)
> - `superpowers:using-git-worktrees`
> - `superpowers:subagent-driven-development` (orchestrator mode — ONE write subagent in worktree, ONE verify subagent post-merge)
> - `superpowers:dispatching-parallel-agents` (only for hotfix)
> - `superpowers:test-driven-development` (red-green; 5 unit test files + migration smoke test)
> - `superpowers:verification-before-completion`
> - `superpowers:debugging` (only if migration mis-orders)
> - `frontend-design:frontend-design` + `ui-ux-pro-max` (Move-to-section dropdown UI, button placement, accessibility, light/dark contrast review)
>
> Read [docs/AGENT_EXECUTION_GUIDE.md](docs/AGENT_EXECUTION_GUIDE.md) once at start.
>
> **Step 1 — Pre-flight**: ALREADY DONE (see plan's "Locked baseline" section). If > 24h elapsed since 2026-05-13, dispatch a quick re-verify (gitlab/main HEAD + Kronos section→displayOrder distribution) and diff vs locked baseline; halt and report only if drift detected.
>
> **Step 2 — Wave A**: dispatch ONE worktree subagent at `.worktrees/r9-section-blocks/` on branch `fix/slide-manager-section-block-enforcement`. TDD all six halves (A-G in plan):
> - **Half A**: replace SLIDE_SECTIONS in [src/lib/ppt-slides.ts](src/lib/ppt-slides.ts) with explicit 22-entry array + `as const` + `CanonicalSection` type.
> - **Half B**: create [src/lib/slide-manager/section-flatten.ts](src/lib/slide-manager/section-flatten.ts) with `flattenIntoSectionBlocks` pure helper. Test first.
> - **Half C**: replace dynamic `groupedSlides` in [src/app/(dashboard)/slide-manager/page.tsx](src/app/\(dashboard\)/slide-manager/page.tsx) ~lines 596-608 with canonical iteration + orphan handling.
> - **Half D**: update `handleDragEnd` ~lines 620-663 to re-flatten via `flattenIntoSectionBlocks` after splice; toast on cross-section drop.
> - **Half E**: insert Move-to-section DropdownMenu trigger in row render ~lines 131-286 (between edit pencil and toggle); add `handleMoveSlide` handler. Use lucide `FolderInput` icon, ghost button h-9 w-9, aria-label, tooltip. Match ExportMenu visual style.
> - **Half F**: update [src/app/api/chapters/[chapterId]/slide-definitions/route.ts:112-129](src/app/api/chapters/\[chapterId\]/slide-definitions/route.ts) POST to compute newDisplayOrder = end-of-chosen-section, then shift later rows by +1.
> - **Half G**: create [prisma/migrations/20260513_section_block_displayorder_repair/migration.sql](prisma/migrations/20260513_section_block_displayorder_repair/migration.sql) with idempotent DO $$ block per plan. Double-check the negative-park ORDER BY direction OR refactor to use a temp column / CTE for clarity.
>
> Pre-push gate `npm run lint && npx tsc --noEmit && npm run test:unit && npm run build` → push → MR via `https://192.168.2.30/api/v4/projects/1/merge_requests` (curl `-k` + `PRIVATE-TOKEN`) → poll pipeline → merge after green. Branch + MR title in plan.
>
> **Step 3 — End-to-end verification on prod**: after MR merges AND prod deploys (`ssh bni@192.168.2.25 docker compose ps`), execute the 11-step end-to-end checklist + regression gate from plan's M29 Verification section. Use Playwright for headless drag + menu-pick automation. Trigger fresh deck regen via `curl -k -X POST -H "Content-Type: application/json" -d '{"chapterId":"612ceca3-d861-473f-981e-45e24f249c9b"}' https://kronos.letsdoitsmartly.com/api/ppt/auto-generate`. SSH + python-pptx-inspect for deck regression.
>
> Postgres: `ssh bni@192.168.2.25 'docker exec -i bni-tlr-db-1 psql -U bni_user -d bni_tlr -c "<sql>"'`.
>
> **AUTONOMY MANDATE — DO NOT WAIT FOR ME**:
> - Do NOT pause on any verification step. Self-verify via `curl -k`, SSH DB, GitLab pipeline polls, python-pptx, Playwright.
> - If a verification step fails: dispatch a fix subagent, ship a hotfix MR, re-verify. No user pause.
> - Update memory + archive the plan to `docs/plans/archive/2026-05/` once all checks pass.
> - Send the user exactly ONE final report at the end (which MR merged + deploy SHA + section blocks SQL state + manual move-menu round-trip results + Powerteam expected position confirmation + caveats).
> - **Carve-out**: still pause for confirmation before genuinely destructive actions per CLAUDE.md.
>
> The plan has all SQL, file paths, line ranges, props, test names, and verification queries pre-locked. Read it once at start, then execute. Begin with Step 0.
