-- CreateEnum
CREATE TYPE "VoucherDiscountType" AS ENUM ('FIXED_TOTAL', 'PERCENTAGE', 'FLAT_DISCOUNT');

-- CreateTable
CREATE TABLE "Voucher" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "discountType" "VoucherDiscountType" NOT NULL DEFAULT 'FIXED_TOTAL',
    "discountValue" DECIMAL(65,30) NOT NULL DEFAULT 1,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "maxUses" INTEGER,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "validFrom" TIMESTAMP(3),
    "validUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT,

    CONSTRAINT "Voucher_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Voucher_code_key" ON "Voucher"("code");

-- CreateIndex
CREATE INDEX "Voucher_code_idx" ON "Voucher"("code");

-- CreateIndex
CREATE INDEX "Voucher_isActive_idx" ON "Voucher"("isActive");

-- Seed default ₹1 test vouchers
INSERT INTO "Voucher" ("id", "code", "description", "discountType", "discountValue", "isActive", "createdAt", "updatedAt")
VALUES
    ('vch-test1rs', 'TEST1RS', 'Test ₹1 voucher for gateway payment testing', 'FIXED_TOTAL', 1, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('vch-1rs', '1RS', 'Test ₹1 voucher code', 'FIXED_TOTAL', 1, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;
