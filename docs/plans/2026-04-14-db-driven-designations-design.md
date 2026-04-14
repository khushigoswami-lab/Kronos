# DB-Driven Designations System

**Date:** 2026-04-14
**Status:** Approved
**Author:** Sasha + Claude

## Problem

The current designations system is hardcoded to 9 roles via a Prisma enum (`ChapterRole`). This has three problems:

1. **PPT disconnect** — the designations UI writes to `ChapterDesignation` table, but PPT auto-generate reads from `member.chapterRole` (a single-value field). Changes on the designations page don't flow to slides.
2. **Inflexible** — adding a role requires a code change + migration + deploy. Different chapters need different role sets.
3. **No review cadence** — admins don't know which roles need weekly updates vs. ones that stay for a full tenure.

## Solution

Move roles from a Prisma enum to a DB table. Each chapter gets its own role definitions. Wire PPT auto-generate to read from the new tables. Add frequency tags so admins know what to review and when.

---

## 1. Data Model

### New Tables

#### `RoleDefinition`

Per-chapter role configuration. Replaces the `ChapterRole` enum.

```prisma
model RoleDefinition {
  id             String           @id @default(uuid())
  chapterId      String
  chapter        Chapter          @relation(fields: [chapterId], references: [id], onDelete: Cascade)
  name           String           // "President", "LVH", "Hype Master"
  slug           String           // "president", "lvh", "hype-master" (stable key)
  allowMultiple  Boolean          @default(false)
  frequency      RoleFrequency    @default(TENURE)
  displayOrder   Int              @default(0)
  isActive       Boolean          @default(true)
  createdAt      DateTime         @default(now())
  updatedAt      DateTime         @updatedAt

  designations   ChapterDesignation[]
  slideMappings  RoleSlideMapping[]

  @@unique([chapterId, slug])
  @@index([chapterId, isActive])
}

enum RoleFrequency {
  WEEKLY
  MONTHLY
  TENURE
}
```

#### `ChapterDesignation` (updated)

Replace `role ChapterRole` with `roleDefinitionId` FK.

```prisma
model ChapterDesignation {
  id               String          @id @default(uuid())
  chapterId        String
  chapter          Chapter         @relation(fields: [chapterId], references: [id], onDelete: Cascade)
  roleDefinitionId String
  roleDefinition   RoleDefinition  @relation(fields: [roleDefinitionId], references: [id], onDelete: Cascade)
  memberId         String
  member           Member          @relation(fields: [memberId], references: [id], onDelete: Cascade)
  isPrimary        Boolean         @default(false)
  order            Int             @default(0)
  createdAt        DateTime        @default(now())
  updatedAt        DateTime        @updatedAt

  @@unique([chapterId, roleDefinitionId, memberId])
  @@index([chapterId, roleDefinitionId])
  @@index([memberId])
}
```

#### `RoleSlideMapping`

Connects a role to one or more PPT slide positions. Managed by super admin initially, editable by chapter admin.

```prisma
model RoleSlideMapping {
  id               String         @id @default(uuid())
  roleDefinitionId String
  roleDefinition   RoleDefinition @relation(fields: [roleDefinitionId], references: [id], onDelete: Cascade)
  slideTemplateKey String         // e.g. "single_person", "grid", "committee", "side_by_side"
  slideId          String         // e.g. "slide_04_president_announcement_1"
  displayOrder     Int            @default(0)
  createdAt        DateTime       @default(now())

  @@unique([roleDefinitionId, slideId])
  @@index([roleDefinitionId])
}
```

### Slide Template Types (matching Python TEMPLATE_MAP keys)

These keys are used **only by the Node.js `buildSlideData` function** to determine what JSON shape to build. The Node route builds the slide data dict and sends it to Python's `/generate-full` endpoint — Python never sees these template keys directly.

| `slideTemplateKey` | Python TEMPLATE_MAP key | Python function | Use case |
|---|---|---|---|
| `single_person` | `single_person` | `build_single_person_slide()` | One person full slide (President announcements) |
| `side_by_side` | `side_by_side` | `build_side_by_side_slide()` | Two people side by side (VP, ST leadership) |
| `grid` | `grid` | `build_grid_slide()` | Multiple people grid (Visitor Host, Mentors, Extended LT) |
| `committee` | `committee` | `build_committee_slide()` | Rows of 3 (Membership Committee) |

