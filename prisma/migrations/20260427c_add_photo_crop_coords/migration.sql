-- ============================================
-- MIGRATION: Add photo crop positioning columns to MemberProfile
--
-- Three new optional columns drive the PhotoPositioner drag-to-pan + zoom
-- control on the public profile form, and the matching srcRect crop in the
-- PPT renderer:
--   photoCropX     0..1  fraction of source image X at the frame center
--   photoCropY     0..1  fraction of source image Y at the frame center
--   photoCropZoom  1..5  1.0 = fit-cover; >1 = zoomed in
--
-- All three default to NULL, which means "use the legacy default crop"
-- (centered, fit-cover) — render output is byte-identical to before for
-- existing rows.
--
-- Statements idempotent (re-running on prod or fresh dev is a no-op). Pattern
-- mirrors prisma/migrations/20260417b_sync_member_profile_schema/migration.sql.
-- ============================================

DO $$ BEGIN ALTER TABLE "MemberProfile" ADD COLUMN "photoCropX" DOUBLE PRECISION; EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "MemberProfile" ADD COLUMN "photoCropY" DOUBLE PRECISION; EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "MemberProfile" ADD COLUMN "photoCropZoom" DOUBLE PRECISION; EXCEPTION WHEN duplicate_column THEN NULL; END $$;
