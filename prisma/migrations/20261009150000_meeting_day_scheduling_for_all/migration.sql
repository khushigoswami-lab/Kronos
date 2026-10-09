-- DOWN: ALTER TABLE "BniFetchSchedule" ALTER COLUMN "useMeetingDayScheduling" SET DEFAULT false;
--       UPDATE "BniFetchSchedule" SET "useMeetingDayScheduling" = false;
ALTER TABLE "BniFetchSchedule" ALTER COLUMN "useMeetingDayScheduling" SET DEFAULT true;
UPDATE "BniFetchSchedule" SET "useMeetingDayScheduling" = true, "nextScheduledAt" = NULL;