The `slideTemplateKey` column should be validated against this allowed set — not free-text.

### Fields Removed (after migration)

- `Member.chapterRole` — single-value field, replaced by `ChapterDesignation` join
- `ChapterRole` enum — replaced by `RoleDefinition` table
- Old `ChapterDesignation.role` column — replaced by `roleDefinitionId` FK

---

## 2. Default Role Template

When a chapter is created, seed these roles automatically:

| # | Name | Slug | allowMultiple | frequency | Slide Template |
|---|------|------|--------------|-----------|----------------|
| 1 | President | president | false | TENURE | single_person x13 |
| 2 | Vice President | vice-president | false | TENURE | side_by_side x1 |
| 3 | Secretary / Treasurer | secretary-treasurer | false | TENURE | side_by_side x1, single_person x1 |
| 4 | LVH | lvh | true | WEEKLY | single_person x1 |
| 5 | Visitor Host | visitor-host | true | WEEKLY | grid x1 |
| 6 | Membership Committee | membership-committee | true | MONTHLY | committee x1 |
| 7 | Extended LT | extended-lt | true | TENURE | grid x1 |
| 8 | Mentor Coordinator | mentor-coordinator | false | TENURE | single_person x1 |
| 9 | Mentor | mentor | true | TENURE | grid x1 |

Chapters can add/remove/rename roles after creation. The template is just a starting point.

---

## 3. API Routes

### Role Definitions CRUD

**`GET /api/chapters/[chapterId]/role-definitions`**
- Returns all active role definitions for the chapter, ordered by `displayOrder`
- Includes count of current assignees per role
- Includes `lastUpdated` (most recent `ChapterDesignation.updatedAt` per role)

**`POST /api/chapters/[chapterId]/role-definitions`**
- Create a new role: `{ name, allowMultiple, frequency }`
- Auto-generates slug from name
- Sets `displayOrder` to max + 1

**`PUT /api/chapters/[chapterId]/role-definitions/[roleId]`**
- Update role: `{ name?, allowMultiple?, frequency?, displayOrder?, isActive? }`
- Soft-delete via `isActive: false`

**`PUT /api/chapters/[chapterId]/role-definitions/reorder`**
- Bulk reorder: `{ orderedIds: string[] }`

### Designations (updated)

**`GET /api/chapters/[chapterId]/designations`**
- Returns all designations grouped by role definition
- Each designation includes member info (name, company, photo)
- Grouped by frequency for the UI

**`POST /api/chapters/[chapterId]/designations`**
- Assign member: `{ roleDefinitionId, memberId, isPrimary? }`
- Single assignment (not bulk replace) — more granular control

**`DELETE /api/chapters/[chapterId]/designations/[designationId]`**
- Remove a single assignment

**`PUT /api/chapters/[chapterId]/designations/[designationId]/primary`**
- Toggle primary status (and un-primary others in same role)

### Slide Mappings

**`GET /api/chapters/[chapterId]/slide-mappings`**
- Returns all slide mappings for the chapter's roles

**`PUT /api/chapters/[chapterId]/role-definitions/[roleId]/slide-mappings`**
- Set slide mappings for a role: `{ mappings: [{ slideTemplateKey, slideId, displayOrder }] }`
- Replaces all existing mappings for that role

---

## 4. UI Design

### Designations Page (`/designations`)

The page layout uses the existing shadcn/ui Card + Badge component patterns already established in the app. Consistent with the current theme system (dark/light mode via CSS variables).

#### Layout Structure

