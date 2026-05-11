-- ============================================================
-- R13 MR-G — Silver Sponsor A-F templateKey fix.
--
-- Switches the RoleSlideMapping.templateKey for the six Silver
-- Sponsor variant slides from `sponsor_video_sequence` to
-- `presenter_card` so they render with the same prominent
-- "one sponsor per slide" visual as Gold Sponsor / regular
-- Silver Sponsor instead of the multi-step video sequence
-- layout that was inadvertently applied earlier.
--
-- Targeted UPDATE only — NO new SlideDefinitions, NO new
-- RoleDefinitions, NO placement / displayOrder / section
-- changes, NO companion video changes. Pre-flight on local DB
-- (2026-05-09) confirmed all 6 rows currently sit at
-- `sponsor_video_sequence`.
--
-- Idempotent — the WHERE filter on the current templateKey
-- means re-running this migration converges on the same
-- final state.
--
-- ─── DOWN (manual rollback) ────────────────────────────────
-- UPDATE "RoleSlideMapping"
-- SET "templateKey" = 'sponsor_video_sequence'
-- WHERE "slideId" IN (
--   'slide_07a_silver_sponsor_a', 'slide_07b_silver_sponsor_b',
--   'slide_07c_silver_sponsor_c', 'slide_07d_silver_sponsor_d',
--   'slide_07e_silver_sponsor_e', 'slide_07f_silver_sponsor_f'
-- )
--   AND "templateKey" = 'presenter_card';
-- ============================================================

-- ─── UP ───────────────────────────────────────────────────
UPDATE "RoleSlideMapping"
SET "templateKey" = 'presenter_card'
WHERE "slideId" IN (
  'slide_07a_silver_sponsor_a', 'slide_07b_silver_sponsor_b',
  'slide_07c_silver_sponsor_c', 'slide_07d_silver_sponsor_d',
  'slide_07e_silver_sponsor_e', 'slide_07f_silver_sponsor_f'
)
  AND "templateKey" = 'sponsor_video_sequence';
