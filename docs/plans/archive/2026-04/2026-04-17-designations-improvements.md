# Designations Page Improvements Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Make designations page fully functional for multi-chapter PPT slide management with drag-reorder, sub-roles, display mode control, and configurable slide limits.

**Architecture:** Schema changes to support sub-roles and per-slide limits, UI improvements using @dnd-kit for member reordering within roles, inline display mode control, and even distribution algorithm for multi-slide roles.

**Tech Stack:** Prisma, Next.js API routes, React, @dnd-kit, Tailwind CSS, shadcn/ui

---

### Task 1: Schema Changes

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20260417_designation_improvements/migration.sql`

**Changes to `ChapterDesignation`:**
1. Remove `@@unique([chapterId, roleDefinitionId, memberId])` — allows same member twice in a role
2. Add `title String?` — sub-role label (e.g., "Go Green Coordinator")

**Changes to `RoleDefinition`:**
1. Add `maxPerSlide Int @default(8)` — per-role slide member limit (overrides chapter default)
2. Add `displayMode SlideDisplayMode @default(COMPANY_INFO)` — role-level display mode (moved from buried slide-mapping settings to role level)

**Migration SQL (idempotent):**
```sql
-- Add title to ChapterDesignation
DO $$ BEGIN ALTER TABLE "ChapterDesignation" ADD COLUMN "title" TEXT; EXCEPTION WHEN duplicate_column THEN NULL; END $$;

-- Add maxPerSlide to RoleDefinition  
DO $$ BEGIN ALTER TABLE "RoleDefinition" ADD COLUMN "maxPerSlide" INTEGER NOT NULL DEFAULT 8; EXCEPTION WHEN duplicate_column THEN NULL; END $$;

-- Add displayMode to RoleDefinition
DO $$ BEGIN ALTER TABLE "RoleDefinition" ADD COLUMN "displayMode" "SlideDisplayMode" NOT NULL DEFAULT 'COMPANY_INFO'; EXCEPTION WHEN duplicate_column THEN NULL; END $$;

-- Drop old unique constraint, replace with one that includes title
DROP INDEX IF EXISTS "ChapterDesignation_chapterId_roleDefinitionId_memberId_key";
CREATE UNIQUE INDEX IF NOT EXISTS "ChapterDesignation_chapterId_roleDefId_memberId_title_key" 
  ON "ChapterDesignation"("chapterId", "roleDefinitionId", "memberId", COALESCE("title", ''));
