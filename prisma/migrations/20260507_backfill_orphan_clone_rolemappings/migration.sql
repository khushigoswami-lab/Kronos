-- Round 5 bugfix N7 — backfill RoleSlideMapping for pre-existing orphan
-- clone SlideDefinitions in the Kronos chapter.
--
-- Background: the slide-clone API (POST /api/chapters/:chapterId/slide-
-- definitions/:slideId/clone) was missing RoleSlideMapping replication
-- until Round 5 N2 (MR !162). Clones created before that fix render as
-- generic "Announcement / No Photo" placeholders because the renderer
-- can't find a role binding for the clone's slideKey, falls through to
-- single_person template defaults, and slide-numbering skips them.
--
-- N2 fixed FUTURE clones. This migration retroactively applies the same
-- replication for the 6 historical orphan DESIGNATION clones already in
-- Kronos prod (verified 2026-05-07). It's chapter-scoped — the orphans
-- are a known, finite set in a single chapter — and idempotent via
-- WHERE NOT EXISTS so re-running is a safe no-op.
--
-- Approach: for each orphan SlideDefinition matching pattern
-- '%__clone_<digits>$' that lacks a RoleSlideMapping AND whose parent
-- slideKey HAS a RoleSlideMapping, create a sibling RoleSlideMapping
-- carrying parent's roleDefinitionId, templateKey, displayMode, and
-- displayOrder (mirroring the N2 clone-API logic exactly).
--
-- Out of scope: orphans whose parent has NO RoleSlideMapping (DATA_DRIVEN
-- or RULES_BASED slide types — e.g. slide_51_welcome_visitors clones).
-- These don't need a role binding to render; the join below naturally
-- excludes them via INNER JOIN on parent_rsm.
--
-- Note: RoleSlideMapping.slideId stores the SlideDefinition's *slideKey*
-- (not its primary-key id). See src/lib/slide-numbering.ts and the
-- DESIGNATION generator. RoleSlideMapping.slideId is @unique, so the
-- WHERE NOT EXISTS guard on rsm.slideId is the de-duplication key.

INSERT INTO "RoleSlideMapping" (
  id,
  "roleDefinitionId",
  "slideId",
  "templateKey",
  "displayMode",
  "displayOrder",
  "createdAt"
)
SELECT
  gen_random_uuid()::text,
  parent_rsm."roleDefinitionId",
  orphan."slideKey",
  parent_rsm."templateKey",
  parent_rsm."displayMode",
  parent_rsm."displayOrder",
  NOW()
FROM "SlideDefinition" orphan
JOIN "RoleSlideMapping" parent_rsm
  ON parent_rsm."slideId" = regexp_replace(orphan."slideKey", '__clone_[0-9]+$', '')
WHERE orphan."chapterId" = '612ceca3-d861-473f-981e-45e24f249c9b'
  AND orphan."isCustom" = true
  AND orphan."slideKey" ~ '__clone_[0-9]+$'
  AND NOT EXISTS (
    SELECT 1 FROM "RoleSlideMapping" rsm
    WHERE rsm."slideId" = orphan."slideKey"
  );
