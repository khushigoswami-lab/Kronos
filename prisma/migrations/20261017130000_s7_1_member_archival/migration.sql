-- AlterTable: Add member archival columns
ALTER TABLE "Member" ADD COLUMN IF NOT EXISTS "archivedAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "isArchived" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Member_isArchived_idx" ON "Member"("isArchived");

-- DOWN SQL:
-- DROP INDEX IF EXISTS "Member_isArchived_idx";
-- ALTER TABLE "Member" DROP COLUMN IF EXISTS "archivedAt", DROP COLUMN IF EXISTS "isArchived";
