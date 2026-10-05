-- VP Announcement and One Plus carry member photos/names, so they become
-- role-linked DESIGNATION slides (previously DATA_DRIVEN, which cannot be linked
-- to a role). Same precedent as the Event Announcement conversion.
-- Idempotent: rows already DESIGNATION are untouched.
UPDATE "SlideDefinition" SET "slideType" = 'DESIGNATION'
WHERE "slideKey" IN ('slide_67_vp_announcement', 'slide_21c_one_plus') AND "slideType" <> 'DESIGNATION';
