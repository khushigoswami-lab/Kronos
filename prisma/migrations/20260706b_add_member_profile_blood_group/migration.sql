-- Add optional Blood Group field to MemberProfile's Personal Details section.
-- Captured by the public profile form; stored as one of the 8 standard
-- ABO/Rh groups (validated at the zod layer, not a DB enum — matches the
-- existing maritalStatus convention).
ALTER TABLE "MemberProfile" ADD COLUMN IF NOT EXISTS "bloodGroup" TEXT;
