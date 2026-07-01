-- Add showrunner2 and showrunner3 to SeatingLayoutDefaults
ALTER TABLE "SeatingLayoutDefaults"
  ADD COLUMN "showrunner2MemberId" TEXT,
  ADD COLUMN "showrunner3MemberId" TEXT;

ALTER TABLE "SeatingLayoutDefaults"
  ADD CONSTRAINT "SeatingLayoutDefaults_showrunner2MemberId_fkey"
    FOREIGN KEY ("showrunner2MemberId") REFERENCES "Member"(id) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "SeatingLayoutDefaults_showrunner3MemberId_fkey"
    FOREIGN KEY ("showrunner3MemberId") REFERENCES "Member"(id) ON DELETE SET NULL ON UPDATE CASCADE;
