-- C7 correction (2026-05-03) — Add COMPANY_ONLY display mode.
--
-- Title Sponsor slides should show: title header + name + company + photo.
-- Category (e.g. "Gold Jeweller") must be suppressed; company must remain.
--
-- Previous migrations set RoleDefinition + RoleSlideMapping to MEMBER_NAME
-- which was too aggressive (also removed company). COMPANY_ONLY is the correct
-- mode: buildSlideData passes company but zeroes out category.
--
-- Step 1: extend the enum (ADD VALUE is idempotent in PG 9.1+; IF NOT EXISTS
-- guards against re-run errors on older versions).
ALTER TYPE "SlideDisplayMode" ADD VALUE IF NOT EXISTS 'COMPANY_ONLY';

-- Step 2: update RoleDefinition for Title Sponsor.
UPDATE "RoleDefinition"
SET "displayMode" = 'COMPANY_ONLY'::"SlideDisplayMode"
WHERE name = 'Title Sponsor'
  AND "displayMode" <> 'COMPANY_ONLY';

-- Step 3: update RoleSlideMapping for both title sponsor slides
-- (belt-and-suspenders; role level wins in designation-core.mjs but keep
-- mapping consistent so the UI displays the correct value).
UPDATE "RoleSlideMapping"
SET "displayMode" = 'COMPANY_ONLY'::"SlideDisplayMode"
WHERE "slideId" IN ('slide_05_title_sponsor', 'slide_25_title_sponsor_2')
  AND "displayMode" <> 'COMPANY_ONLY';
