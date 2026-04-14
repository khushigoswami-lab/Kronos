# DB-Driven Designations Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace the hardcoded `ChapterRole` enum with a DB-driven role system so each chapter can define its own roles, assign members via the UI, and have those assignments flow automatically into PPT slide generation.

**Architecture:** New `RoleDefinition` table holds per-chapter role configs. Updated `ChapterDesignation` links members to role definitions via FK. `RoleSlideMapping` connects roles to PPT slide positions. The designations page groups roles by frequency (weekly/monthly/tenure) with review badges. PPT auto-generate reads from these tables instead of the old enum.

**Tech Stack:** Next.js 16 (App Router), Prisma 5.22.0, PostgreSQL 15, React 19, shadcn/ui, TanStack Query, Zod

**Design doc:** `docs/plans/2026-04-14-db-driven-designations-design.md`

---

## Task 1: Schema — Add RoleDefinition, RoleSlideMapping, Update ChapterDesignation

**Files:**
- Modify: `prisma/schema.prisma` (lines 63-73 enum, lines 115-145 Chapter model, lines 531-546 ChapterDesignation)

**Step 1: Add RoleFrequency enum and RoleDefinition model**

In `prisma/schema.prisma`, add after the `ChapterRole` enum (line 73):

```prisma
enum RoleFrequency {
  WEEKLY
  MONTHLY
  TENURE
}

model RoleDefinition {
  id             String           @id @default(uuid())
  chapterId      String
  chapter        Chapter          @relation(fields: [chapterId], references: [id], onDelete: Cascade)
  name           String
  slug           String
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
```

**Step 2: Add RoleSlideMapping model**

Add after `RoleDefinition`:

```prisma
model RoleSlideMapping {
  id               String         @id @default(uuid())
  roleDefinitionId String
  roleDefinition   RoleDefinition @relation(fields: [roleDefinitionId], references: [id], onDelete: Cascade)
  slideTemplateKey String
  slideId          String
  displayOrder     Int            @default(0)
  createdAt        DateTime       @default(now())

  @@unique([roleDefinitionId, slideId])
  @@index([roleDefinitionId])
}
```

**Step 3: Update ChapterDesignation model**

Replace the existing `ChapterDesignation` model (lines 531-546) with:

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

**Step 4: Add relations to Chapter model**

In the `Chapter` model (line 141), add:

```prisma
  roleDefinitions  RoleDefinition[]
```

**Step 5: Generate migration (do NOT apply yet)**

Run:
```bash
npx prisma migrate dev --name add_role_definitions --create-only
```

This creates the SQL file without applying it. We need to add data migration logic first.

**Step 6: Add data migration SQL to the migration file**

Open the generated migration file in `prisma/migrations/YYYYMMDD_add_role_definitions/migration.sql` and append the data migration SQL **after** the table creation statements but **before** any foreign key constraints that reference the new columns:

