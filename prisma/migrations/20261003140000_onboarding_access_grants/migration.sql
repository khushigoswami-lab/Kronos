-- Recovery grants retain original onboarding identities, hashes and expiry.
CREATE TYPE "OnboardingGrantRevocationReason" AS ENUM ('COMPLETED', 'EXPLICIT');
CREATE TABLE "OnboardingAccessGrant" (
  "id" TEXT NOT NULL,
  "pendingOnboardingId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "capabilityHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedAt" TIMESTAMP(3),
  "revocationReason" "OnboardingGrantRevocationReason",
  CONSTRAINT "OnboardingAccessGrant_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OnboardingAccessGrant_hash_check" CHECK ("capabilityHash" ~ '^[a-f0-9]{64}$'),
  CONSTRAINT "OnboardingAccessGrant_expiry_check" CHECK ("expiresAt" > "createdAt" AND "expiresAt" <= "createdAt" + INTERVAL '1 day'),
  CONSTRAINT "OnboardingAccessGrant_revocation_check" CHECK (
    ("revokedAt" IS NULL AND "revocationReason" IS NULL) OR
    ("revokedAt" IS NOT NULL AND "revocationReason" IS NOT NULL AND "revokedAt" >= "createdAt")
  ),
  CONSTRAINT "OnboardingAccessGrant_pendingOnboardingId_fkey" FOREIGN KEY ("pendingOnboardingId") REFERENCES "PendingOnboarding"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "OnboardingAccessGrant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "OnboardingAccessGrant_capabilityHash_key" ON "OnboardingAccessGrant"("capabilityHash");
CREATE INDEX "OnboardingAccessGrant_pendingOnboardingId_createdAt_idx" ON "OnboardingAccessGrant"("pendingOnboardingId", "createdAt");
CREATE INDEX "OnboardingAccessGrant_userId_expiresAt_idx" ON "OnboardingAccessGrant"("userId", "expiresAt");

-- Append-only identity; one-way revocation retains its exact reason and time.
CREATE FUNCTION bni_guard_onboarding_access_grant() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent_admin TEXT; parent_expiry TIMESTAMP(3);
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Onboarding recovery grants are retained history' USING ERRCODE = '23514';
  ELSIF TG_OP = 'UPDATE' THEN
    IF (to_jsonb(NEW) - 'revokedAt' - 'revocationReason') IS DISTINCT FROM
       (to_jsonb(OLD) - 'revokedAt' - 'revocationReason') OR
       OLD."revokedAt" IS NOT NULL OR NEW."revokedAt" IS NULL OR NEW."revocationReason" IS NULL THEN
      RAISE EXCEPTION 'Onboarding grant identity or revocation is immutable' USING ERRCODE = '23514';
    END IF;
  ELSE
    SELECT "adminUserId", "expiresAt" INTO parent_admin, parent_expiry
      FROM "PendingOnboarding" WHERE "id" = NEW."pendingOnboardingId" FOR KEY SHARE;
    IF parent_admin IS NULL OR parent_admin IS DISTINCT FROM NEW."userId" OR NEW."expiresAt" > parent_expiry THEN
      RAISE EXCEPTION 'Onboarding grant must bind the exact pending admin and expiry' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "OnboardingAccessGrant_retention_guard"
  BEFORE INSERT OR UPDATE OR DELETE ON "OnboardingAccessGrant"
  FOR EACH ROW EXECUTE FUNCTION bni_guard_onboarding_access_grant();
