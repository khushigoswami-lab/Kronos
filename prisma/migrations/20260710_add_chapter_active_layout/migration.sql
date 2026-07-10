-- DOWN (manual rollback):
-- ALTER TABLE "Chapter" DROP COLUMN "activeMasterLayoutId";
-- ALTER TABLE "Chapter" DROP COLUMN "activeLayoutSnapshot";
-- ALTER TABLE "Chapter" DROP COLUMN "activeLayoutAppliedAt";

-- AlterTable
ALTER TABLE "Chapter" ADD COLUMN     "activeLayoutAppliedAt" TIMESTAMP(3),
ADD COLUMN     "activeLayoutSnapshot" JSONB,
ADD COLUMN     "activeMasterLayoutId" TEXT;

-- AddForeignKey
ALTER TABLE "Chapter" ADD CONSTRAINT "Chapter_activeMasterLayoutId_fkey" FOREIGN KEY ("activeMasterLayoutId") REFERENCES "MasterLayout"("id") ON DELETE SET NULL ON UPDATE CASCADE;
