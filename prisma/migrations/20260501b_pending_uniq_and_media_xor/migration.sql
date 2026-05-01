-- ============================================
-- MIGRATION: One PENDING per member + Product video XOR Product photos
--
-- Enforces two business rules at the DB level so a code bug or race
-- can't violate them:
--
--   1. At most one ProfileSubmission with status='PENDING' per member.
--      Backs the "max 2 versions" simplification (1 current MemberProfile
--      + 1 in-flight pending). Submitting again upserts the pending row;
--      the partial unique index makes the DB the last line of defence.
--
--   2. A MemberProfile populates either `productServiceVideo` OR a
--      non-empty `productPhotos` array — never both (Sasha 2026-05-01).
--      They are an either-or showcase, not stacked. Constraint added as
--      NOT VALID so the migration succeeds even if a row currently
--      violates it; new writes are constrained immediately, and
--      offending existing rows are cleaned up out-of-band before a
--      future VALIDATE CONSTRAINT call.
--
-- All statements are idempotent. Re-running on prod is a no-op.
-- ============================================

-- 1. One PENDING per member.
CREATE UNIQUE INDEX IF NOT EXISTS "ProfileSubmission_one_pending_per_member"
  ON "ProfileSubmission" ("memberId")
  WHERE "status" = 'PENDING' AND "memberId" IS NOT NULL;

-- 2. Product video XOR product photos.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'MemberProfile_video_xor_photos'
  ) THEN
    ALTER TABLE "MemberProfile"
      ADD CONSTRAINT "MemberProfile_video_xor_photos"
      CHECK (
        -- video is unset
        ("productServiceVideo" IS NULL OR "productServiceVideo" = '')
        OR
        -- photos are unset (NULL, non-array, or empty array)
        ("productPhotos" IS NULL
         OR jsonb_typeof("productPhotos") IS DISTINCT FROM 'array'
         OR jsonb_array_length("productPhotos") = 0)
      ) NOT VALID;
  END IF;
END $$;