```
+-----------------------------------------------------------+
| Crown  Designations                        [Save Changes] |
| Assign chapter roles. These feed into PPT automatically.  |
| [3 members assigned] [5 total assignments] [Unsaved]      |
+-----------------------------------------------------------+
|                                                            |
| --- REVIEW WEEKLY  (amber indicator) -----------------    |
|                                                            |
| Card: LVH                          last updated 2d ago    |
|   [* Priya Sharma]  [x]                                   |
|   [  Rahul Verma ]  [x]  [star]                           |
|   [+ Add member...]                                       |
|                                                            |
| Card: Visitor Host                  last updated 2d ago    |
|   [* Deepak Nair]   [x]                                   |
|   [  Anita Roy  ]   [x]  [star]                           |
|   [+ Add member...]                                       |
|                                                            |
| --- REVIEW MONTHLY (blue indicator) -----------------     |
|                                                            |
| Card: Membership Committee          last updated 15d ago  |
|   [* Sanjay Patel]  [x]                                   |
|   [  Meera Das   ]  [x]  [star]                           |
|   [+ Add member...]                                       |
|                                                            |
| --- TENURE ROLES   (green indicator) ----------------     |
|                                                            |
| Card: President                     last updated 45d ago  |
|   [* Vikram Singh]  [x]                                   |
|                                                            |
| Card: Vice President                last updated 45d ago  |
|   [* Neha Gupta  ]  [x]                                   |
|                                                            |
| ... more roles ...                                        |
|                                                            |
+-----------------------------------------------------------+
| [Gear] Manage Roles                                       |
+-----------------------------------------------------------+
```

#### Frequency Group Headers

Each group gets a colored dot + label + description:
- **Amber dot** — "Review Weekly" — "These roles typically change each meeting"
- **Blue dot** — "Review Monthly" — "Check these at the start of each month"
- **Green dot** — "Tenure Roles" — "Fixed for the current leadership term"

#### "Needs Review" Badge

A role shows a subtle amber "needs review" badge when:
- `frequency = WEEKLY` and `lastUpdated > 7 days ago`
- `frequency = MONTHLY` and `lastUpdated > 30 days ago`
- `frequency = TENURE` — never shows (these are intentionally stable)

This is purely informational — it doesn't block anything.

#### Member Selector

Reuse the existing `MemberSearchSelect` component (already built). Filtered to active members only. Shows member name + company. Already handles search, keyboard nav, and popover behavior.

#### Auto-Save vs Manual Save

Keep the current manual save pattern (explicit "Save Changes" button with unsaved changes badge). This is safer for bulk assignment changes and matches the existing UX.

### Manage Roles Panel

Accessible via a "Manage Roles" button at the bottom of the designations page. Opens as an expandable section (not a separate page — keeps context).

```
+-----------------------------------------------------------+
| Manage Roles                                    [Collapse] |
+-----------------------------------------------------------+
|                                                            |
| Drag  | Role Name            | Multi? | Frequency | [...]  |
| ===== | ==================== | ====== | ========= | =====  |
|  ☰    | President            |   No   |  Tenure   | [Edit] |
|  ☰    | Vice President       |   No   |  Tenure   | [Edit] |
|  ☰    | Secretary / Treasurer|   No   |  Tenure   | [Edit] |
|  ☰    | LVH                  |  Yes   |  Weekly   | [Edit] |
|  ☰    | Visitor Host         |  Yes   |  Weekly   | [Edit] |
|  ☰    | Hype Master          |   No   |  Weekly   | [Edit] |
|  ...                                                       |
|                                                            |
| [+ Add New Role]                                           |
+-----------------------------------------------------------+
```

Edit opens an inline form or dialog:
- Role name (text input)
- Allow multiple members (toggle)
- Frequency (select: Weekly / Monthly / Tenure)
- Slide mappings (for admin/super-admin — collapsible "Advanced" section)
- Deactivate role (danger zone)

### Slide Mapping Config (Advanced section within role edit)

Only shown to admin/super-admin users. Collapsible "Slide Settings" section within the role edit dialog.

```
+-------------------------------------------+
| Slide Settings                             |
+-------------------------------------------+
| Template: [single_person ▼]               |
|                                            |
| Slide positions:                           |
|   slide_04_president_announcement_1   [x]  |
|   slide_10_president_announcement_2   [x]  |
|   slide_16_president_announcement_3   [x]  |
|   [+ Add slide position]                   |
+-------------------------------------------+
```

