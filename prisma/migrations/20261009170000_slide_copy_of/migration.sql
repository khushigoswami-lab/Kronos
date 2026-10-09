-- Additive only. Conversion is a separately reported and backed-up operation.
ALTER TABLE "SlideDefinition"
  ADD COLUMN "copyOfSlideId" TEXT,
  ADD COLUMN "archiveBatchId" TEXT,
  ADD COLUMN "archivedAt" TIMESTAMP(3);

CREATE INDEX "SlideDefinition_copyOfSlideId_idx" ON "SlideDefinition"("copyOfSlideId");
ALTER TABLE "SlideDefinition" ADD CONSTRAINT "SlideDefinition_copyOfSlideId_fkey"
  FOREIGN KEY ("copyOfSlideId") REFERENCES "SlideDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- DOWN (only after separately rolling back any linked-copy conversion):
-- ALTER TABLE "SlideDefinition" DROP CONSTRAINT "SlideDefinition_copyOfSlideId_fkey";
-- DROP INDEX "SlideDefinition_copyOfSlideId_idx";
-- ALTER TABLE "SlideDefinition" DROP COLUMN "copyOfSlideId", DROP COLUMN "archiveBatchId", DROP COLUMN "archivedAt";
