-- ============================================
-- PROD-SAFE MIGRATION: Add DB-driven designations
--
-- Prod state: ChapterRole enum exists, ChapterDesignation exists (old schema, 0 rows),
-- Member.chapterRole exists, SeatingArrangement exists.
-- New: RoleFrequency enum, RoleDefinition table, RoleSlideMapping table,
-- ChapterDesignation gets roleDefinitionId FK replacing role enum.
-- ============================================

-- Step 1: Create RoleFrequency enum (new)
DO $$ BEGIN
  CREATE TYPE "RoleFrequency" AS ENUM ('WEEKLY', 'MONTHLY', 'TENURE');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Step 2: Create ChapterRole enum if not exists (for fresh DBs)
DO $$ BEGIN
  CREATE TYPE "ChapterRole" AS ENUM ('PRESIDENT', 'VICE_PRESIDENT', 'SECRETARY_TREASURER', 'LVH', 'VISITOR_HOST', 'MEMBERSHIP_COMMITTEE', 'EXTENDED_LT', 'MENTOR_COORDINATOR', 'MENTOR');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Step 3: Add Member.chapterRole if not exists (for fresh DBs)
DO $$ BEGIN
  ALTER TABLE "Member" ADD COLUMN "chapterRole" "ChapterRole";
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

-- Step 4: Create RoleDefinition table (new)
CREATE TABLE IF NOT EXISTS "RoleDefinition" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "allowMultiple" BOOLEAN NOT NULL DEFAULT false,
    "frequency" "RoleFrequency" NOT NULL DEFAULT 'TENURE',
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RoleDefinition_pkey" PRIMARY KEY ("id")
);

-- Step 5: Create RoleSlideMapping table (new)
CREATE TABLE IF NOT EXISTS "RoleSlideMapping" (
    "id" TEXT NOT NULL,
    "roleDefinitionId" TEXT NOT NULL,
    "slideTemplateKey" TEXT NOT NULL,
    "slideId" TEXT NOT NULL,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RoleSlideMapping_pkey" PRIMARY KEY ("id")
);

-- Step 6: Create SeatingArrangement if not exists (for fresh DBs)
CREATE TABLE IF NOT EXISTS "SeatingArrangement" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "seat" INTEGER NOT NULL,
    "memberName" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SeatingArrangement_pkey" PRIMARY KEY ("id")
);

-- Step 7: ALTER ChapterDesignation — add roleDefinitionId column (nullable first)
DO $$ BEGIN
  ALTER TABLE "ChapterDesignation" ADD COLUMN "roleDefinitionId" TEXT;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

-- Step 8: Drop old constraints and indexes on ChapterDesignation
DROP INDEX IF EXISTS "ChapterDesignation_chapterId_memberId_role_key";
DROP INDEX IF EXISTS "idx_chapter_designation_chapter_role";
DROP INDEX IF EXISTS "idx_chapter_designation_member";

-- Step 9: Drop old 'role' column from ChapterDesignation (0 rows, safe)
ALTER TABLE "ChapterDesignation" DROP COLUMN IF EXISTS "role";

-- Step 10: Make roleDefinitionId NOT NULL (safe — 0 existing rows)
DO $$ BEGIN
  ALTER TABLE "ChapterDesignation" ALTER COLUMN "roleDefinitionId" SET NOT NULL;
EXCEPTION WHEN others THEN NULL;
END $$;

-- Step 11: Create indexes on RoleDefinition
CREATE UNIQUE INDEX IF NOT EXISTS "RoleDefinition_chapterId_slug_key" ON "RoleDefinition"("chapterId", "slug");
CREATE INDEX IF NOT EXISTS "RoleDefinition_chapterId_isActive_idx" ON "RoleDefinition"("chapterId", "isActive");

-- Step 12: Create indexes on RoleSlideMapping
CREATE UNIQUE INDEX IF NOT EXISTS "RoleSlideMapping_roleDefinitionId_slideId_key" ON "RoleSlideMapping"("roleDefinitionId", "slideId");
CREATE INDEX IF NOT EXISTS "RoleSlideMapping_roleDefinitionId_idx" ON "RoleSlideMapping"("roleDefinitionId");

-- Step 13: Create indexes on ChapterDesignation (new schema)
CREATE UNIQUE INDEX IF NOT EXISTS "ChapterDesignation_chapterId_roleDefinitionId_memberId_key" ON "ChapterDesignation"("chapterId", "roleDefinitionId", "memberId");
CREATE INDEX IF NOT EXISTS "ChapterDesignation_chapterId_roleDefinitionId_idx" ON "ChapterDesignation"("chapterId", "roleDefinitionId");
CREATE INDEX IF NOT EXISTS "ChapterDesignation_memberId_idx" ON "ChapterDesignation"("memberId");

-- Step 14: Create indexes on SeatingArrangement
CREATE UNIQUE INDEX IF NOT EXISTS "SeatingArrangement_chapterId_seat_key" ON "SeatingArrangement"("chapterId", "seat");
CREATE INDEX IF NOT EXISTS "SeatingArrangement_chapterId_seat_idx" ON "SeatingArrangement"("chapterId", "seat");

