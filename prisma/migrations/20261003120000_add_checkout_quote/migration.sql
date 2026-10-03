-- CreateEnum
CREATE TYPE "CheckoutQuoteContext" AS ENUM ('SIGNUP', 'ADDON', 'RENEWAL', 'SEAT_UPGRADE');

-- CreateEnum
CREATE TYPE "CheckoutQuoteStatus" AS ENUM ('QUOTED', 'ACCEPTED', 'EXPIRED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "CheckoutQuoteReservationState" AS ENUM ('NONE', 'RESERVED', 'CONSUMED');

-- CreateEnum
CREATE TYPE "CheckoutQuoteTenurePolicy" AS ENUM ('FIXED_HALF_YEAR_ACTUAL_DAYS');

-- CreateTable
CREATE TABLE "CheckoutQuote" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "actorUserId" TEXT,
    "onboardingCapabilityHash" TEXT,
    "customerEmail" TEXT,
    "purchaseContext" "CheckoutQuoteContext" NOT NULL,
    "status" "CheckoutQuoteStatus" NOT NULL DEFAULT 'QUOTED',
    "quoteVersion" INTEGER NOT NULL DEFAULT 1,
    "tenurePolicy" "CheckoutQuoteTenurePolicy" NOT NULL,
    "immutablePayload" JSONB NOT NULL,
    "immutablePayloadHash" TEXT NOT NULL,
    "catalogVersion" TEXT NOT NULL,
    "ruleVersion" TEXT NOT NULL,
    "voucherRuleVersion" TEXT,
    "preVoucherPaise" BIGINT NOT NULL,
    "totalPaise" BIGINT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "reservationState" "CheckoutQuoteReservationState" NOT NULL DEFAULT 'NONE',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "acceptedCheckoutReferenceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CheckoutQuote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CheckoutQuote_acceptedCheckoutReferenceId_key" ON "CheckoutQuote"("acceptedCheckoutReferenceId");

-- CreateIndex
CREATE INDEX "CheckoutQuote_chapterId_status_expiresAt_idx" ON "CheckoutQuote"("chapterId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "CheckoutQuote_onboardingCapabilityHash_expiresAt_idx" ON "CheckoutQuote"("onboardingCapabilityHash", "expiresAt");

-- CreateIndex
CREATE INDEX "CheckoutQuote_actorUserId_createdAt_idx" ON "CheckoutQuote"("actorUserId", "createdAt");

-- CreateIndex
CREATE INDEX "CheckoutQuote_immutablePayloadHash_idx" ON "CheckoutQuote"("immutablePayloadHash");

-- AddForeignKey
ALTER TABLE "CheckoutQuote" ADD CONSTRAINT "CheckoutQuote_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckoutQuote" ADD CONSTRAINT "CheckoutQuote_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
