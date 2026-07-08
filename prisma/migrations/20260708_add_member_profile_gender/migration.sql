-- Add optional Gender field to MemberProfile's Personal Details section.
-- Captured by the public profile form; stored as one of "Male" | "Female" |
-- "Other" (validated at the zod layer, not a DB enum — matches the existing
-- bloodGroup / maritalStatus convention).
ALTER TABLE "MemberProfile" ADD COLUMN IF NOT EXISTS "gender" TEXT;
