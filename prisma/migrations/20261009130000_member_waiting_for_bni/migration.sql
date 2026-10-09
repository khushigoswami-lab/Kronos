-- AlterTable
ALTER TABLE "Member" ADD COLUMN "waitingForBni" BOOLEAN NOT NULL DEFAULT false;

-- DOWN
-- ALTER TABLE "Member" DROP COLUMN "waitingForBni";
