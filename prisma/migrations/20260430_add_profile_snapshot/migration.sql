-- ============================================
-- MIGRATION: Add ProfileSnapshot table (append-only audit of MemberProfile)
--
-- Captures the MemberProfile state immediately before each admin approval
-- applies a submission. Combined with ProfileSubmission's full payload, this
-- gives us complete reconstructable history of every form fill, surviving
-- member or chapter deletion (no FK relations on purpose).
--
-- All statements are idempotent. Re-running on prod is a no-op.
-- ============================================

CREATE TABLE IF NOT EXISTS "ProfileSnapshot" (
  "id"           TEXT NOT NULL,
  "memberId"     TEXT NOT NULL,
  "chapterId"    TEXT NOT NULL,
  "snapshotJson" JSONB NOT NULL,
  "source"       TEXT NOT NULL,
  "triggeredBy"  TEXT,
  "triggeredAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "submissionId" TEXT,
  CONSTRAINT "ProfileSnapshot_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ProfileSnapshot_memberId_triggeredAt_idx"
  ON "ProfileSnapshot" ("memberId", "triggeredAt");

CREATE INDEX IF NOT EXISTS "ProfileSnapshot_chapterId_triggeredAt_idx"
  ON "ProfileSnapshot" ("chapterId", "triggeredAt");
