-- AlterTable
ALTER TABLE "Member" ADD COLUMN     "removedByAdminAt" TIMESTAMP(3),
ADD COLUMN     "removedByAdminReason" TEXT;
