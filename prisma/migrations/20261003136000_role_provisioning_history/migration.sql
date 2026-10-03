-- CreateEnum
CREATE TYPE "RoleAssignmentEventType" AS ENUM ('ADD', 'REMOVE', 'UPDATE', 'ACTIVATE', 'DEACTIVATE', 'DELETE_ROLE');

-- CreateEnum
CREATE TYPE "ChapterProvisioningScopeKind" AS ENUM ('ADMIN_USER', 'ONBOARDING_ATTEMPT');

-- CreateEnum
CREATE TYPE "ChapterProvisioningNotificationStatus" AS ENUM ('PENDING', 'DELIVERING', 'SENT', 'DELIVERY_REVIEW');

-- CreateTable
CREATE TABLE "RoleAssignmentEvent" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "memberId" TEXT,
    "designationId" TEXT,
    "eventType" "RoleAssignmentEventType" NOT NULL,
    "roleName" TEXT NOT NULL,
    "roleSlug" TEXT NOT NULL,
    "beforeJson" JSONB,
    "afterJson" JSONB,
    "actorUserId" TEXT,
    "requestId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RoleAssignmentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChapterProvisioningReceipt" (
    "id" TEXT NOT NULL,
    "scopeKind" "ChapterProvisioningScopeKind" NOT NULL,
    "scopeId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "defaultVersionId" TEXT NOT NULL,
    "resultJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChapterProvisioningReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChapterProvisioningNotification" (
    "id" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "template" TEXT NOT NULL,
    "recipientUserId" TEXT NOT NULL,
    "deliveryKey" TEXT NOT NULL,
    "status" "ChapterProvisioningNotificationStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMP(3),
    "leaseExpiresAt" TIMESTAMP(3),
    "nextAttemptAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChapterProvisioningNotification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OnboardingAttempt" (
    "id" TEXT NOT NULL,
    "capabilityHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "creationRequestId" TEXT,
    "acceptedRequestHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OnboardingAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RoleAssignmentEvent_chapterId_createdAt_idx" ON "RoleAssignmentEvent"("chapterId", "createdAt");

-- CreateIndex
CREATE INDEX "RoleAssignmentEvent_roleId_createdAt_idx" ON "RoleAssignmentEvent"("roleId", "createdAt");

-- CreateIndex
CREATE INDEX "RoleAssignmentEvent_memberId_createdAt_idx" ON "RoleAssignmentEvent"("memberId", "createdAt");

-- CreateIndex
CREATE INDEX "RoleAssignmentEvent_requestId_idx" ON "RoleAssignmentEvent"("requestId");

-- CreateIndex
CREATE INDEX "ChapterProvisioningReceipt_chapterId_idx" ON "ChapterProvisioningReceipt"("chapterId");

-- CreateIndex
CREATE UNIQUE INDEX "ChapterProvisioningReceipt_scopeKind_scopeId_requestId_key" ON "ChapterProvisioningReceipt"("scopeKind", "scopeId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "ChapterProvisioningNotification_deliveryKey_key" ON "ChapterProvisioningNotification"("deliveryKey");

-- CreateIndex
CREATE INDEX "ChapterProvisioningNotification_status_nextAttemptAt_idx" ON "ChapterProvisioningNotification"("status", "nextAttemptAt");

-- CreateIndex
CREATE UNIQUE INDEX "ChapterProvisioningNotification_receiptId_template_key" ON "ChapterProvisioningNotification"("receiptId", "template");

-- CreateIndex
CREATE INDEX "OnboardingAttempt_expiresAt_idx" ON "OnboardingAttempt"("expiresAt");

-- AddForeignKey
ALTER TABLE "RoleAssignmentEvent" ADD CONSTRAINT "RoleAssignmentEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterProvisioningReceipt" ADD CONSTRAINT "ChapterProvisioningReceipt_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterProvisioningReceipt" ADD CONSTRAINT "ChapterProvisioningReceipt_defaultVersionId_fkey" FOREIGN KEY ("defaultVersionId") REFERENCES "RoleDefaultVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterProvisioningNotification" ADD CONSTRAINT "ChapterProvisioningNotification_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "ChapterProvisioningReceipt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterProvisioningNotification" ADD CONSTRAINT "ChapterProvisioningNotification_recipientUserId_fkey" FOREIGN KEY ("recipientUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Accepted receipts and assignment history cannot be rewritten or pruned.
CREATE FUNCTION bni_role_provisioning_reject_history_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Retained role/provisioning history is immutable' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER "RoleAssignmentEvent_immutable" BEFORE UPDATE OR DELETE ON "RoleAssignmentEvent"
FOR EACH ROW EXECUTE FUNCTION bni_role_provisioning_reject_history_mutation();
CREATE TRIGGER "ChapterProvisioningReceipt_immutable" BEFORE UPDATE OR DELETE ON "ChapterProvisioningReceipt"
FOR EACH ROW EXECUTE FUNCTION bni_role_provisioning_reject_history_mutation();

ALTER TABLE "ChapterProvisioningReceipt" ADD CONSTRAINT "ChapterProvisioningReceipt_requestHash_check"
CHECK ("requestHash" ~ '^[a-f0-9]{64}$');
ALTER TABLE "ChapterProvisioningNotification" ADD CONSTRAINT "ChapterProvisioningNotification_attempts_check"
CHECK ("attempts" >= 0);
ALTER TABLE "OnboardingAttempt" ADD CONSTRAINT "OnboardingAttempt_capabilityHash_check"
CHECK ("capabilityHash" ~ '^[a-f0-9]{64}$');
ALTER TABLE "OnboardingAttempt" ADD CONSTRAINT "OnboardingAttempt_binding_check"
CHECK (("creationRequestId" IS NULL AND "acceptedRequestHash" IS NULL)
  OR ("creationRequestId" IS NOT NULL AND "acceptedRequestHash" IS NOT NULL AND "acceptedRequestHash" ~ '^[a-f0-9]{64}$'));

CREATE FUNCTION bni_provisioning_notification_retain_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Provisioning notification is retained' USING ERRCODE = '23514';
  END IF;
  IF (NEW."id", NEW."receiptId", NEW."template", NEW."recipientUserId", NEW."deliveryKey", NEW."createdAt")
     IS DISTINCT FROM
     (OLD."id", OLD."receiptId", OLD."template", OLD."recipientUserId", OLD."deliveryKey", OLD."createdAt")
     OR NEW."attempts" < OLD."attempts"
     OR (OLD."status" = 'SENT' AND (NEW."status", NEW."sentAt") IS DISTINCT FROM (OLD."status", OLD."sentAt")) THEN
    RAISE EXCEPTION 'Provisioning notification identity/delivery receipt is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "ChapterProvisioningNotification_retained" BEFORE UPDATE OR DELETE ON "ChapterProvisioningNotification"
FOR EACH ROW EXECUTE FUNCTION bni_provisioning_notification_retain_identity();

CREATE FUNCTION bni_onboarding_attempt_monotonic_binding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Onboarding attempt is retained' USING ERRCODE = '23514';
  END IF;
  IF (NEW."id", NEW."capabilityHash", NEW."expiresAt", NEW."createdAt")
     IS DISTINCT FROM (OLD."id", OLD."capabilityHash", OLD."expiresAt", OLD."createdAt")
     OR (OLD."creationRequestId" IS NOT NULL AND
         (NEW."creationRequestId", NEW."acceptedRequestHash") IS DISTINCT FROM
         (OLD."creationRequestId", OLD."acceptedRequestHash"))
     OR (OLD."revokedAt" IS NOT NULL AND NEW."revokedAt" IS DISTINCT FROM OLD."revokedAt") THEN
    RAISE EXCEPTION 'Onboarding authority/binding cannot be rewritten' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "OnboardingAttempt_monotonic" BEFORE UPDATE OR DELETE ON "OnboardingAttempt"
FOR EACH ROW EXECUTE FUNCTION bni_onboarding_attempt_monotonic_binding();