```

**Verify:** `npx prisma generate` succeeds, migration applies cleanly.

---

### Task 2: API Updates

**Files:**
- Modify: `src/app/api/chapters/[chapterId]/designations/route.ts`
- Modify: `src/app/api/chapters/[chapterId]/role-definitions/route.ts`
- Modify: `src/app/api/chapters/[chapterId]/role-definitions/[roleId]/route.ts`
- Modify: `src/hooks/useDesignations.ts`
- Modify: `src/hooks/useRoleDefinitions.ts`

**Designations API:** Add `title` field to assignment schema and queries.

**Role definitions API:**
- GET: Include `maxPerSlide` and `displayMode` in response
- PUT: Accept `maxPerSlide` and `displayMode` updates
- GET for role list: Include inactive roles (add `?includeInactive=true` param)

**Hooks:** Add `title` to Designation type, `maxPerSlide` and `displayMode` to RoleDefinition type.

---

### Task 3: Designations Page UI Improvements

**Files:**
- Modify: `src/app/(dashboard)/designations/page.tsx`

**3a. Show deactivated roles**
- Add a "Show inactive" toggle at the bottom of the page
- Inactive roles shown with reduced opacity and a "Reactivate" or "Delete" button
- Only custom/inactive roles can be permanently deleted

**3b. Member reordering within roles**
- Add @dnd-kit sortable to each role's member list
- Drag handle (GripVertical) on each member row
- Order persisted via the `order` field on ChapterDesignation
- Save order on explicit "Save" button click (not auto-save on drag)

**3c. Inline sub-role title**
- When a role has `allowMultiple: true`, each member row shows a small text input for `title`
- User can type "Go Green Coordinator" etc.
- Same member can be added multiple times (unique constraint now allows this via different titles)

**3d. Display mode on role header bar**
- Small dropdown on the role header: "Show: Company Info ▾" / "Show: Role Title ▾" / "Show: Name Only ▾"
- Changes `displayMode` on the `RoleDefinition` directly (not per slide-mapping)
- When role-level displayMode changes, all linked slide-mappings inherit it

**3e. Max per slide config**
- Show "Max/slide: 8" badge on multi-person role headers
- Click to edit — small inline number input
- Default comes from global setting, role can override

---

### Task 4: Even Distribution Algorithm

**Files:**
- Modify: `src/lib/ppt/generators/designation.ts`

**Algorithm:** Given `totalMembers` and `maxPerSlide`:
```typescript
function distributeEvenly(total: number, max: number): number[] {
  if (total <= max) return [total];
  const numSlides = Math.ceil(total / max);
  const base = Math.floor(total / numSlides);
  const remainder = total % numSlides;
  // First `remainder` slides get base+1, rest get base
  return Array.from({ length: numSlides }, (_, i) => i < remainder ? base + 1 : base);
}
```

Examples:
- 29, max 8 → [8, 7, 7, 7] (4 slides)
- 17, max 8 → [6, 6, 5] (3 slides)
- 10, max 5 → [5, 5] (2 slides)

Use this in `buildDesignationSlides()` to split multi-person slides.

---

### Task 5: Convert Static Slides to Data-Driven

**Files:**
- Modify: `src/lib/ppt-slides.ts`

Change all STATIC slides to DATA_DRIVEN so they can have updatable images/content:
- "Please Keep Phones on Silent" → DATA_DRIVEN
- "Purpose & Overview" → DATA_DRIVEN
- "Our Core Values" → DATA_DRIVEN
- "Education Slot" → DATA_DRIVEN (already)
- "BNI Code of Ethics" → DATA_DRIVEN
- "Weekly Presentation" title → DATA_DRIVEN
- "Did We Skip Anyone?" → DATA_DRIVEN
- "Visitor Introductions" → DATA_DRIVEN
- "VP Report" title → DATA_DRIVEN
- "ST Report" title → DATA_DRIVEN
- "Visitor Experience Sharing" → DATA_DRIVEN
- "ST Report Details" title → DATA_DRIVEN
- "Total Annual Investment" → DATA_DRIVEN
- "Inclusions in Experience Fees" → DATA_DRIVEN
- "VP Report 2" title → DATA_DRIVEN
- "Thank You" → DATA_DRIVEN

Update SlideDefinition DB rows to match.

---

### Task 6: Global Default Setting for Max Per Slide

**Files:**
- Modify: `prisma/schema.prisma` (Chapter.settings JSON)
- Modify: `src/app/(dashboard)/settings/page.tsx` or relevant settings tab
- Modify: `src/lib/ppt/generators/designation.ts`

Store `maxPerSlide` default in `Chapter.settings` JSON field (no schema change needed — it's already a Json field).

Generator reads: `role.maxPerSlide || chapter.settings.maxPerSlide || 8`

---

### Execution Order

1. Schema + migration (Task 1)
2. API updates (Task 2)  
3. UI improvements (Task 3)
4. Even distribution (Task 4)
5. Static→Data-Driven (Task 5)
6. Global setting (Task 6)

### Verification

- Typecheck: `npx tsc --noEmit`
- Build: `npx next build`
- Manual test: designations page loads, members can be reordered, sub-roles can be added, display mode dropdown works, deactivated roles visible
- PPT generation: auto-generate produces correct slide distribution (8+7+7+7 not 8+8+8+5)
