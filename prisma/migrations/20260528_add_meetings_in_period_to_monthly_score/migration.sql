-- R15 MR-A: Persist actual rolling-window meeting count on MonthlyScore so the
-- UI can convert per-week rates into absolute targets ("Give 3 more referrals")
-- using the real denominator instead of a hardcoded 26.
--
-- Column is nullable. Legacy rows stay NULL until the backfill script
-- (`scripts/backfill-meetings-in-period.ts`, run with `npx tsx`) runs. The UI
-- falls back to 26 via getEffectiveMeetingsInPeriod() when the value is null.
--
-- DOWN: ALTER TABLE "MonthlyScore" DROP COLUMN "meetingsInPeriod";
ALTER TABLE "MonthlyScore" ADD COLUMN "meetingsInPeriod" INTEGER;
