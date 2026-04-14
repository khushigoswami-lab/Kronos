# Multi-Person Template Consolidation Plan

**Goal:** Merge `side_by_side`, `grid`, and `committee` into one `multi_person` template that auto-determines layout from member count and auto-paginates at max 8 per slide.

**Current state:** 4 template types (`single_person`, `side_by_side`, `grid`, `committee`). Admin must choose between them. Grid and committee are nearly identical (both use `_build_person_slides`). Side-by-side is a special 2-person layout.

**Target state:** 2 template types:
- `single_person` — one person fills the slide
- `multi_person` — auto-layout based on count, auto-pagination at max 8

---

## Layout Rules (multi_person)

| Count | Layout | Rows |
|-------|--------|------|
| 1 | Single centered person | 1 row of 1 |
| 2 | Side by side | 1 row of 2 |
| 3 | Row of 3 | 1 row of 3 |
| 4 | 2 + 2 | 2 rows |
| 5 | 3 + 2 | 2 rows |
| 6 | 3 + 3 | 2 rows |
| 7 | 4 + 3 | 2 rows |
| 8 | 4 + 4 | 2 rows |

## Auto-Pagination Rules

Max 8 per slide. If more than 8 members, split evenly:

| Total | Slides | Distribution |
|-------|--------|-------------|
| 9 | 2 | 5 + 4 |
| 10 | 2 | 5 + 5 |
| 12 | 2 | 6 + 6 |
| 13 | 2 | 7 + 6 |
| 16 | 2 | 8 + 8 |
| 17 | 3 | 6 + 6 + 5 |
| 24 | 3 | 8 + 8 + 8 |
| 25 | 4 | 7 + 6 + 6 + 6 |

Split formula: `numSlides = ceil(total / 8)`, then distribute members as evenly as possible (larger chunks first).

---

## Changes Required

### 1. Python PPT Service (`ppt-service/slide_templates.py`)

**Add `build_multi_person_slide` function:**
- Receives: `{ title, people: [{ name, role, photo }] }`
- Computes `numSlides = ceil(len(people) / 8)`
- Splits people into balanced chunks
- For each chunk, calls `_build_person_grid_slide` with `cols=4, max_per_slide=8`
- Returns the last slide (existing convention)

**Register in TEMPLATE_MAP:**
```python
'multi_person': build_multi_person_slide,
```

Keep old templates in TEMPLATE_MAP for backward compatibility (they still work, just not used by new code).

### 2. Node.js Auto-Generate (`src/app/api/ppt/auto-generate/route.ts`)

**Update `buildSlideData` function:**
- Remove `side_by_side`, `grid`, `committee` cases
- Add `multi_person` case that produces the `{ title, people }` shape
- The splitting logic lives in Python, not Node — Node just sends all members

**Update the slide-building loop:**
Currently:
```typescript
for (const mapping of role.slideMappings) {
  slides[mapping.slideId] = buildSlideData(mapping.slideTemplateKey, roleMembers, role.name);
}
```

For `multi_person`, if >8 members, Node must generate multiple slide entries:
- `slides["slide_18_silver_club"]` = first 8 members
- `slides["slide_18_silver_club__2"]` = next batch
- `slides["slide_18_silver_club__3"]` = next batch

OR: send all members in one entry and let Python handle pagination. Since `_build_person_slides` already loops and creates multiple slides, this is simpler — just send everyone.

**Decision:** Send all members in one `people` array. Python's `build_multi_person_slide` handles the pagination internally using `_build_person_slides`. The `slideId` maps to the first slide; extra slides are appended automatically by the Python service.

### 3. Database Migration

**Migrate existing `RoleSlideMapping.slideTemplateKey` values:**
```sql
UPDATE "RoleSlideMapping"
SET "slideTemplateKey" = 'multi_person'
WHERE "slideTemplateKey" IN ('grid', 'committee', 'side_by_side');
```

This changes:
- VP (1 mapping): `side_by_side` → `multi_person`
- Secretary/Treasurer (1 of 2 mappings): `side_by_side` → `multi_person`
- Visitor Host: `grid` → `multi_person`
- Membership Committee: `committee` → `multi_person`
- Extended LT: `grid` → `multi_person`
- Mentors: `grid` → `multi_person`

### 4. Zod Validation (`src/app/api/chapters/[chapterId]/role-definitions/[roleId]/slide-mappings/route.ts`)

Update allowed templates:
```typescript
const ALLOWED_TEMPLATES = ["single_person", "multi_person"] as const;
```

### 5. Frontend — Slide Template Dropdown

**Update `src/lib/ppt-slides.ts`** (or the page directly):
```typescript
const SLIDE_TEMPLATE_OPTIONS = [
  { value: "single_person", label: "Single Person" },
  { value: "multi_person", label: "Multi Person" },
];
```

### 6. Frontend — SlideAdder component

The template select in `SlideAdder` (in designations page) already uses `SLIDE_TEMPLATE_OPTIONS`. Just updating the constant is enough.

---

## Files Changed

| File | Change |
|------|--------|
| `ppt-service/slide_templates.py` | Add `build_multi_person_slide`, register in `TEMPLATE_MAP` |
| `src/app/api/ppt/auto-generate/route.ts` | Update `buildSlideData` to handle `multi_person` |
| `src/app/api/chapters/[chapterId]/role-definitions/[roleId]/slide-mappings/route.ts` | Update `ALLOWED_TEMPLATES` |
| `src/app/(dashboard)/designations/page.tsx` | Update `SLIDE_TEMPLATE_OPTIONS` |
| DB migration (SQL) | Update existing `slideTemplateKey` values |

## What Does NOT Change

- `single_person` template — unchanged
- Python `_build_person_grid_slide` — the core layout engine, already handles variable counts and cols
- Python `_build_person_slides` — already handles pagination, used by the new function
- The `build_side_by_side_slide` function stays in Python (not deleted) for backward compat
- Non-role slides (welcome, champions, weekly presentations, etc.) — unchanged
