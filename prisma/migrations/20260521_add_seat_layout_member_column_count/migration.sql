-- AddColumn memberCount and columnCount to SeatingLayoutDefaults
ALTER TABLE "SeatingLayoutDefaults" ADD COLUMN "memberCount" INTEGER NOT NULL DEFAULT 106;
ALTER TABLE "SeatingLayoutDefaults" ADD COLUMN "columnCount" INTEGER NOT NULL DEFAULT 4;