```sql
-- Seed RoleDefinition rows for each existing chapter from the ChapterRole enum values
INSERT INTO "RoleDefinition" ("id", "chapterId", "name", "slug", "allowMultiple", "frequency", "displayOrder", "isActive", "createdAt", "updatedAt")
SELECT
  gen_random_uuid(),
  c.id,
  role_data.name,
  role_data.slug,
  role_data.allow_multiple,
  role_data.frequency::"RoleFrequency",
  role_data.display_order,
  true,
  NOW(),
  NOW()
FROM "Chapter" c
CROSS JOIN (VALUES
  ('President',              'president',              false, 'TENURE',  1),
  ('Vice President',         'vice-president',         false, 'TENURE',  2),
  ('Secretary / Treasurer',  'secretary-treasurer',    false, 'TENURE',  3),
  ('LVH',                    'lvh',                    true,  'WEEKLY',  4),
  ('Visitor Host',           'visitor-host',           true,  'WEEKLY',  5),
  ('Membership Committee',   'membership-committee',   true,  'MONTHLY', 6),
  ('Extended LT',            'extended-lt',            true,  'TENURE',  7),
  ('Mentor Coordinator',     'mentor-coordinator',     false, 'TENURE',  8),
  ('Mentor',                 'mentor',                 true,  'TENURE',  9)
) AS role_data(name, slug, allow_multiple, frequency, display_order);

-- Migrate existing ChapterDesignation rows: map old enum role → new roleDefinitionId
-- Map enum values to slugs for lookup
UPDATE "ChapterDesignation" cd
SET "roleDefinitionId" = rd.id
FROM "RoleDefinition" rd
WHERE cd."chapterId" = rd."chapterId"
  AND rd."slug" = CASE cd."role"
    WHEN 'PRESIDENT' THEN 'president'
    WHEN 'VICE_PRESIDENT' THEN 'vice-president'
    WHEN 'SECRETARY_TREASURER' THEN 'secretary-treasurer'
    WHEN 'LVH' THEN 'lvh'
    WHEN 'VISITOR_HOST' THEN 'visitor-host'
    WHEN 'MEMBERSHIP_COMMITTEE' THEN 'membership-committee'
    WHEN 'EXTENDED_LT' THEN 'extended-lt'
    WHEN 'MENTOR_COORDINATOR' THEN 'mentor-coordinator'
    WHEN 'MENTOR' THEN 'mentor'
  END;

-- Seed RoleSlideMapping for the default slide mapping
-- President → 13 single_person slides
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, 'single_person', slide_data.slide_id, slide_data.display_order, NOW()
FROM "RoleDefinition" rd
CROSS JOIN (VALUES
  ('slide_04_president_announcement_1',  1),
  ('slide_10_president_announcement_2',  2),
  ('slide_16_president_announcement_3',  3),
  ('slide_24_president_announcement_4',  4),
  ('slide_27_president_announcement_5',  5),
  ('slide_36_president_announcement_6',  6),
  ('slide_38_president_announcement_7',  7),
  ('slide_41_president_announcement_8',  8),
  ('slide_48_president_announcement_9',  9),
  ('slide_64_president_announcement_10', 10),
  ('slide_68_president_announcement_11', 11),
  ('slide_75_president_announcement_12', 12),
  ('slide_91_president_announcement_13', 13)
) AS slide_data(slide_id, display_order)
WHERE rd."slug" = 'president';

-- Vice President → 1 side_by_side slide
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, 'side_by_side', 'slide_11_leadership_team', 1, NOW()
FROM "RoleDefinition" rd WHERE rd."slug" = 'vice-president';

-- Secretary Treasurer → 1 side_by_side + 1 single_person
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, slide_data.template, slide_data.slide_id, slide_data.display_order, NOW()
FROM "RoleDefinition" rd
CROSS JOIN (VALUES
  ('side_by_side',  'slide_13_leadership_team_2', 1),
  ('single_person', 'slide_81_st_announcement',   2)
) AS slide_data(template, slide_id, display_order)
WHERE rd."slug" = 'secretary-treasurer';

-- LVH → 1 single_person
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, 'single_person', 'slide_14_visitor_host_lead', 1, NOW()
FROM "RoleDefinition" rd WHERE rd."slug" = 'lvh';

-- Visitor Host → 1 grid
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, 'grid', 'slide_15_visitor_host_members', 1, NOW()
FROM "RoleDefinition" rd WHERE rd."slug" = 'visitor-host';

-- Membership Committee → 1 committee
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, 'committee', 'slide_12_membership_committee', 1, NOW()
FROM "RoleDefinition" rd WHERE rd."slug" = 'membership-committee';

-- Extended LT → 1 grid
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, 'grid', 'slide_17_extended_lt', 1, NOW()
FROM "RoleDefinition" rd WHERE rd."slug" = 'extended-lt';

-- Mentor Coordinator → 1 single_person
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, 'single_person', 'slide_22_mentor_coordinator', 1, NOW()
FROM "RoleDefinition" rd WHERE rd."slug" = 'mentor-coordinator';

-- Mentor → 1 grid
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, 'grid', 'slide_23_mentors', 1, NOW()
FROM "RoleDefinition" rd WHERE rd."slug" = 'mentor';
```

**Important:** The migration must handle the column transition for `ChapterDesignation`:
1. The auto-generated migration will add `roleDefinitionId` column
2. The data migration populates it from the old `role` enum column
3. Then the old `role` column can be dropped and `roleDefinitionId` made NOT NULL

Review the generated migration SQL carefully. You may need to reorder statements so that:
- `RoleDefinition` table is created first
- `roleDefinitionId` is added as nullable to `ChapterDesignation`
- Data migration runs (UPDATE statements)
- `roleDefinitionId` is made NOT NULL
- Old `role` column is dropped
- New unique constraint `(chapterId, roleDefinitionId, memberId)` is added
- Old unique constraint `(chapterId, memberId, role)` is dropped

**Step 7: Apply migration**

```bash
npx prisma migrate dev
```

**Step 8: Verify migration**

```bash
npx prisma studio
```

Check that:
- `RoleDefinition` table has 9 rows per chapter
- `RoleSlideMapping` has the correct mappings
- `ChapterDesignation` rows have `roleDefinitionId` populated
- Old `role` column is gone

**Step 9: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/
git commit -m "feat: add RoleDefinition, RoleSlideMapping tables; migrate ChapterDesignation from enum to FK"
```

---

## Task 2: API Routes — Role Definitions CRUD

**Files:**
- Create: `src/app/api/chapters/[chapterId]/role-definitions/route.ts`
- Create: `src/app/api/chapters/[chapterId]/role-definitions/[roleId]/route.ts`
- Create: `src/app/api/chapters/[chapterId]/role-definitions/reorder/route.ts`

**Step 1: Create role-definitions list + create route**

Create `src/app/api/chapters/[chapterId]/role-definitions/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const createSchema = z.object({
  name: z.string().min(1).max(100),
  allowMultiple: z.boolean().default(false),
  frequency: z.enum(["WEEKLY", "MONTHLY", "TENURE"]).default("TENURE"),
});

