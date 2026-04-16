-- ============================================
-- MIGRATION: Add SlideDefinition table, SlideType/SlideDisplayMode enums,
-- and displayMode field on RoleSlideMapping
-- ============================================

-- Step 1: Create SlideType enum
DO $$ BEGIN
  CREATE TYPE "SlideType" AS ENUM ('STATIC', 'DATA_DRIVEN', 'DESIGNATION', 'RULES_BASED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Step 2: Create SlideDisplayMode enum
DO $$ BEGIN
  CREATE TYPE "SlideDisplayMode" AS ENUM ('ROLE_TITLE', 'COMPANY_INFO', 'MEMBER_NAME');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Step 3: Create SlideDefinition table
CREATE TABLE IF NOT EXISTS "SlideDefinition" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "slideKey" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "slideType" "SlideType" NOT NULL,
    "section" TEXT NOT NULL,
    "templateKey" TEXT NOT NULL,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "isCustom" BOOLEAN NOT NULL DEFAULT false,
    "config" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SlideDefinition_pkey" PRIMARY KEY ("id")
);

-- Step 4: Create indexes on SlideDefinition
CREATE UNIQUE INDEX IF NOT EXISTS "SlideDefinition_chapterId_slideKey_key" ON "SlideDefinition"("chapterId", "slideKey");
CREATE INDEX IF NOT EXISTS "SlideDefinition_chapterId_slideType_idx" ON "SlideDefinition"("chapterId", "slideType");
CREATE INDEX IF NOT EXISTS "SlideDefinition_chapterId_displayOrder_idx" ON "SlideDefinition"("chapterId", "displayOrder");

-- Step 5: Add foreign key for SlideDefinition -> Chapter
DO $$ BEGIN
  ALTER TABLE "SlideDefinition" ADD CONSTRAINT "SlideDefinition_chapterId_fkey"
    FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Step 6: Add displayMode column to RoleSlideMapping (default ROLE_TITLE)
DO $$ BEGIN
  ALTER TABLE "RoleSlideMapping" ADD COLUMN "displayMode" "SlideDisplayMode" NOT NULL DEFAULT 'ROLE_TITLE';
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
