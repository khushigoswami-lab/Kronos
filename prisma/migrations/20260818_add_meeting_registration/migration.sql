-- Pre-meeting member RSVP (Attending / Maybe / Will Not Attend).

CREATE TYPE "MeetingRegistrationStatus" AS ENUM ('ATTENDING', 'MAYBE', 'NOT_ATTENDING');

CREATE TABLE IF NOT EXISTS "MeetingRegistration" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "meetingDate" TIMESTAMP(3) NOT NULL,
    "response" "MeetingRegistrationStatus" NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MeetingRegistration_pkey" PRIMARY KEY ("id")
);

DO $$ BEGIN
  ALTER TABLE "MeetingRegistration" ADD CONSTRAINT "MeetingRegistration_chapterId_fkey"
    FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "MeetingRegistration" ADD CONSTRAINT "MeetingRegistration_memberId_fkey"
    FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "MeetingRegistration_memberId_meetingDate_key"
  ON "MeetingRegistration"("memberId", "meetingDate");
CREATE INDEX IF NOT EXISTS "MeetingRegistration_chapterId_meetingDate_idx"
  ON "MeetingRegistration"("chapterId", "meetingDate");
