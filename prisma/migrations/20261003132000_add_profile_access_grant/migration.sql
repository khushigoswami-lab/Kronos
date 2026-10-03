-- Expand-only retained profile grant audit. No existing profile/OTP data is rewritten.
CREATE TABLE "ProfileAccessGrant" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "profileOtpId" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "recipientHash" TEXT NOT NULL,
    "nonceHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "finalSubmissionId" TEXT,
    "idempotencyKey" TEXT,
    "finalPayloadHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProfileAccessGrant_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ProfileAccessGrant_profileOtpId_key" ON "ProfileAccessGrant"("profileOtpId");
CREATE UNIQUE INDEX "ProfileAccessGrant_nonceHash_key" ON "ProfileAccessGrant"("nonceHash");
CREATE INDEX "ProfileAccessGrant_chapterId_memberId_purpose_expiresAt_idx" ON "ProfileAccessGrant"("chapterId", "memberId", "purpose", "expiresAt");
CREATE INDEX "ProfileAccessGrant_memberId_createdAt_idx" ON "ProfileAccessGrant"("memberId", "createdAt");

ALTER TABLE "ProfileAccessGrant" ADD CONSTRAINT "ProfileAccessGrant_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProfileAccessGrant" ADD CONSTRAINT "ProfileAccessGrant_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProfileAccessGrant" ADD CONSTRAINT "ProfileAccessGrant_profileOtpId_fkey" FOREIGN KEY ("profileOtpId") REFERENCES "ProfileOtp"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
