-- ============================================
-- MIGRATION: Add Google Maps link columns to MemberProfile
--
-- Two optional TEXT fields so members can paste a Google Maps link for their
-- office and residence (or use browser geolocation). Stored verbatim — the
-- frontend parses for display but doesn't depend on Google's URL format.
--
-- All statements are idempotent.
-- ============================================

DO $$ BEGIN ALTER TABLE "MemberProfile" ADD COLUMN "officeMapsLink"    TEXT; EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "MemberProfile" ADD COLUMN "residenceMapsLink" TEXT; EXCEPTION WHEN duplicate_column THEN NULL; END $$;
