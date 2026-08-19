-- AlterTable
ALTER TABLE "Chapter" ADD COLUMN "ltSetupSkippedAt" TIMESTAMP(3),
ADD COLUMN "ltRoleCount" INTEGER;

-- DOWN (manual rollback)
-- ALTER TABLE "Chapter" DROP COLUMN "ltSetupSkippedAt", DROP COLUMN "ltRoleCount";
