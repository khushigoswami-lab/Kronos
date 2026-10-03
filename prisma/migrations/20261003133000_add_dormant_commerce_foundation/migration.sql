-- Dormant, expand-only commerce foundation. No existing order, subscription,
-- voucher, profile, payment, or entitlement row is rewritten by this migration.

CREATE TYPE "ModuleBillingModel" AS ENUM ('PER_MEMBER_PER_TENURE', 'ONE_TIME_PER_CHAPTER');
CREATE TYPE "VoucherScope" AS ENUM ('ALL_ELIGIBLE', 'SELECTED');
CREATE TYPE "VoucherReservationStatus" AS ENUM ('RESERVED', 'REDEEMED', 'RELEASED');
CREATE TYPE "PendingOnboardingPurpose" AS ENUM ('INITIAL_PURCHASE');
CREATE TYPE "PendingOnboardingStatus" AS ENUM ('PENDING', 'COMPLETED', 'REVOKED');
CREATE TYPE "ServiceFulfillmentStatus" AS ENUM ('REQUESTED', 'FULFILLED', 'CANCELLED');
CREATE TYPE "PaymentWebhookEventStatus" AS ENUM ('RECEIVED', 'PROCESSING', 'PROCESSED', 'RETRY', 'FAILED');
CREATE TYPE "CheckoutEventType" AS ENUM ('QUOTE_ACCEPTED', 'RESERVATION_CREATED', 'PAYMENT_VERIFIED', 'SETTLED', 'PAID_REVIEW', 'REPLAYED');
CREATE TYPE "EntitlementProvenance" AS ENUM ('PAYMENT', 'VERIFIED_ZERO', 'ADMIN_GRANT', 'REFERENCE', 'LEGACY_APPROVED', 'NONE');
CREATE TYPE "EntitlementState" AS ENUM ('ACTIVE', 'GRACE', 'EXPIRED', 'NONE');

ALTER TABLE "User" ADD COLUMN "activationPending" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Module" ADD COLUMN "billingModel" "ModuleBillingModel" NOT NULL DEFAULT 'PER_MEMBER_PER_TENURE';
ALTER TABLE "Module" ADD COLUMN "oneTimePricePaise" INTEGER;
ALTER TABLE "Module" ADD COLUMN "voucherEligible" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Module" ADD COLUMN "requiresModuleKey" TEXT;
ALTER TABLE "Voucher" ADD COLUMN "scope" "VoucherScope" NOT NULL DEFAULT 'ALL_ELIGIBLE';
ALTER TABLE "Voucher" ADD COLUMN "applicableModuleKeys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Voucher" ADD COLUMN "applicableChapterIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "PendingCheckout" ADD COLUMN "quoteId" TEXT;
ALTER TABLE "CheckoutQuote" ADD COLUMN "pendingOnboardingId" TEXT;

CREATE UNIQUE INDEX "PendingCheckout_quoteId_key" ON "PendingCheckout"("quoteId");
CREATE INDEX "CheckoutQuote_pendingOnboardingId_expiresAt_idx" ON "CheckoutQuote"("pendingOnboardingId", "expiresAt");

