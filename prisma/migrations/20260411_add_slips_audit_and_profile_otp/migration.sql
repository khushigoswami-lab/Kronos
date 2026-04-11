-- AlterEnum
ALTER TYPE "ReportType" ADD VALUE 'SLIPS_AUDIT';

-- CreateTable
CREATE TABLE "ProfileOtp" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProfileOtp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProfileOtp_memberId_idx" ON "ProfileOtp"("memberId");

-- AddForeignKey
ALTER TABLE "ProfileOtp" ADD CONSTRAINT "ProfileOtp_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
