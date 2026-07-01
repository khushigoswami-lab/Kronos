-- Create SeatingPowerTeamMember table
CREATE TABLE "SeatingPowerTeamMember" (
  "id"        TEXT         NOT NULL DEFAULT gen_random_uuid()::text,
  "chapterId" TEXT         NOT NULL,
  "memberId"  TEXT         NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SeatingPowerTeamMember_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "SeatingPowerTeamMember"
  ADD CONSTRAINT "SeatingPowerTeamMember_chapterId_fkey"
    FOREIGN KEY ("chapterId") REFERENCES "Chapter"(id) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SeatingPowerTeamMember"
  ADD CONSTRAINT "SeatingPowerTeamMember_memberId_fkey"
    FOREIGN KEY ("memberId") REFERENCES "Member"(id) ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "SeatingPowerTeamMember_chapterId_memberId_key"
  ON "SeatingPowerTeamMember"("chapterId", "memberId");

CREATE INDEX "SeatingPowerTeamMember_chapterId_idx"
  ON "SeatingPowerTeamMember"("chapterId");
