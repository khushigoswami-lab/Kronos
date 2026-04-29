-- ============================================
-- MIGRATION: Add MasterLayout + LayoutAsset tables, SlideDefinition.masterLayoutId
-- Phase A1 of master-slide-editor feature
-- (docs/plans/2026-04-29-ppt-master-slide-editor.md)
-- ============================================
--
-- This migration is purely additive. SlideDefinition.config stays in place
-- and remains the source of truth for slide visual styling until Phase B
-- (cutover), which drops `config` and tightens masterLayoutId to NOT NULL.
-- Until then, masterLayoutId is nullable and unused at render time.

-- Step 1: Create MasterLayout table
CREATE TABLE IF NOT EXISTS "MasterLayout" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "document" JSONB NOT NULL,
    "thumbnailUrl" TEXT,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdBy" TEXT,
    "updatedBy" TEXT,

    CONSTRAINT "MasterLayout_pkey" PRIMARY KEY ("id")
);

-- Step 2: Indexes on MasterLayout
CREATE UNIQUE INDEX IF NOT EXISTS "MasterLayout_chapterId_name_key"
    ON "MasterLayout"("chapterId", "name");
CREATE INDEX IF NOT EXISTS "MasterLayout_chapterId_idx"
    ON "MasterLayout"("chapterId");
CREATE INDEX IF NOT EXISTS "MasterLayout_chapterId_isArchived_idx"
    ON "MasterLayout"("chapterId", "isArchived");

-- Step 3: FK MasterLayout -> Chapter
DO $$ BEGIN
  ALTER TABLE "MasterLayout" ADD CONSTRAINT "MasterLayout_chapterId_fkey"
    FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Step 4: Create LayoutAsset table
CREATE TABLE IF NOT EXISTS "LayoutAsset" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT,

    CONSTRAINT "LayoutAsset_pkey" PRIMARY KEY ("id")
);

-- Step 5: Indexes on LayoutAsset
CREATE UNIQUE INDEX IF NOT EXISTS "LayoutAsset_chapterId_sha256_key"
    ON "LayoutAsset"("chapterId", "sha256");
CREATE INDEX IF NOT EXISTS "LayoutAsset_chapterId_idx"
    ON "LayoutAsset"("chapterId");

-- Step 6: FK LayoutAsset -> Chapter
DO $$ BEGIN
  ALTER TABLE "LayoutAsset" ADD CONSTRAINT "LayoutAsset_chapterId_fkey"
    FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Step 7: Add masterLayoutId column to SlideDefinition (nullable in Phase A)
DO $$ BEGIN
  ALTER TABLE "SlideDefinition" ADD COLUMN "masterLayoutId" TEXT;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

-- Step 8: Index on SlideDefinition.masterLayoutId
CREATE INDEX IF NOT EXISTS "SlideDefinition_masterLayoutId_idx"
    ON "SlideDefinition"("masterLayoutId");

-- Step 9: FK SlideDefinition.masterLayoutId -> MasterLayout (SET NULL on delete in Phase A;
-- Phase B tightens to RESTRICT once all slides have a layout assigned)
DO $$ BEGIN
  ALTER TABLE "SlideDefinition" ADD CONSTRAINT "SlideDefinition_masterLayoutId_fkey"
    FOREIGN KEY ("masterLayoutId") REFERENCES "MasterLayout"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