// GET /api/chapters/:chapterId/role-definitions
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role === "CHAPTER_ADMIN" && session.user.chapterId !== chapterId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const roles = await prisma.roleDefinition.findMany({
      where: { chapterId, isActive: true },
      include: {
        designations: {
          include: {
            member: {
              select: { id: true, firstName: true, lastName: true },
            },
          },
          orderBy: [{ isPrimary: "desc" }, { order: "asc" }],
        },
        slideMappings: {
          orderBy: { displayOrder: "asc" },
        },
        _count: {
          select: { designations: true },
        },
      },
      orderBy: { displayOrder: "asc" },
    });

    // Compute lastUpdated per role
    const rolesWithMeta = roles.map((role) => {
      const lastDesignation = role.designations.reduce(
        (latest, d) => (d.updatedAt > latest ? d.updatedAt : latest),
        role.createdAt
      );
      return {
        ...role,
        assigneeCount: role._count.designations,
        lastUpdated: lastDesignation,
      };
    });

    return NextResponse.json({ data: rolesWithMeta });
  } catch (error) {
    console.error("Error fetching role definitions:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/chapters/:chapterId/role-definitions
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role === "CHAPTER_ADMIN" && session.user.chapterId !== chapterId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = createSchema.parse(body);
    const slug = slugify(parsed.name);

    // Get next display order
    const maxOrder = await prisma.roleDefinition.aggregate({
      where: { chapterId },
      _max: { displayOrder: true },
    });

    const role = await prisma.roleDefinition.create({
      data: {
        chapterId,
        name: parsed.name,
        slug,
        allowMultiple: parsed.allowMultiple,
        frequency: parsed.frequency,
        displayOrder: (maxOrder._max.displayOrder ?? 0) + 1,
      },
    });

    return NextResponse.json({ data: role }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    console.error("Error creating role definition:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
```

**Step 2: Create single role update/delete route**

Create `src/app/api/chapters/[chapterId]/role-definitions/[roleId]/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

interface RouteParams {
  params: Promise<{ chapterId: string; roleId: string }>;
}

const updateSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  allowMultiple: z.boolean().optional(),
  frequency: z.enum(["WEEKLY", "MONTHLY", "TENURE"]).optional(),
  isActive: z.boolean().optional(),
});

// GET /api/chapters/:chapterId/role-definitions/:roleId
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, roleId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const role = await prisma.roleDefinition.findFirst({
      where: { id: roleId, chapterId },
      include: {
        designations: {
          include: {
            member: { select: { id: true, firstName: true, lastName: true, company: true } },
          },
          orderBy: [{ isPrimary: "desc" }, { order: "asc" }],
        },
        slideMappings: { orderBy: { displayOrder: "asc" } },
      },
    });

    if (!role) {
      return NextResponse.json({ error: "Role not found" }, { status: 404 });
    }

    return NextResponse.json({ data: role });
  } catch (error) {
    console.error("Error fetching role:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PUT /api/chapters/:chapterId/role-definitions/:roleId
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, roleId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role === "CHAPTER_ADMIN" && session.user.chapterId !== chapterId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = updateSchema.parse(body);

    const role = await prisma.roleDefinition.update({
      where: { id: roleId },
      data: parsed,
    });

    return NextResponse.json({ data: role });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    console.error("Error updating role:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
```

**Step 3: Create reorder route**

Create `src/app/api/chapters/[chapterId]/role-definitions/reorder/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const reorderSchema = z.object({
  orderedIds: z.array(z.string().uuid()),
});

// PUT /api/chapters/:chapterId/role-definitions/reorder
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role === "CHAPTER_ADMIN" && session.user.chapterId !== chapterId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const { orderedIds } = reorderSchema.parse(body);

    await prisma.$transaction(
      orderedIds.map((id, index) =>
        prisma.roleDefinition.update({
          where: { id },
          data: { displayOrder: index + 1 },
        })
      )
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    console.error("Error reordering roles:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
```

**Step 4: Commit**

```bash
git add src/app/api/chapters/\[chapterId\]/role-definitions/
git commit -m "feat: add role definitions CRUD API routes"
```

---

## Task 3: API Routes — Slide Mappings

**Files:**
- Create: `src/app/api/chapters/[chapterId]/role-definitions/[roleId]/slide-mappings/route.ts`

**Step 1: Create slide mappings route**

Create `src/app/api/chapters/[chapterId]/role-definitions/[roleId]/slide-mappings/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

interface RouteParams {
  params: Promise<{ chapterId: string; roleId: string }>;
}

const ALLOWED_TEMPLATES = ["single_person", "side_by_side", "grid", "committee"] as const;

const mappingSchema = z.object({
  mappings: z.array(
    z.object({
      slideTemplateKey: z.enum(ALLOWED_TEMPLATES),
      slideId: z.string().min(1),
      displayOrder: z.number().int().min(0).default(0),
    })
  ),
});

// GET slide mappings for a role
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { roleId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const mappings = await prisma.roleSlideMapping.findMany({
      where: { roleDefinitionId: roleId },
      orderBy: { displayOrder: "asc" },
    });

    return NextResponse.json({ data: mappings });
  } catch (error) {
    console.error("Error fetching slide mappings:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PUT — replace all slide mappings for a role
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, roleId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role === "CHAPTER_ADMIN" && session.user.chapterId !== chapterId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const { mappings } = mappingSchema.parse(body);

    await prisma.$transaction(async (tx) => {
      await tx.roleSlideMapping.deleteMany({ where: { roleDefinitionId: roleId } });

      if (mappings.length > 0) {
        await tx.roleSlideMapping.createMany({
          data: mappings.map((m) => ({
            roleDefinitionId: roleId,
            slideTemplateKey: m.slideTemplateKey,
            slideId: m.slideId,
            displayOrder: m.displayOrder,
          })),
        });
      }
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    console.error("Error updating slide mappings:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
```

**Step 2: Commit**

```bash
git add src/app/api/chapters/\[chapterId\]/role-definitions/\[roleId\]/slide-mappings/
git commit -m "feat: add slide mapping CRUD for role definitions"
```

---

## Task 4: API Routes — Update Designations to Use roleDefinitionId

**Files:**
- Modify: `src/app/api/chapters/[chapterId]/designations/route.ts` (full rewrite, 173 lines)

**Step 1: Rewrite the designations route**

Replace the entire content of `src/app/api/chapters/[chapterId]/designations/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const assignSchema = z.object({
  roleDefinitionId: z.string().uuid(),
  memberId: z.string().uuid(),
  isPrimary: z.boolean().default(false),
});

const bulkSchema = z.object({
  assignments: z.array(assignSchema),
});

// GET /api/chapters/:chapterId/designations
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role === "CHAPTER_ADMIN" && session.user.chapterId !== chapterId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const designations = await prisma.chapterDesignation.findMany({
      where: { chapterId },
      include: {
        member: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            company: true,
            category: true,
          },
        },
        roleDefinition: {
          select: {
            id: true,
            name: true,
            slug: true,
            allowMultiple: true,
            frequency: true,
            displayOrder: true,
          },
        },
      },
      orderBy: [
        { roleDefinition: { displayOrder: "asc" } },
        { isPrimary: "desc" },
        { order: "asc" },
      ],
    });

    // Group by role definition for frontend
    const byRole: Record<string, typeof designations> = {};
    for (const d of designations) {
      const key = d.roleDefinitionId;
      if (!byRole[key]) byRole[key] = [];
      byRole[key].push(d);
    }

    return NextResponse.json({ data: designations, byRole });
  } catch (error) {
    console.error("Error fetching designations:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/chapters/:chapterId/designations
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role === "CHAPTER_ADMIN" && session.user.chapterId !== chapterId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();

    // Bulk assignment mode
    if (body.assignments) {
      const parsed = bulkSchema.parse(body);

      await prisma.$transaction(async (tx) => {
        await tx.chapterDesignation.deleteMany({ where: { chapterId } });

        if (parsed.assignments.length > 0) {
          await tx.chapterDesignation.createMany({
            data: parsed.assignments.map((a, i) => ({
              chapterId,
              roleDefinitionId: a.roleDefinitionId,
              memberId: a.memberId,
              isPrimary: a.isPrimary,
              order: i,
            })),
          });
        }
      });

      return NextResponse.json({ success: true, count: parsed.assignments.length });
    }

    // Single assignment
    const parsed = assignSchema.parse(body);

    const designation = await prisma.chapterDesignation.upsert({
      where: {
        chapterId_roleDefinitionId_memberId: {
          chapterId,
          roleDefinitionId: parsed.roleDefinitionId,
          memberId: parsed.memberId,
        },
      },
      create: {
        chapterId,
        roleDefinitionId: parsed.roleDefinitionId,
        memberId: parsed.memberId,
        isPrimary: parsed.isPrimary,
      },
      update: {
        isPrimary: parsed.isPrimary,
      },
      include: {
        member: {
          select: { id: true, firstName: true, lastName: true, company: true },
        },
        roleDefinition: true,
      },
    });

    return NextResponse.json({ data: designation });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    console.error("Error saving designation:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/chapters/:chapterId/designations
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { designationId } = body;

    if (!designationId) {
      return NextResponse.json({ error: "designationId required" }, { status: 400 });
    }

    await prisma.chapterDesignation.delete({
      where: { id: designationId, chapterId },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting designation:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
```

**Step 2: Commit**

```bash
git add src/app/api/chapters/\[chapterId\]/designations/route.ts
git commit -m "feat: update designations API to use roleDefinitionId instead of enum"
```

---

## Task 5: Frontend Hooks — useRoleDefinitions + Update useDesignations

**Files:**
- Create: `src/hooks/useRoleDefinitions.ts`
- Modify: `src/hooks/useDesignations.ts` (full rewrite, 89 lines)

**Step 1: Create useRoleDefinitions hook**

Create `src/hooks/useRoleDefinitions.ts`:

```typescript
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

export interface SlideMapping {
  id: string;
  slideTemplateKey: string;
  slideId: string;
  displayOrder: number;
}

export interface RoleDefinition {
  id: string;
  chapterId: string;
  name: string;
  slug: string;
  allowMultiple: boolean;
  frequency: "WEEKLY" | "MONTHLY" | "TENURE";
  displayOrder: number;
  isActive: boolean;
  assigneeCount: number;
  lastUpdated: string;
  slideMappings: SlideMapping[];
}

export function useRoleDefinitions(chapterId: string | null) {
  return useQuery({
    queryKey: ["role-definitions", chapterId],
    queryFn: async () => {
      const res = await fetch(`/api/chapters/${chapterId}/role-definitions`);
      if (!res.ok) throw new Error("Failed to fetch role definitions");
      return res.json() as Promise<{ data: RoleDefinition[] }>;
    },
    enabled: !!chapterId,
  });
}

export function useCreateRole(chapterId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: { name: string; allowMultiple: boolean; frequency: string }) => {
      const res = await fetch(`/api/chapters/${chapterId}/role-definitions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to create role");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["role-definitions", chapterId] });
    },
  });
}

export function useUpdateRole(chapterId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ roleId, ...data }: { roleId: string; name?: string; allowMultiple?: boolean; frequency?: string; isActive?: boolean }) => {
      const res = await fetch(`/api/chapters/${chapterId}/role-definitions/${roleId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to update role");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["role-definitions", chapterId] });
    },
  });
}

export function useReorderRoles(chapterId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (orderedIds: string[]) => {
      const res = await fetch(`/api/chapters/${chapterId}/role-definitions/reorder`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderedIds }),
      });
      if (!res.ok) throw new Error("Failed to reorder roles");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["role-definitions", chapterId] });
    },
  });
}

export function useUpdateSlideMappings(chapterId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ roleId, mappings }: { roleId: string; mappings: { slideTemplateKey: string; slideId: string; displayOrder: number }[] }) => {
      const res = await fetch(`/api/chapters/${chapterId}/role-definitions/${roleId}/slide-mappings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mappings }),
      });
      if (!res.ok) throw new Error("Failed to update slide mappings");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["role-definitions", chapterId] });
    },
  });
}
```

**Step 2: Rewrite useDesignations hook**

Replace the full content of `src/hooks/useDesignations.ts`:

```typescript
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { RoleDefinition } from "./useRoleDefinitions";

interface MemberInfo {
  id: string;
  firstName: string;
  lastName: string;
  company: string;
  category: string;
}

export interface Designation {
  id: string;
  chapterId: string;
  roleDefinitionId: string;
  memberId: string;
  isPrimary: boolean;
  order: number;
  member: MemberInfo;
  roleDefinition: Pick<RoleDefinition, "id" | "name" | "slug" | "allowMultiple" | "frequency" | "displayOrder">;
}

interface DesignationsResponse {
  data: Designation[];
  byRole: Record<string, Designation[]>;
}

export function useDesignations(chapterId: string | null) {
  return useQuery({
    queryKey: ["designations", chapterId],
    queryFn: async () => {
      const res = await fetch(`/api/chapters/${chapterId}/designations`);
      if (!res.ok) throw new Error("Failed to fetch designations");
      return res.json() as Promise<DesignationsResponse>;
    },
    enabled: !!chapterId,
  });
}

export function useSaveDesignations() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      chapterId,
      assignments,
    }: {
      chapterId: string;
      assignments: { roleDefinitionId: string; memberId: string; isPrimary: boolean }[];
    }) => {
      const res = await fetch(`/api/chapters/${chapterId}/designations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assignments }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to save designations");
      }
      return res.json();
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["designations", variables.chapterId] });
    },
  });
}
```

**Step 3: Commit**

```bash
git add src/hooks/useRoleDefinitions.ts src/hooks/useDesignations.ts
git commit -m "feat: add useRoleDefinitions hook, update useDesignations for roleDefinitionId"
```

---

## Task 6: Designations Page — Full Rewrite with Frequency Groups

**Files:**
- Modify: `src/app/(dashboard)/designations/page.tsx` (full rewrite, currently 401 lines)

**Step 1: Rewrite the designations page**

Replace the full content of `src/app/(dashboard)/designations/page.tsx`. This is the largest single file change. The new page:
- Fetches role definitions + designations
- Groups roles by frequency (weekly/monthly/tenure) with colored headers
- Shows "needs review" badges based on lastUpdated vs frequency
- Reuses `MemberSearchSelect` pattern (inline, not extracted to a separate file)
- Has a "Manage Roles" collapsible section at the bottom
- Keeps the manual "Save Changes" button pattern

Key UI structure:
```
Page header with Save button
Summary badges (X members assigned, Y total, unsaved indicator)
For each frequency group (WEEKLY → MONTHLY → TENURE):
  Group header with colored dot + label + description
  For each role in group:
    Role card with:
      - Role name + last updated time
      - Assigned members list (star for primary, X to remove)
      - "Add member" searchable dropdown
      - "Needs review" badge if stale
