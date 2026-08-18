-- Add Member.droppedAt + connectedByMemberId (drop-off tracking).

ALTER TABLE "Member" ADD COLUMN "droppedAt" TIMESTAMP(3);
ALTER TABLE "Member" ADD COLUMN "connectedByMemberId" TEXT;

ALTER TABLE "Member" ADD CONSTRAINT "Member_connectedByMemberId_fkey"
  FOREIGN KEY ("connectedByMemberId") REFERENCES "Member"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Member_connectedByMemberId_idx" ON "Member"("connectedByMemberId");

-- DOWN (manual rollback, not run by Prisma):
-- DROP INDEX "Member_connectedByMemberId_idx";
-- ALTER TABLE "Member" DROP CONSTRAINT "Member_connectedByMemberId_fkey";
-- ALTER TABLE "Member" DROP COLUMN "connectedByMemberId";
-- ALTER TABLE "Member" DROP COLUMN "droppedAt";
