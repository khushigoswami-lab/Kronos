-- Add three optional one-line networking fields on MemberProfile.
-- Captured by the public profile form so the about-to-rebuild PPT pipeline
-- can read them straight from MemberProfile / ProfileSubmission snapshots.
ALTER TABLE "MemberProfile" ADD COLUMN IF NOT EXISTS "specificAsk"  TEXT;
ALTER TABLE "MemberProfile" ADD COLUMN IF NOT EXISTS "generalAsk"   TEXT;
ALTER TABLE "MemberProfile" ADD COLUMN IF NOT EXISTS "specificGive" TEXT;