-- Step 15: Add foreign keys (idempotent via DO blocks)
DO $$ BEGIN
  ALTER TABLE "RoleDefinition" ADD CONSTRAINT "RoleDefinition_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "RoleSlideMapping" ADD CONSTRAINT "RoleSlideMapping_roleDefinitionId_fkey" FOREIGN KEY ("roleDefinitionId") REFERENCES "RoleDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Drop old ChapterDesignation FKs first (they may reference old column set)
ALTER TABLE "ChapterDesignation" DROP CONSTRAINT IF EXISTS "ChapterDesignation_chapterId_fkey";
ALTER TABLE "ChapterDesignation" DROP CONSTRAINT IF EXISTS "ChapterDesignation_memberId_fkey";

DO $$ BEGIN
  ALTER TABLE "ChapterDesignation" ADD CONSTRAINT "ChapterDesignation_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ChapterDesignation" ADD CONSTRAINT "ChapterDesignation_roleDefinitionId_fkey" FOREIGN KEY ("roleDefinitionId") REFERENCES "RoleDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ChapterDesignation" ADD CONSTRAINT "ChapterDesignation_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "SeatingArrangement" ADD CONSTRAINT "SeatingArrangement_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ============================================
-- DATA SEED: RoleDefinition rows for each chapter
-- ============================================
INSERT INTO "RoleDefinition" ("id", "chapterId", "name", "slug", "allowMultiple", "frequency", "displayOrder", "isActive", "createdAt", "updatedAt")
SELECT
  gen_random_uuid(), c.id, role_data.name, role_data.slug, role_data.allow_multiple,
  role_data.frequency::"RoleFrequency", role_data.display_order, true, NOW(), NOW()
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
) AS role_data(name, slug, allow_multiple, frequency, display_order)
WHERE NOT EXISTS (SELECT 1 FROM "RoleDefinition" WHERE "RoleDefinition"."chapterId" = c.id);

-- ============================================
-- DATA SEED: RoleSlideMapping rows
-- ============================================

-- President: 13 slides (single_person)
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
WHERE rd."slug" = 'president'
AND NOT EXISTS (SELECT 1 FROM "RoleSlideMapping" WHERE "roleDefinitionId" = rd.id);

-- Vice President: 1 slide (side_by_side)
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, 'side_by_side', 'slide_11_leadership_team', 1, NOW()
FROM "RoleDefinition" rd
WHERE rd."slug" = 'vice-president'
AND NOT EXISTS (SELECT 1 FROM "RoleSlideMapping" WHERE "roleDefinitionId" = rd.id);

-- Secretary/Treasurer: 1 side_by_side + 1 single_person
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, slide_data.template_key, slide_data.slide_id, slide_data.display_order, NOW()
FROM "RoleDefinition" rd
CROSS JOIN (VALUES
  ('side_by_side',   'slide_13_leadership_team_2', 1),
  ('single_person',  'slide_81_st_announcement',   2)
) AS slide_data(template_key, slide_id, display_order)
WHERE rd."slug" = 'secretary-treasurer'
AND NOT EXISTS (SELECT 1 FROM "RoleSlideMapping" WHERE "roleDefinitionId" = rd.id);

-- LVH: 1 slide (single_person)
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, 'single_person', 'slide_14_visitor_host_lead', 1, NOW()
FROM "RoleDefinition" rd
WHERE rd."slug" = 'lvh'
AND NOT EXISTS (SELECT 1 FROM "RoleSlideMapping" WHERE "roleDefinitionId" = rd.id);

-- Visitor Host: 1 slide (grid)
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, 'grid', 'slide_15_visitor_host_members', 1, NOW()
FROM "RoleDefinition" rd
WHERE rd."slug" = 'visitor-host'
AND NOT EXISTS (SELECT 1 FROM "RoleSlideMapping" WHERE "roleDefinitionId" = rd.id);

-- Membership Committee: 1 slide (committee)
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, 'committee', 'slide_12_membership_committee', 1, NOW()
FROM "RoleDefinition" rd
WHERE rd."slug" = 'membership-committee'
AND NOT EXISTS (SELECT 1 FROM "RoleSlideMapping" WHERE "roleDefinitionId" = rd.id);

-- Extended LT: 1 slide (grid)
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, 'grid', 'slide_17_extended_lt', 1, NOW()
FROM "RoleDefinition" rd
WHERE rd."slug" = 'extended-lt'
AND NOT EXISTS (SELECT 1 FROM "RoleSlideMapping" WHERE "roleDefinitionId" = rd.id);

-- Mentor Coordinator: 1 slide (single_person)
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, 'single_person', 'slide_22_mentor_coordinator', 1, NOW()
FROM "RoleDefinition" rd
WHERE rd."slug" = 'mentor-coordinator'
AND NOT EXISTS (SELECT 1 FROM "RoleSlideMapping" WHERE "roleDefinitionId" = rd.id);

-- Mentor: 1 slide (grid)
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, 'grid', 'slide_23_mentors', 1, NOW()
FROM "RoleDefinition" rd
WHERE rd."slug" = 'mentor'
AND NOT EXISTS (SELECT 1 FROM "RoleSlideMapping" WHERE "roleDefinitionId" = rd.id);
