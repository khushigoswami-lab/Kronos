-- DOWN (manual rollback, not run by Prisma):
-- DROP TABLE "AttendanceRecord";
-- DROP TABLE "SubscriptionPayment";
-- DROP TABLE "ChapterModuleSubscription";
-- DROP TABLE "Module";
-- ALTER TABLE "Chapter" DROP COLUMN "seatCeiling", DROP COLUMN "subscriptionRenewalDate", DROP COLUMN "seatOverflowWarningStartedAt", DROP COLUMN "renewalPaymentFailedAt", DROP COLUMN "chapterInfoConfirmedAt";
-- ALTER TABLE "Member" DROP COLUMN "phone";
-- ALTER TABLE "User" DROP COLUMN "memberId";
-- DROP TYPE "AttendanceStatus";
-- DROP TYPE "ModuleStatus";
-- DROP TYPE "SubscriptionStatus";
-- ALTER TYPE "UserRole" ... (Postgres cannot drop an enum value in place; would require recreating the type — do not attempt in a hot rollback, restore from backup instead)

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('ACTIVE', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ModuleStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('ABSENT', 'SUB');

-- AlterEnum
ALTER TYPE "UserRole" ADD VALUE 'LT_MEMBER';

-- AlterTable
ALTER TABLE "Chapter" ADD COLUMN     "chapterInfoConfirmedAt" TIMESTAMP(3),
ADD COLUMN     "renewalPaymentFailedAt" TIMESTAMP(3),
ADD COLUMN     "seatCeiling" INTEGER,
ADD COLUMN     "seatOverflowWarningStartedAt" TIMESTAMP(3),
ADD COLUMN     "subscriptionRenewalDate" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Member" ADD COLUMN     "phone" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "memberId" TEXT;

-- CreateTable
CREATE TABLE "Module" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "pricePerMemberPerTenure" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "status" "ModuleStatus" NOT NULL DEFAULT 'ACTIVE',
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Module_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChapterModuleSubscription" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
    "currentPeriodStart" TIMESTAMP(3) NOT NULL,
    "currentPeriodEnd" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChapterModuleSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubscriptionPayment" (
    "id" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL,
    "currency" TEXT NOT NULL,
    "proratedMonths" INTEGER,
    "gatewayPaymentId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubscriptionPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttendanceRecord" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "meetingDate" TIMESTAMP(3) NOT NULL,
    "status" "AttendanceStatus" NOT NULL,
    "markedByUserId" TEXT NOT NULL,
    "markedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AttendanceRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Module_key_key" ON "Module"("key");

-- CreateIndex
CREATE INDEX "Module_status_idx" ON "Module"("status");

-- CreateIndex
CREATE INDEX "ChapterModuleSubscription_chapterId_idx" ON "ChapterModuleSubscription"("chapterId");

-- CreateIndex
CREATE INDEX "ChapterModuleSubscription_currentPeriodEnd_idx" ON "ChapterModuleSubscription"("currentPeriodEnd");

-- CreateIndex
CREATE UNIQUE INDEX "ChapterModuleSubscription_chapterId_moduleId_key" ON "ChapterModuleSubscription"("chapterId", "moduleId");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionPayment_gatewayPaymentId_key" ON "SubscriptionPayment"("gatewayPaymentId");

-- CreateIndex
CREATE INDEX "SubscriptionPayment_subscriptionId_idx" ON "SubscriptionPayment"("subscriptionId");

-- CreateIndex
CREATE INDEX "AttendanceRecord_chapterId_meetingDate_idx" ON "AttendanceRecord"("chapterId", "meetingDate");

-- CreateIndex
CREATE UNIQUE INDEX "AttendanceRecord_memberId_meetingDate_key" ON "AttendanceRecord"("memberId", "meetingDate");

-- CreateIndex
CREATE UNIQUE INDEX "User_memberId_key" ON "User"("memberId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterModuleSubscription" ADD CONSTRAINT "ChapterModuleSubscription_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterModuleSubscription" ADD CONSTRAINT "ChapterModuleSubscription_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "Module"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPayment" ADD CONSTRAINT "SubscriptionPayment_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "ChapterModuleSubscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

