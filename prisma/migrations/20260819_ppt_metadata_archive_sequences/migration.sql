-- Additive PPT metadata, slide archive, and named sequences.

ALTER TABLE "Chapter" ADD COLUMN IF NOT EXISTS "tagline" TEXT;

ALTER TABLE "SlideDefinition" ADD COLUMN IF NOT EXISTS "isArchived" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "SlideDefinition_chapterId_isArchived_idx"
  ON "SlideDefinition"("chapterId", "isArchived");

CREATE TABLE IF NOT EXISTS "PptSequence" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "deckType" TEXT NOT NULL DEFAULT 'DEFAULT_MEETING_SEQUENCE',
    "orderedSlideDefinitionIds" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT,
    "updatedBy" TEXT,
    CONSTRAINT "PptSequence_pkey" PRIMARY KEY ("id")
);

DO $$ BEGIN
  ALTER TABLE "PptSequence" ADD CONSTRAINT "PptSequence_chapterId_fkey"
    FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "PptSequence_chapterId_name_key"
  ON "PptSequence"("chapterId", "name");
CREATE INDEX IF NOT EXISTS "PptSequence_chapterId_idx"
  ON "PptSequence"("chapterId");

-- DOWN (manual rollback, not run by Prisma):
-- DROP TABLE IF EXISTS "PptSequence";
-- DROP INDEX IF EXISTS "SlideDefinition_chapterId_isArchived_idx";
-- ALTER TABLE "SlideDefinition" DROP COLUMN IF EXISTS "isArchived";
-- ALTER TABLE "Chapter" DROP COLUMN IF EXISTS "tagline";