Manage Roles collapsible section:
  Table of roles with name, multi toggle, frequency select, edit button
  Add New Role button
  Edit dialog with name, allowMultiple, frequency, slide mappings (advanced)
```

The file is too large to include inline here. When implementing:

1. Import from `useRoleDefinitions` and updated `useDesignations`
2. Remove all `ChapterRole` enum imports — roles come from the DB now
3. Use `roleDefinition.id` as keys everywhere instead of enum strings
4. Group roles by `roleDefinition.frequency` for the 3 sections
5. Compute `needsReview` by comparing `lastUpdated` to threshold:
   - WEEKLY: 7 days
   - MONTHLY: 30 days
   - TENURE: never
6. The `MemberSearchSelect` component can stay inline (same popover pattern)
7. The "Manage Roles" section uses `Collapsible` from shadcn/ui (already available)
8. Role edit uses `Dialog` from shadcn/ui (already available)
9. Slide mapping config is a collapsible "Advanced" section within the edit dialog
10. Use `Select` component for frequency and template type dropdowns

**Step 2: Verify the page renders**

```bash
npm run dev
```

Open `http://localhost:3000/designations` and verify:
- Roles appear grouped by frequency
- Existing assignments are loaded
- Can add/remove members
- Save works
- Manage Roles section opens and shows all roles

