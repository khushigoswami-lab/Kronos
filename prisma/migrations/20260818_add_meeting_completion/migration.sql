-- Add MeetingCompletion for post-meeting reporting (President marks meeting complete).

CREATE TABLE IF NOT EXISTS "MeetingCompletion" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "meetingDate" TIMESTAMP(3) NOT NULL,
    "completedBy" TEXT NOT NULL,
    "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reportGeneratedAt" TIMESTAMP(3),
    CONSTRAINT "MeetingCompletion_pkey" PRIMARY KEY ("id")
);

DO $$ BEGIN
  ALTER TABLE "MeetingCompletion" ADD CONSTRAINT "MeetingCompletion_chapterId_fkey"
    FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "MeetingCompletion_chapterId_meetingDate_key"
  ON "MeetingCompletion"("chapterId", "meetingDate");
CREATE INDEX IF NOT EXISTS "MeetingCompletion_chapterId_meetingDate_idx"
  ON "MeetingCompletion"("chapterId", "meetingDate");

-- DOWN (manual rollback, not run by Prisma):
-- DROP TABLE IF EXISTS "MeetingCompletion";
