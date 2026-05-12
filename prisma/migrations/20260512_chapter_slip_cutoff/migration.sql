-- R14 / MR-A: per-chapter slip-data cutoff. Anchors the worker's existing
-- T-1 evening anchor (currently hardcoded 21:30) to a chapter-configurable
-- (dayOffset, timeOfDay) pair. Default = -1 day, 21:30 chapter-local — matches
-- the pre-MR hardcoded behavior so all existing scheduler tests stay green.
--
-- DOWN (manual rollback only — not auto-applied):
--   ALTER TABLE "Chapter" DROP COLUMN "slipCutoffDayOffset";
--   ALTER TABLE "Chapter" DROP COLUMN "slipCutoffTimeOfDay";
ALTER TABLE "Chapter"
  ADD COLUMN "slipCutoffDayOffset" INTEGER NOT NULL DEFAULT -1,
  ADD COLUMN "slipCutoffTimeOfDay" TEXT NOT NULL DEFAULT '21:30';
