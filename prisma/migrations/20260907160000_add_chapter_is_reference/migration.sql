-- AlterTable
ALTER TABLE "Chapter" ADD COLUMN IF NOT EXISTS "isReferenceChapter" BOOLEAN NOT NULL DEFAULT false;

-- Backfill historical Kronos reference chapter by slug (idempotent).
UPDATE "Chapter" SET "isReferenceChapter" = true WHERE slug = 'kronos';