The slide template dropdown shows the 4 available types. Slide positions are free-text IDs that must match the PPT template. This is a power-user feature — most admins won't touch it.

---

## 5. PPT Auto-Generate Wiring

### Current Flow (to be replaced)

```
member.chapterRole (enum) → ROLE_ENUM_TO_LABEL map → ROLE_SLIDE_MAP → hardcoded slide builder
```

### New Flow

```
ChapterDesignation → RoleDefinition → RoleSlideMapping → dynamic slide builder
```

### Implementation

Both GET and POST handlers in `src/app/api/ppt/auto-generate/route.ts` currently read `member.chapterRole`. Both must be migrated to read from `ChapterDesignation` + `RoleDefinition` instead.

In the POST handler (slide generation):

1. **Fetch designations with role definitions and slide mappings:**
```typescript
const designations = await prisma.chapterDesignation.findMany({
  where: { chapterId },
  include: {
    member: { select: { firstName, lastName, company, category, profile: { select: { memberPhotoUrl } } } },
    roleDefinition: { include: { slideMappings: { orderBy: { displayOrder: "asc" } } } },
  },
  orderBy: [{ roleDefinition: { displayOrder: "asc" } }, { isPrimary: "desc" }, { order: "asc" }],
});
```

2. **Group by role definition:**
```typescript
const byRole = Map<string, { role: RoleDefinition, members: Member[] }>;
```

3. **Build slides dynamically:**
```typescript
for (const [roleId, { role, members }] of byRole) {
  for (const mapping of role.slideMappings) {
    const slideData = buildSlideData(mapping.slideTemplateKey, members, role);
    slides[mapping.slideId] = slideData;
  }
}
```

4. **`buildSlideData` maps template key to data shape:**

| Template Key | Data Shape |
|---|---|
| `single_person` | `{ name, photo }` — uses primary member or first |
| `side_by_side` | `{ name, subtitle: role.name, photo }` |
| `grid` | `{ people: [{ name, role, photo }] }` — all members |
| `committee` | `{ rows: [[{ name, role, photo }], ...] }` — chunked by 3 |

The Python PPT service needs **zero changes** — the Node route builds the same JSON data shapes it already expects. The `slideTemplateKey` is only used by the Node `buildSlideData` function to decide what shape to emit.

---

## 6. Migration Strategy

### Phase 1: Add new tables, seed data, build UI

1. Create `RoleDefinition`, update `ChapterDesignation`, create `RoleSlideMapping` tables
2. Write migration that:
   - Creates `RoleDefinition` rows from the current 9 enum values for each existing chapter
   - Migrates existing `ChapterDesignation` rows to use `roleDefinitionId` instead of `role` enum
   - Seeds `RoleSlideMapping` from the current hardcoded `ROLE_SLIDE_MAP`
3. Build new UI (designations page + manage roles)
4. Wire PPT auto-generate to new tables

### Phase 2: Cleanup (follow-up PR)

1. Remove `ChapterRole` enum from schema
2. Remove `member.chapterRole` field
3. Remove `ROLE_ENUM_TO_LABEL`, `ROLE_SLIDE_MAP`, `ROLE_CONFIG` hardcoded maps
4. Remove old hooks/API routes

### Deploy Steps (per README)

```bash
# On VM:
ssh bni@192.168.2.25
cd /home/bni/bni-tlr
git pull origin main
docker compose run --rm app npx prisma migrate deploy
docker compose build app
docker compose up -d app
```

---

## 7. Implementation Steps

### Step 1: Schema + Migration
- Add `RoleDefinition`, `RoleSlideMapping` models to schema
- Update `ChapterDesignation` to use `roleDefinitionId` FK
- Write data migration to seed role definitions from existing enum values
- Migrate existing designation rows

### Step 2: API Routes — Role Definitions
- CRUD for `/api/chapters/[chapterId]/role-definitions`
- Reorder endpoint
- Include slide mapping sub-routes

### Step 3: API Routes — Designations (updated)
- Update GET to join through `roleDefinition` instead of enum
- Update POST/DELETE to use `roleDefinitionId`
- Add primary toggle endpoint