**Step 3: Commit**

```bash
git add src/app/\(dashboard\)/designations/page.tsx
git commit -m "feat: rewrite designations page with frequency groups, review badges, manage roles"
```

---

## Task 7: PPT Auto-Generate — Wire to New Tables

**Files:**
- Modify: `src/app/api/ppt/auto-generate/route.ts` (lines 43-80 hardcoded maps, lines 83-238 GET handler, lines 242-275 POST handler role grouping, lines 282-367 role slide builders)

**Step 1: Remove hardcoded maps and add dynamic builder**

In `src/app/api/ppt/auto-generate/route.ts`:

1. Delete `ROLE_ENUM_TO_LABEL` (lines 43-53)
2. Delete `ROLE_SLIDE_MAP` (lines 56-80)
3. Add `buildSlideData` function and update both GET and POST handlers

Add this helper function (replaces the hardcoded maps):

```typescript
type SlideData = Record<string, unknown>;

function buildSlideData(
  templateKey: string,
  members: { firstName: string; lastName: string; company: string; category: string; profile: { memberPhotoUrl: string | null } | null }[],
  roleName: string
): SlideData {
  const fullName = (m: { firstName: string; lastName: string }) => `${m.firstName} ${m.lastName}`;
  const photo = (m: { profile: { memberPhotoUrl: string | null } | null }) =>
    resolvePhotoPath(m.profile?.memberPhotoUrl);

  switch (templateKey) {
    case "single_person": {
      const m = members[0];
      return m ? { name: fullName(m), photo: photo(m) } : {};
    }
    case "side_by_side": {
      const m = members[0];
      return m ? { name: fullName(m), subtitle: roleName, photo: photo(m) } : {};
    }
    case "grid": {
      return {
        people: members.map((m) => ({
          name: fullName(m),
          role: m.company || "",
          photo: photo(m),
        })),
      };
    }
    case "committee": {
      const rows: Record<string, string>[][] = [];
      for (let i = 0; i < members.length; i += 3) {
        rows.push(
          members.slice(i, i + 3).map((m) => ({
            name: fullName(m),
            role: "Committee Member",
            photo: photo(m),
          }))
        );
      }
      return { rows };
    }
    default:
      return {};
  }
}
```

