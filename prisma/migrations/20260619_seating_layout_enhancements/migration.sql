-- AddColumn memberCount to SeatingLayoutDefaults (additive, safe default)
ALTER TABLE "SeatingLayoutDefaults" ADD COLUMN "memberCount" INTEGER NOT NULL DEFAULT 106;

-- AddColumn columnCount to SeatingLayoutDefaults (additive, safe default)
ALTER TABLE "SeatingLayoutDefaults" ADD COLUMN "columnCount" INTEGER NOT NULL DEFAULT 4;

-- AddColumn showrunner2MemberId (nullable, no breaking change)
ALTER TABLE "SeatingLayoutDefaults" ADD COLUMN "showrunner2MemberId" TEXT;

-- AddColumn showrunner3MemberId (nullable, no breaking change)
ALTER TABLE "SeatingLayoutDefaults" ADD COLUMN "showrunner3MemberId" TEXT;

-- AddForeignKey showrunner2Member → Member (SetNull on member delete, mirrors slot 1)
ALTER TABLE "SeatingLayoutDefaults" ADD CONSTRAINT "SeatingLayoutDefaults_showrunner2MemberId_fkey"
    FOREIGN KEY ("showrunner2MemberId") REFERENCES "Member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey showrunner3Member → Member (SetNull on member delete, mirrors slot 1)
ALTER TABLE "SeatingLayoutDefaults" ADD CONSTRAINT "SeatingLayoutDefaults_showrunner3MemberId_fkey"
    FOREIGN KEY ("showrunner3MemberId") REFERENCES "Member"("id") ON DELETE SET NULL ON UPDATE CASCADE;
