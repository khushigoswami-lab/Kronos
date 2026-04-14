-- CreateEnum: ChapterRole (used by Member.chapterRole)
CREATE TYPE "ChapterRole" AS ENUM ('PRESIDENT', 'VICE_PRESIDENT', 'SECRETARY_TREASURER', 'LVH', 'VISITOR_HOST', 'MEMBERSHIP_COMMITTEE', 'EXTENDED_LT', 'MENTOR_COORDINATOR', 'MENTOR');

-- CreateEnum: RoleFrequency
CREATE TYPE "RoleFrequency" AS ENUM ('WEEKLY', 'MONTHLY', 'TENURE');

-- AlterTable: Add chapterRole to Member
ALTER TABLE "Member" ADD COLUMN "chapterRole" "ChapterRole";

-- CreateTable: RoleDefinition
CREATE TABLE "RoleDefinition" (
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

-- CreateTable: RoleSlideMapping
CREATE TABLE "RoleSlideMapping" (
    "id" TEXT NOT NULL,
    "roleDefinitionId" TEXT NOT NULL,
    "slideTemplateKey" TEXT NOT NULL,
    "slideId" TEXT NOT NULL,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RoleSlideMapping_pkey" PRIMARY KEY ("id")
);

-- CreateTable: ChapterDesignation (new schema with roleDefinitionId FK)
CREATE TABLE "ChapterDesignation" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "roleDefinitionId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChapterDesignation_pkey" PRIMARY KEY ("id")
);

-- CreateTable: SeatingArrangement (also missing from DB)
CREATE TABLE "SeatingArrangement" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "seat" INTEGER NOT NULL,
    "memberName" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SeatingArrangement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex: RoleDefinition
CREATE UNIQUE INDEX "RoleDefinition_chapterId_slug_key" ON "RoleDefinition"("chapterId", "slug");
CREATE INDEX "RoleDefinition_chapterId_isActive_idx" ON "RoleDefinition"("chapterId", "isActive");

-- CreateIndex: RoleSlideMapping
CREATE UNIQUE INDEX "RoleSlideMapping_roleDefinitionId_slideId_key" ON "RoleSlideMapping"("roleDefinitionId", "slideId");
CREATE INDEX "RoleSlideMapping_roleDefinitionId_idx" ON "RoleSlideMapping"("roleDefinitionId");

-- CreateIndex: ChapterDesignation
CREATE UNIQUE INDEX "ChapterDesignation_chapterId_roleDefinitionId_memberId_key" ON "ChapterDesignation"("chapterId", "roleDefinitionId", "memberId");
CREATE INDEX "ChapterDesignation_chapterId_roleDefinitionId_idx" ON "ChapterDesignation"("chapterId", "roleDefinitionId");
CREATE INDEX "ChapterDesignation_memberId_idx" ON "ChapterDesignation"("memberId");

-- CreateIndex: SeatingArrangement
CREATE UNIQUE INDEX "SeatingArrangement_chapterId_seat_key" ON "SeatingArrangement"("chapterId", "seat");
CREATE INDEX "SeatingArrangement_chapterId_seat_idx" ON "SeatingArrangement"("chapterId", "seat");

-- AddForeignKey: RoleDefinition -> Chapter
ALTER TABLE "RoleDefinition" ADD CONSTRAINT "RoleDefinition_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey: RoleSlideMapping -> RoleDefinition
ALTER TABLE "RoleSlideMapping" ADD CONSTRAINT "RoleSlideMapping_roleDefinitionId_fkey" FOREIGN KEY ("roleDefinitionId") REFERENCES "RoleDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey: ChapterDesignation -> Chapter
ALTER TABLE "ChapterDesignation" ADD CONSTRAINT "ChapterDesignation_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey: ChapterDesignation -> RoleDefinition
ALTER TABLE "ChapterDesignation" ADD CONSTRAINT "ChapterDesignation_roleDefinitionId_fkey" FOREIGN KEY ("roleDefinitionId") REFERENCES "RoleDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey: ChapterDesignation -> Member
ALTER TABLE "ChapterDesignation" ADD CONSTRAINT "ChapterDesignation_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey: SeatingArrangement -> Chapter
ALTER TABLE "SeatingArrangement" ADD CONSTRAINT "SeatingArrangement_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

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
) AS role_data(name, slug, allow_multiple, frequency, display_order);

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
WHERE rd."slug" = 'president';

-- Vice President: 1 slide (side_by_side)
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, 'side_by_side', 'slide_11_leadership_team', 1, NOW()
FROM "RoleDefinition" rd
WHERE rd."slug" = 'vice-president';

-- Secretary/Treasurer: 1 side_by_side + 1 single_person
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, slide_data.template_key, slide_data.slide_id, slide_data.display_order, NOW()
FROM "RoleDefinition" rd
CROSS JOIN (VALUES
  ('side_by_side',   'slide_13_leadership_team_2', 1),
  ('single_person',  'slide_81_st_announcement',   2)
) AS slide_data(template_key, slide_id, display_order)
WHERE rd."slug" = 'secretary-treasurer';

-- LVH: 1 slide (single_person)
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, 'single_person', 'slide_14_visitor_host_lead', 1, NOW()
FROM "RoleDefinition" rd
WHERE rd."slug" = 'lvh';

-- Visitor Host: 1 slide (grid)
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, 'grid', 'slide_15_visitor_host_members', 1, NOW()
FROM "RoleDefinition" rd
WHERE rd."slug" = 'visitor-host';

-- Membership Committee: 1 slide (committee)
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, 'committee', 'slide_12_membership_committee', 1, NOW()
FROM "RoleDefinition" rd
WHERE rd."slug" = 'membership-committee';

-- Extended LT: 1 slide (grid)
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, 'grid', 'slide_17_extended_lt', 1, NOW()
FROM "RoleDefinition" rd
WHERE rd."slug" = 'extended-lt';

-- Mentor Coordinator: 1 slide (single_person)
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, 'single_person', 'slide_22_mentor_coordinator', 1, NOW()
FROM "RoleDefinition" rd
WHERE rd."slug" = 'mentor-coordinator';

-- Mentor: 1 slide (grid)
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideTemplateKey", "slideId", "displayOrder", "createdAt")
SELECT gen_random_uuid(), rd.id, 'grid', 'slide_23_mentors', 1, NOW()
FROM "RoleDefinition" rd
WHERE rd."slug" = 'mentor';
