-- C7 correction (2026-05-03) — Set Title Sponsor to COMPANY_ONLY mode.
--
-- Runs after 20260503f which added the COMPANY_ONLY enum value.
-- Separate migration required: PostgreSQL forbids using a new enum value
-- in the same transaction that added it.
--
-- Idempotent: WHERE conditions make re-runs no-ops.

UPDATE "RoleDefinition"
SET "displayMode" = 'COMPANY_ONLY'::"SlideDisplayMode"
WHERE name = 'Title Sponsor'
  AND "displayMode" <> 'COMPANY_ONLY';

UPDATE "RoleSlideMapping"
SET "displayMode" = 'COMPANY_ONLY'::"SlideDisplayMode"
WHERE "slideId" IN ('slide_05_title_sponsor', 'slide_25_title_sponsor_2')
  AND "displayMode" <> 'COMPANY_ONLY';