**Step 2: Update GET handler**

Replace the role-grouping logic in the GET handler (lines 108-114) with:

```typescript
// Fetch designations grouped by role
const designations = await prisma.chapterDesignation.findMany({
  where: { chapterId: members[0]?.chapterId },  // Use first member's chapterId
  include: {
    member: { select: { firstName: true, lastName: true, company: true } },
    roleDefinition: {
      select: { name: true, slug: true },
      where: { isActive: true },
    },
  },
  orderBy: [{ roleDefinition: { displayOrder: "asc" } }, { isPrimary: "desc" }, { order: "asc" }],
});

const byRole: Record<string, typeof members> = {};
for (const d of designations) {
  const roleName = d.roleDefinition.name;
  if (!byRole[roleName]) byRole[roleName] = [];
  const member = members.find((m) => m.id === d.member?.firstName); // match by member data
  // ... rebuild grouping from designations
}
```

Note: The GET handler needs a `chapterId`. Currently it doesn't filter by chapter. You may need to add `chapterId` as a query parameter or derive it from the session.

**Step 3: Update POST handler**

Replace the role-grouping in POST (lines 270-275) and the hardcoded slide builders (lines 282-367) with:

```typescript
// Fetch designations with role definitions and slide mappings
const chapterId = /* get from session or query param */;
const roleDesignations = await prisma.chapterDesignation.findMany({
  where: { chapterId },
  include: {
    member: {
      select: {
        firstName: true,
        lastName: true,
        company: true,
        category: true,
        profile: { select: { memberPhotoUrl: true } },
      },
    },
    roleDefinition: {
      include: { slideMappings: { orderBy: { displayOrder: "asc" } } },
    },
  },
  orderBy: [{ roleDefinition: { displayOrder: "asc" } }, { isPrimary: "desc" }, { order: "asc" }],
});

// Group by role definition
const byRoleDef = new Map<string, { role: typeof roleDesignations[0]["roleDefinition"]; members: typeof roleDesignations[0]["member"][] }>();
for (const d of roleDesignations) {
  const key = d.roleDefinitionId;
  if (!byRoleDef.has(key)) {
    byRoleDef.set(key, { role: d.roleDefinition, members: [] });
  }
  byRoleDef.get(key)!.members.push(d.member);
}

// Build slides dynamically from mappings
for (const [, { role, members: roleMembers }] of byRoleDef) {
  for (const mapping of role.slideMappings) {
    slides[mapping.slideId] = buildSlideData(mapping.slideTemplateKey, roleMembers, role.name);
  }
}
```

