-- Round 5 bugfix N2 — clean up polluted stats[] arrays leaked from a
-- user-cloned VP-Report row (slide_54_tyfcb_stats__clone_1777381059140)
-- that copied a stale "Vice-President's Report" pseudo-stat into its
-- siblings via the slide-manager UI.
--
-- This migration is scoped to the Kronos chapter only (the only known
-- affected production row) and is idempotent: re-running performs a
-- delete-of-non-existent-row + a no-op stats reset on rows already
-- cleared. Both are safe.

-- 1. Delete the orphan clone row that was duplicating slide_54_tyfcb_stats
--    with bad stats[]. The clone has no role binding (RoleSlideMapping)
--    and was rendering with stale data. Confirmed in prod 2026-05-04.
DELETE FROM "SlideDefinition"
WHERE "chapterId" = '612ceca3-d861-473f-981e-45e24f249c9b'
  AND "slideKey" = 'slide_54_tyfcb_stats__clone_1777381059140';

-- 2. Clear polluted stats[] arrays on the 6 sibling stat rows that have
--    stale "Vice-President's Report" text. Each currently holds a single
--    pseudo-stat with the heading copied into the value field. Resetting
--    to [] removes the pollution without touching `value`/`title`/`label`,
--    which the rules-based generator overwrites every render anyway.
UPDATE "SlideDefinition"
SET config = jsonb_set(config, '{stats}', '[]'::jsonb)
WHERE "chapterId" = '612ceca3-d861-473f-981e-45e24f249c9b'
  AND "slideKey" IN (
    'slide_53_referral_stats',
    'slide_54_tyfcb_stats',
    'slide_55_avg_value_referral',
    'slide_56_avg_3month_referrals',
    'slide_57_total_visitors',
    'slide_58_referral_last_month'
  )
  AND config ? 'stats';
