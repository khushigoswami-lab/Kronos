-- AlterTable: Add central stats fields to PlatformSettings
ALTER TABLE "PlatformSettings" ADD COLUMN IF NOT EXISTS "centralGlobalStats" JSONB,
ADD COLUMN IF NOT EXISTS "centralIndiaStats" JSONB;

-- DOWN SQL (for emergency rollback):
-- ALTER TABLE "PlatformSettings" DROP COLUMN IF EXISTS "centralGlobalStats",
-- DROP COLUMN IF EXISTS "centralIndiaStats";