**Important:** The rest of the POST handler (champions, green smiley, weekly presentations, VP report, stats slides) stays exactly as-is. Only the role-based slide section changes.

**Step 4: Verify PPT generation still works**

```bash
npm run dev
```

Go to the PPT builder page and generate a test PPT. Verify:
- Role-based slides have correct names and photos
- Non-role slides (welcome, champions, weekly presentations) are unchanged
- No errors in the console

**Step 5: Commit**

```bash
git add src/app/api/ppt/auto-generate/route.ts
git commit -m "feat: wire PPT auto-generate to DB-driven role definitions and slide mappings"
```

---

## Task 8: Update PPT Members Endpoint

**Files:**
- Modify: `src/app/api/ppt/members/route.ts` (line 20 reads `chapterRole`)

**Step 1: Remove chapterRole from the members query**

In `src/app/api/ppt/members/route.ts`, remove `chapterRole: true` from the select clause. This endpoint is used for the member list in the PPT builder — it doesn't need the legacy single-role field.

**Step 2: Commit**

```bash
git add src/app/api/ppt/members/route.ts
git commit -m "fix: remove chapterRole from PPT members endpoint"
```

---

## Task 9: Default Template Seeding on Chapter Creation

**Files:**
- Search for where chapters are created (likely `src/app/api/chapters/route.ts` or similar admin route)
- Create: `src/lib/seedRoleDefaults.ts`

**Step 1: Create the seeding utility**

Create `src/lib/seedRoleDefaults.ts`:

```typescript
import { PrismaClient, RoleFrequency } from "@prisma/client";

interface DefaultRole {
  name: string;
  slug: string;
  allowMultiple: boolean;
  frequency: RoleFrequency;
  slideMappings: { slideTemplateKey: string; slideId: string; displayOrder: number }[];
}

const DEFAULT_ROLES: DefaultRole[] = [
  {
    name: "President",
    slug: "president",
    allowMultiple: false,
    frequency: "TENURE",
    slideMappings: [
      { slideTemplateKey: "single_person", slideId: "slide_04_president_announcement_1", displayOrder: 1 },
      { slideTemplateKey: "single_person", slideId: "slide_10_president_announcement_2", displayOrder: 2 },
      { slideTemplateKey: "single_person", slideId: "slide_16_president_announcement_3", displayOrder: 3 },
      { slideTemplateKey: "single_person", slideId: "slide_24_president_announcement_4", displayOrder: 4 },
      { slideTemplateKey: "single_person", slideId: "slide_27_president_announcement_5", displayOrder: 5 },
      { slideTemplateKey: "single_person", slideId: "slide_36_president_announcement_6", displayOrder: 6 },
      { slideTemplateKey: "single_person", slideId: "slide_38_president_announcement_7", displayOrder: 7 },
      { slideTemplateKey: "single_person", slideId: "slide_41_president_announcement_8", displayOrder: 8 },
      { slideTemplateKey: "single_person", slideId: "slide_48_president_announcement_9", displayOrder: 9 },
      { slideTemplateKey: "single_person", slideId: "slide_64_president_announcement_10", displayOrder: 10 },
      { slideTemplateKey: "single_person", slideId: "slide_68_president_announcement_11", displayOrder: 11 },
      { slideTemplateKey: "single_person", slideId: "slide_75_president_announcement_12", displayOrder: 12 },
      { slideTemplateKey: "single_person", slideId: "slide_91_president_announcement_13", displayOrder: 13 },
    ],
  },
  {
    name: "Vice President",
    slug: "vice-president",
    allowMultiple: false,
    frequency: "TENURE",
    slideMappings: [
      { slideTemplateKey: "side_by_side", slideId: "slide_11_leadership_team", displayOrder: 1 },
    ],
  },
  {
    name: "Secretary / Treasurer",
    slug: "secretary-treasurer",
    allowMultiple: false,
    frequency: "TENURE",
    slideMappings: [
      { slideTemplateKey: "side_by_side", slideId: "slide_13_leadership_team_2", displayOrder: 1 },
      { slideTemplateKey: "single_person", slideId: "slide_81_st_announcement", displayOrder: 2 },
    ],
  },
  {
    name: "LVH",
    slug: "lvh",
    allowMultiple: true,
    frequency: "WEEKLY",
    slideMappings: [
      { slideTemplateKey: "single_person", slideId: "slide_14_visitor_host_lead", displayOrder: 1 },
    ],
  },
  {
    name: "Visitor Host",
    slug: "visitor-host",
    allowMultiple: true,
    frequency: "WEEKLY",
    slideMappings: [
      { slideTemplateKey: "grid", slideId: "slide_15_visitor_host_members", displayOrder: 1 },
    ],
  },
  {
    name: "Membership Committee",
    slug: "membership-committee",
    allowMultiple: true,
    frequency: "MONTHLY",
    slideMappings: [
      { slideTemplateKey: "committee", slideId: "slide_12_membership_committee", displayOrder: 1 },
    ],
  },
  {
    name: "Extended LT",
    slug: "extended-lt",
    allowMultiple: true,
    frequency: "TENURE",
    slideMappings: [
      { slideTemplateKey: "grid", slideId: "slide_17_extended_lt", displayOrder: 1 },
    ],
  },
  {
    name: "Mentor Coordinator",
    slug: "mentor-coordinator",
    allowMultiple: false,
    frequency: "TENURE",
    slideMappings: [
      { slideTemplateKey: "single_person", slideId: "slide_22_mentor_coordinator", displayOrder: 1 },
    ],
  },
  {
    name: "Mentor",
    slug: "mentor",
    allowMultiple: true,
    frequency: "TENURE",
    slideMappings: [
      { slideTemplateKey: "grid", slideId: "slide_23_mentors", displayOrder: 1 },
    ],
  },
];

export async function seedDefaultRoles(prisma: PrismaClient, chapterId: string) {
  for (let i = 0; i < DEFAULT_ROLES.length; i++) {
    const role = DEFAULT_ROLES[i];
    const created = await prisma.roleDefinition.create({
      data: {
        chapterId,
        name: role.name,
        slug: role.slug,
        allowMultiple: role.allowMultiple,
        frequency: role.frequency,
        displayOrder: i + 1,
      },
    });

    if (role.slideMappings.length > 0) {
      await prisma.roleSlideMapping.createMany({
        data: role.slideMappings.map((m) => ({
          roleDefinitionId: created.id,
          ...m,
        })),
      });
    }
  }
}
```