CREATE TABLE "PendingOnboarding" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "adminUserId" TEXT NOT NULL,
    "customerEmail" TEXT NOT NULL,
    "purpose" "PendingOnboardingPurpose" NOT NULL DEFAULT 'INITIAL_PURCHASE',
    "acceptedPlanHash" TEXT NOT NULL,
    "capabilityHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "status" "PendingOnboardingStatus" NOT NULL DEFAULT 'PENDING',
    "pendingCheckoutReferenceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PendingOnboarding_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ChapterServicePurchase" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "checkoutReferenceId" TEXT NOT NULL,
    "providerPaymentId" TEXT,
    "paidAmountPaise" BIGINT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "paidAt" TIMESTAMP(3) NOT NULL,
    "fulfillmentStatus" "ServiceFulfillmentStatus" NOT NULL DEFAULT 'REQUESTED',
    "fulfillmentRequestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fulfilledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ChapterServicePurchase_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ChapterServiceFulfillmentAudit" (
    "id" TEXT NOT NULL,
    "servicePurchaseId" TEXT NOT NULL,
    "actorUserId" TEXT,
    "status" "ServiceFulfillmentStatus" NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ChapterServiceFulfillmentAudit_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "VoucherRuleVersion" (
    "id" TEXT NOT NULL,
    "voucherId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "scope" "VoucherScope" NOT NULL,
    "applicableModuleKeys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "applicableChapterIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "discountType" "VoucherDiscountType" NOT NULL,
    "discountValue" DECIMAL(65,30) NOT NULL,
    "customFormula" TEXT,
    "formulaTarget" TEXT,
    "minOrderValue" DECIMAL(65,30),
    "maxDiscountCap" DECIMAL(65,30),
    "minModuleCount" INTEGER,
    "trialTenureMonths" INTEGER,
    "validFrom" TIMESTAMP(3),
    "validUntil" TIMESTAMP(3),
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VoucherRuleVersion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "VoucherReservation" (
    "id" TEXT NOT NULL,
    "voucherId" TEXT NOT NULL,
    "voucherRuleVersionId" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "quoteId" TEXT,
    "pendingCheckoutReferenceId" TEXT NOT NULL,
    "status" "VoucherReservationStatus" NOT NULL DEFAULT 'RESERVED',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "redeemedAt" TIMESTAMP(3),
    "releasedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "VoucherReservation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PaymentAttempt" (
    "id" TEXT NOT NULL,
    "checkoutReferenceId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "environment" TEXT NOT NULL,
    "providerPaymentId" TEXT NOT NULL,
    "providerSessionId" TEXT,
    "status" TEXT NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "sanitizedProviderFacts" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PaymentAttempt_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PaymentWebhookEvent" (
    "id" TEXT NOT NULL,
    "checkoutReferenceId" TEXT,
    "provider" TEXT NOT NULL,
    "environment" TEXT NOT NULL,
    "providerEventId" TEXT,
    "rawBody" BYTEA NOT NULL,
    "rawBodySha256" TEXT NOT NULL,
    "status" "PaymentWebhookEventStatus" NOT NULL DEFAULT 'RECEIVED',
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "sanitizedProviderFacts" JSONB,
    CONSTRAINT "PaymentWebhookEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CheckoutEvent" (
    "id" TEXT NOT NULL,
    "checkoutReferenceId" TEXT NOT NULL,
    "actorUserId" TEXT,
    "type" "CheckoutEventType" NOT NULL,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CheckoutEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SubscriptionEntitlementAudit" (
    "id" TEXT NOT NULL,
    "subscriptionId" TEXT,
    "chapterId" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "provenance" "EntitlementProvenance" NOT NULL,
    "state" "EntitlementState" NOT NULL,
    "sourceReference" TEXT,
    "manifestHash" TEXT,
    "evidenceHash" TEXT NOT NULL,
    "evidence" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SubscriptionEntitlementAudit_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PendingOnboarding_pendingCheckoutReferenceId_key" ON "PendingOnboarding"("pendingCheckoutReferenceId");
CREATE INDEX "PendingOnboarding_chapterId_status_expiresAt_idx" ON "PendingOnboarding"("chapterId", "status", "expiresAt");
CREATE INDEX "PendingOnboarding_adminUserId_status_idx" ON "PendingOnboarding"("adminUserId", "status");
CREATE INDEX "PendingOnboarding_customerEmail_expiresAt_idx" ON "PendingOnboarding"("customerEmail", "expiresAt");
CREATE UNIQUE INDEX "ChapterServicePurchase_checkoutReferenceId_key" ON "ChapterServicePurchase"("checkoutReferenceId");
CREATE UNIQUE INDEX "ChapterServicePurchase_providerPaymentId_key" ON "ChapterServicePurchase"("providerPaymentId");
CREATE UNIQUE INDEX "ChapterServicePurchase_chapterId_moduleId_key" ON "ChapterServicePurchase"("chapterId", "moduleId");
CREATE INDEX "ChapterServicePurchase_moduleId_idx" ON "ChapterServicePurchase"("moduleId");
CREATE INDEX "ChapterServicePurchase_fulfillmentStatus_idx" ON "ChapterServicePurchase"("fulfillmentStatus");
CREATE INDEX "ChapterServiceFulfillmentAudit_servicePurchaseId_createdAt_idx" ON "ChapterServiceFulfillmentAudit"("servicePurchaseId", "createdAt");
CREATE UNIQUE INDEX "VoucherRuleVersion_voucherId_version_key" ON "VoucherRuleVersion"("voucherId", "version");
CREATE INDEX "VoucherRuleVersion_voucherId_createdAt_idx" ON "VoucherRuleVersion"("voucherId", "createdAt");
CREATE UNIQUE INDEX "VoucherReservation_pendingCheckoutReferenceId_key" ON "VoucherReservation"("pendingCheckoutReferenceId");
CREATE INDEX "VoucherReservation_voucherId_status_expiresAt_idx" ON "VoucherReservation"("voucherId", "status", "expiresAt");
CREATE INDEX "VoucherReservation_chapterId_status_expiresAt_idx" ON "VoucherReservation"("chapterId", "status", "expiresAt");
CREATE UNIQUE INDEX "PaymentAttempt_provider_environment_providerPaymentId_key" ON "PaymentAttempt"("provider", "environment", "providerPaymentId");
CREATE INDEX "PaymentAttempt_checkoutReferenceId_status_idx" ON "PaymentAttempt"("checkoutReferenceId", "status");
CREATE UNIQUE INDEX "PaymentWebhookEvent_provider_environment_rawBodySha256_key" ON "PaymentWebhookEvent"("provider", "environment", "rawBodySha256");
CREATE UNIQUE INDEX "PaymentWebhookEvent_provider_environment_providerEventId_key" ON "PaymentWebhookEvent"("provider", "environment", "providerEventId");
CREATE INDEX "PaymentWebhookEvent_status_receivedAt_idx" ON "PaymentWebhookEvent"("status", "receivedAt");
CREATE INDEX "CheckoutEvent_checkoutReferenceId_createdAt_idx" ON "CheckoutEvent"("checkoutReferenceId", "createdAt");
CREATE INDEX "SubscriptionEntitlementAudit_chapterId_moduleId_createdAt_idx" ON "SubscriptionEntitlementAudit"("chapterId", "moduleId", "createdAt");
CREATE INDEX "SubscriptionEntitlementAudit_manifestHash_idx" ON "SubscriptionEntitlementAudit"("manifestHash");

ALTER TABLE "PendingCheckout" ADD CONSTRAINT "PendingCheckout_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "CheckoutQuote"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CheckoutQuote" ADD CONSTRAINT "CheckoutQuote_pendingOnboardingId_fkey" FOREIGN KEY ("pendingOnboardingId") REFERENCES "PendingOnboarding"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PendingOnboarding" ADD CONSTRAINT "PendingOnboarding_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PendingOnboarding" ADD CONSTRAINT "PendingOnboarding_adminUserId_fkey" FOREIGN KEY ("adminUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PendingOnboarding" ADD CONSTRAINT "PendingOnboarding_pendingCheckoutReferenceId_fkey" FOREIGN KEY ("pendingCheckoutReferenceId") REFERENCES "PendingCheckout"("referenceId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ChapterServicePurchase" ADD CONSTRAINT "ChapterServicePurchase_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ChapterServicePurchase" ADD CONSTRAINT "ChapterServicePurchase_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "Module"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ChapterServicePurchase" ADD CONSTRAINT "ChapterServicePurchase_checkoutReferenceId_fkey" FOREIGN KEY ("checkoutReferenceId") REFERENCES "PendingCheckout"("referenceId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ChapterServiceFulfillmentAudit" ADD CONSTRAINT "ChapterServiceFulfillmentAudit_servicePurchaseId_fkey" FOREIGN KEY ("servicePurchaseId") REFERENCES "ChapterServicePurchase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ChapterServiceFulfillmentAudit" ADD CONSTRAINT "ChapterServiceFulfillmentAudit_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "VoucherRuleVersion" ADD CONSTRAINT "VoucherRuleVersion_voucherId_fkey" FOREIGN KEY ("voucherId") REFERENCES "Voucher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VoucherReservation" ADD CONSTRAINT "VoucherReservation_voucherId_fkey" FOREIGN KEY ("voucherId") REFERENCES "Voucher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VoucherReservation" ADD CONSTRAINT "VoucherReservation_voucherRuleVersionId_fkey" FOREIGN KEY ("voucherRuleVersionId") REFERENCES "VoucherRuleVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VoucherReservation" ADD CONSTRAINT "VoucherReservation_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VoucherReservation" ADD CONSTRAINT "VoucherReservation_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "CheckoutQuote"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VoucherReservation" ADD CONSTRAINT "VoucherReservation_pendingCheckoutReferenceId_fkey" FOREIGN KEY ("pendingCheckoutReferenceId") REFERENCES "PendingCheckout"("referenceId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentAttempt" ADD CONSTRAINT "PaymentAttempt_checkoutReferenceId_fkey" FOREIGN KEY ("checkoutReferenceId") REFERENCES "PendingCheckout"("referenceId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentWebhookEvent" ADD CONSTRAINT "PaymentWebhookEvent_checkoutReferenceId_fkey" FOREIGN KEY ("checkoutReferenceId") REFERENCES "PendingCheckout"("referenceId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CheckoutEvent" ADD CONSTRAINT "CheckoutEvent_checkoutReferenceId_fkey" FOREIGN KEY ("checkoutReferenceId") REFERENCES "PendingCheckout"("referenceId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CheckoutEvent" ADD CONSTRAINT "CheckoutEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SubscriptionEntitlementAudit" ADD CONSTRAINT "SubscriptionEntitlementAudit_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "ChapterModuleSubscription"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SubscriptionEntitlementAudit" ADD CONSTRAINT "SubscriptionEntitlementAudit_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SubscriptionEntitlementAudit" ADD CONSTRAINT "SubscriptionEntitlementAudit_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "Module"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
