-- CreateTable
CREATE TABLE "PlatformSettings" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "tenureMonths" INTEGER NOT NULL DEFAULT 6,
    "gracePeriodDays" INTEGER NOT NULL DEFAULT 2,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT,

    CONSTRAINT "PlatformSettings_pkey" PRIMARY KEY ("id")
);

-- DOWN (manual rollback, not run by Prisma):
-- DROP TABLE "PlatformSettings";
