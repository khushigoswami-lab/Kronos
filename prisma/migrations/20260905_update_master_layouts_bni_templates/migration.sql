-- Migration: Align slide_03_success_story with single_person template
-- and ensure SlideDefinition and RoleSlideMapping point to single_person.

UPDATE "SlideDefinition"
SET "templateKey" = 'single_person'
WHERE "slideKey" = 'slide_03_success_story';

UPDATE "RoleSlideMapping"
SET "templateKey" = 'single_person'
WHERE "slideId" = 'slide_03_success_story';
