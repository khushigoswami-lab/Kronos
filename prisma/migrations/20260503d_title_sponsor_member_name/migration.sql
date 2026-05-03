-- C7 (2026-05-03) — Title Sponsor slides should render name + photo only.
--
-- slide_05_title_sponsor and slide_25_title_sponsor_2 both have
-- RoleSlideMapping.displayMode = ROLE_TITLE which passes category + company
-- to Python's single_person template, triggering the top_weighted 4-row layout.
-- Switching to MEMBER_NAME suppresses both fields (Bug A fix in buildSlideData)
-- so the slides render as: slide title header + sponsor name + photo only.
--
-- Idempotent: WHERE displayMode <> 'MEMBER_NAME' makes re-runs no-op.

UPDATE "RoleSlideMapping"
SET "displayMode" = 'MEMBER_NAME'::"SlideDisplayMode"
WHERE "slideId" IN ('slide_05_title_sponsor', 'slide_25_title_sponsor_2')
  AND "displayMode" <> 'MEMBER_NAME';
