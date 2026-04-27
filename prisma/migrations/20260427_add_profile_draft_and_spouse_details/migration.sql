-- ============================================
-- MIGRATION: Add ProfileDraft table + spouseDetails column on MemberProfile
--
-- Two changes:
-- 1) New ProfileDraft table — stores a per-member work-in-progress draft of
--    profile-form input. One per member; wiped on successful submission.
--    Consumed by an upcoming draft-autosave endpoint (Task 2 of the
--    profile-page-refresh plan).
-- 2) New spouseDetails TEXT column on MemberProfile — JSON-serialized spouse
--    details (name, dob, anniversary). Mirrors childrenDetails / parentsDetails
--    so the existing form's spouse fields actually persist.
--
-- All statements idempotent. Re-running is a no-op. See
-- 20260417b_sync_member_profile_schema/ for the established pattern.
-- ============================================

-- Step 1: ProfileDraft table (idempotent — IF NOT EXISTS on the table itself,
-- and DO blocks for the unique index + foreign key).
CREATE TABLE IF NOT EXISTS "ProfileDraft" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "draftData" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProfileDraft_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ProfileDraft_memberId_key" ON "ProfileDraft"("memberId");

DO $$
BEGIN
  ALTER TABLE "ProfileDraft" ADD CONSTRAINT "ProfileDraft_memberId_fkey"
    FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Step 2: spouseDetails column on MemberProfile (idempotent).
DO $$ BEGIN ALTER TABLE "MemberProfile" ADD COLUMN "spouseDetails" TEXT; EXCEPTION WHEN duplicate_column THEN NULL; END $$;