### Step 4: Hooks + Types
- New `useRoleDefinitions` hook (CRUD operations)
- Update `useDesignations` hook to work with role definition IDs
- Remove `ChapterRole` enum imports from frontend

### Step 5: Designations Page (new UI)
- Frequency-grouped layout with colored indicators
- "Needs review" badges based on `lastUpdated` vs frequency
- Reuse existing `MemberSearchSelect` component
- Manage Roles expandable section with inline edit

### Step 6: Slide Mapping UI
- Advanced section within role edit dialog
- Template type dropdown + slide position list
- Only visible to admin/super-admin

### Step 7: PPT Auto-Generate Wiring
- Replace hardcoded `ROLE_SLIDE_MAP` + `ROLE_ENUM_TO_LABEL` with DB queries
- Migrate **both** GET handler (preview) and POST handler (generation) to use `ChapterDesignation` + `RoleDefinition`
- Dynamic `buildSlideData` function
- Update `src/app/api/ppt/members/route.ts` to join via designations
- No Python service changes needed

### Step 8: Default Template Seeding
- On chapter creation, auto-seed the 9 default roles + slide mappings
- Ensure existing chapters get roles migrated from enum

### Step 9: Cleanup (Phase 2)
- Remove `ChapterRole` enum
- Remove `member.chapterRole` field
- Remove hardcoded role maps
- Clean up old types/imports

---

## 8. Files Changed

### Phase 1 (this PR)

| File | Change |
|------|--------|
| `prisma/schema.prisma` | Add `RoleDefinition`, `RoleSlideMapping`, `RoleFrequency` enum; update `ChapterDesignation` |
| `prisma/migrations/YYYYMMDD_*` | Migration + data seed |
| `src/app/api/chapters/[chapterId]/role-definitions/route.ts` | New — CRUD |
| `src/app/api/chapters/[chapterId]/role-definitions/[roleId]/route.ts` | New — single role update |
| `src/app/api/chapters/[chapterId]/role-definitions/[roleId]/slide-mappings/route.ts` | New — mapping config |
| `src/app/api/chapters/[chapterId]/role-definitions/reorder/route.ts` | New — bulk reorder |
| `src/app/api/chapters/[chapterId]/designations/route.ts` | Update to use roleDefinitionId |
| `src/hooks/useRoleDefinitions.ts` | New — role CRUD hook |
| `src/hooks/useDesignations.ts` | Update types, remove enum dependency |
| `src/app/(dashboard)/designations/page.tsx` | Rewrite — frequency groups, manage roles, review badges |
| `src/app/api/ppt/auto-generate/route.ts` | Replace hardcoded maps with DB queries (both GET and POST handlers) |
| `src/app/api/ppt/members/route.ts` | Update — stop reading `member.chapterRole`, join via designations |

### Phase 2 (cleanup PR)

These files still reference `ChapterRole` enum or `member.chapterRole` and must be cleaned up:

| File | Change |
|------|--------|
| `src/lib/validations/member.ts` | Remove `CHAPTER_ROLES` array, `CHAPTER_ROLE_LABELS` map, `chapterRole` from zod schemas |
| `src/components/forms/MemberForm.tsx` | Remove chapter role dropdown (roles are now managed on designations page) |
| `src/app/api/chapters/[chapterId]/members/route.ts` | Stop writing `chapterRole` on member create |
| `src/app/api/chapters/[chapterId]/members/[id]/route.ts` | Stop writing `chapterRole` on member update |
| `src/hooks/useMembers.ts` | Remove `chapterRole` from Member interface |
| `prisma/schema.prisma` | Remove `ChapterRole` enum, remove `Member.chapterRole` field |

---

## 9. What This Does NOT Change

- **Python PPT service** — no changes. It receives the same JSON data shapes.
- **Non-role PPT slides** — welcome, champions, green smiley, weekly presentations, VP report stats, weekly stats slides all remain unchanged in the auto-generate route. Only role-based slides are rewired.
- **Seating arrangement** — completely separate system, untouched.
- **Member profiles** — untouched.
- **Scoring system** — untouched.
- **Auth/permissions** — existing admin/super-admin roles apply. No new auth needed.
