-- R13 / MR-F — Switch announcement role mappings from multi_person to
-- single_person so the red brand accent line (now drawn by the Python
-- single_person template in BOTH layout branches as of MR-F) appears on
-- Success Story and Symposium Announcement designation slides.
--
-- VP Announcement is unaffected here because slide_67_vp_announcement
-- already declares templateKey: "single_person" in src/lib/ppt-slides.ts
-- (the catalog default). The Python change in MR-F is what gives VP
-- its red line going forward; no DB row needs flipping for VP.
--
-- Idempotency:
--   The UPDATE is filtered by RoleDefinition.name and the new value
--   ('single_person') is already what we want. Running this migration
--   twice is a no-op (the second run finds rows already at
--   'single_person' but the UPDATE just rewrites the same value — no
--   error, no schema change). Safe to re-apply.
--
-- Local DB caveat:
--   The dev sparse seed contains 12 RoleDefinitions (Announcement,
--   Event Announcement, Go Green Announcement, Silver Sponsor 1-3 + A-F)
--   but NEITHER 'Success Story' NOR 'Symposium Announcement'. This
--   migration therefore matches 0 rows locally — that is expected and
--   not an error. The migration is intended to land on prod, where the
--   Kronos chapter has the full role catalog.
--
-- Rollback / DOWN (apply by hand if needed):
--   UPDATE "RoleSlideMapping" SET "templateKey" = 'multi_person'
--   WHERE "roleDefinitionId" IN (
--     SELECT id FROM "RoleDefinition"
--     WHERE name IN ('Success Story', 'Symposium Announcement')
--   );

-- UP
UPDATE "RoleSlideMapping" SET "templateKey" = 'single_person'
WHERE "roleDefinitionId" IN (
  SELECT id FROM "RoleDefinition"
  WHERE name IN ('Success Story', 'Symposium Announcement')
);
