-- ============================================================
-- Add nullable templateKey override column to RoleSlideMapping.
-- When null, the generator falls back to SLIDE_SPEC_MAP catalog
-- value (e.g. slide_11_leadership_team -> multi_person). When
-- set (e.g. "single_person"), this per-mapping value wins.
-- ============================================================
ALTER TABLE "RoleSlideMapping" ADD COLUMN "templateKey" TEXT;