**Step 2: Wire into chapter creation**

Find the chapter creation endpoint and call `seedDefaultRoles(prisma, newChapter.id)` after the chapter is created.

**Step 3: Commit**

```bash
git add src/lib/seedRoleDefaults.ts
git commit -m "feat: add default role template seeding for new chapters"
```

---

## Task 10: End-to-End Verification

**Step 1: Run the dev server**

```bash
npm run dev
```

**Step 2: Test the full flow**

1. Open `/designations`
2. Verify roles are grouped by frequency (Weekly, Monthly, Tenure)
3. Assign members to roles using the search dropdown
4. Save changes
5. Open the PPT builder and generate a PPT
6. Verify role-based slides have the correct member names
7. Open "Manage Roles" and add a new custom role
8. Assign a member to the new role
9. Verify the new role appears in the correct frequency group

**Step 3: Test edge cases**

- Chapter with no designations at all
- Role with `allowMultiple: false` — can only assign one member
- Primary toggle for multi-member roles
- Deactivating a role (should hide from main view but keep data)
- "Needs review" badge appears after 7+ days for weekly roles

**Step 4: Build check**

```bash
npm run build
```

Verify no TypeScript errors.

**Step 5: Final commit**

```bash
git add -A
git commit -m "feat: complete DB-driven designations system with PPT wiring"
```

---

## File Summary

### New Files
| File | Purpose |
|------|---------|
| `src/app/api/chapters/[chapterId]/role-definitions/route.ts` | Role definitions list + create |
| `src/app/api/chapters/[chapterId]/role-definitions/[roleId]/route.ts` | Single role GET + update |
| `src/app/api/chapters/[chapterId]/role-definitions/reorder/route.ts` | Bulk reorder |
| `src/app/api/chapters/[chapterId]/role-definitions/[roleId]/slide-mappings/route.ts` | Slide mapping CRUD |
| `src/hooks/useRoleDefinitions.ts` | Role definitions + slide mapping hooks |
| `src/lib/seedRoleDefaults.ts` | Default role template for new chapters |

### Modified Files
| File | Change |
|------|--------|
| `prisma/schema.prisma` | Add RoleDefinition, RoleSlideMapping, RoleFrequency; update ChapterDesignation |
| `src/app/api/chapters/[chapterId]/designations/route.ts` | Use roleDefinitionId instead of enum |
| `src/hooks/useDesignations.ts` | Updated types + remove enum dependency |
| `src/app/(dashboard)/designations/page.tsx` | Full rewrite — frequency groups, manage roles |
| `src/app/api/ppt/auto-generate/route.ts` | Dynamic slide building from DB |
| `src/app/api/ppt/members/route.ts` | Remove chapterRole select |
