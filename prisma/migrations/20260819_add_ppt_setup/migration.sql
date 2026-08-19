-- Add Chapter preferred PPT type and first-run setup completion.

DO $$ BEGIN
  CREATE TYPE "PptDeckType" AS ENUM ('WELCOME', 'INTRO', 'DEFAULT_MEETING_SEQUENCE');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "Chapter" ADD COLUMN IF NOT EXISTS "preferredDeckType" "PptDeckType" NOT NULL DEFAULT 'DEFAULT_MEETING_SEQUENCE';
ALTER TABLE "Chapter" ADD COLUMN IF NOT EXISTS "pptSetupCompletedAt" TIMESTAMP(3);

-- Existing chapters skip the first-run wizard; new rows keep NULL until complete.
UPDATE "Chapter" SET "pptSetupCompletedAt" = CURRENT_TIMESTAMP WHERE "pptSetupCompletedAt" IS NULL;

-- DOWN (manual rollback, not run by Prisma):
-- ALTER TABLE "Chapter" DROP COLUMN "pptSetupCompletedAt";
-- ALTER TABLE "Chapter" DROP COLUMN "preferredDeckType";
-- DROP TYPE "PptDeckType";
