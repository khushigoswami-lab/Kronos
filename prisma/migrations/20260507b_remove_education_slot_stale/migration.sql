-- Round 6 C33 — purge slide_34_education_slot stale SlideDefinition row.
--
-- Background: 2026-04-20 consolidation merged slide_34 into
-- slide_35_networking_education and deleted slide_34's catalog entry from
-- meeting_config.py + ppt-slides.ts. The DB row was never removed, so
-- slide-numbering UI (which queries SlideDefinition directly) shows a
-- ghost entry that Python skips during render.
--
-- Idempotent: DELETE matching no rows on re-run.

DELETE FROM "RoleSlideMapping"
WHERE "slideId" = 'slide_34_education_slot';

DELETE FROM "SlideDefinition"
WHERE "slideKey" = 'slide_34_education_slot';
