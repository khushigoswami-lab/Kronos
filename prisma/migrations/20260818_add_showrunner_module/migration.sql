-- Add MeetingBuild + PresidentUpdateProposal tables for the Showrunner Module
-- (meeting build lifecycle + President approval workflow).

DO $$ BEGIN
  CREATE TYPE "MeetingBuildStatus" AS ENUM ('PLANNED', 'BUILDING', 'READY', 'REVIEWED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "PresidentUpdateTargetType" AS ENUM ('PRESIDENT_TODO', 'MEETING_SCRIPT');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "PresidentUpdateStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "MeetingBuild" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "meetingDate" TIMESTAMP(3) NOT NULL,
    "status" "MeetingBuildStatus" NOT NULL DEFAULT 'PLANNED',
    "startedBy" TEXT,
    "startedAt" TIMESTAMP(3),
    "readyBy" TEXT,
    "readyAt" TIMESTAMP(3),
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MeetingBuild_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PresidentUpdateProposal" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "targetType" "PresidentUpdateTargetType" NOT NULL,
    "targetId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "suggestedChanges" JSONB NOT NULL,
    "status" "PresidentUpdateStatus" NOT NULL DEFAULT 'PENDING',
    "submittedBy" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    CONSTRAINT "PresidentUpdateProposal_pkey" PRIMARY KEY ("id")
);

DO $$ BEGIN
  ALTER TABLE "MeetingBuild" ADD CONSTRAINT "MeetingBuild_chapterId_fkey"
    FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "PresidentUpdateProposal" ADD CONSTRAINT "PresidentUpdateProposal_chapterId_fkey"
    FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- One build per meeting date per chapter.
CREATE UNIQUE INDEX IF NOT EXISTS "MeetingBuild_chapterId_meetingDate_key"
  ON "MeetingBuild"("chapterId", "meetingDate");
CREATE INDEX IF NOT EXISTS "MeetingBuild_chapterId_meetingDate_idx"
  ON "MeetingBuild"("chapterId", "meetingDate");
CREATE INDEX IF NOT EXISTS "PresidentUpdateProposal_chapterId_status_idx"
  ON "PresidentUpdateProposal"("chapterId", "status");
CREATE INDEX IF NOT EXISTS "PresidentUpdateProposal_chapterId_submittedAt_idx"
  ON "PresidentUpdateProposal"("chapterId", "submittedAt");

-- DOWN (manual rollback, not run by Prisma):
-- DROP TABLE IF EXISTS "PresidentUpdateProposal";
-- DROP TABLE IF EXISTS "MeetingBuild";
-- DROP TYPE IF EXISTS "PresidentUpdateStatus";
-- DROP TYPE IF EXISTS "PresidentUpdateTargetType";
-- DROP TYPE IF EXISTS "MeetingBuildStatus";
