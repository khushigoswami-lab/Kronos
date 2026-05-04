-- C22+C23+C24 (2026-05-05) — flip 5 role groups to sponsor_card template.
--
-- sponsor_card uses the bottom-weighted layout: photo left, configurable
-- subtitle text in BLACK top-right, red accent dash, member name in RED
-- bottom-right. Each affected role renders one member per slide.
--
-- CRITICAL: templateKey lives on RoleSlideMapping (not RoleDefinition).
--           displayMode lives on BOTH RoleDefinition and RoleSlideMapping —
--           RoleDefinition.displayMode is the authoritative source of truth
--           (designation-core.mjs resolves: role.displayMode || mapping.displayMode).
--           Both are updated here for consistency.
--
-- Idempotent: conditions guard against re-running.

-- ── Step 1: Update RoleSlideMapping.templateKey to 'sponsor_card' ────────────
-- Identifies rows via JOIN on RoleDefinition.slug. Uses slideId unique index
-- for efficient lookup. If a slug does not exist in this chapter's DB, the
-- WHERE matches 0 rows (safe no-op).

UPDATE "RoleSlideMapping" rsm
SET "templateKey" = 'sponsor_card'
FROM "RoleDefinition" rd
WHERE rsm."roleDefinitionId" = rd.id
  AND rd.slug IN (
    'president',
    'vice-president',
    'title-sponsor',
    'leadership-team',
    'leadership-team-st',
    'networking-education'
  )
  AND (rsm."templateKey" IS DISTINCT FROM 'sponsor_card');

-- ── Step 2: Update RoleSlideMapping.displayMode ───────────────────────────────
-- COMPANY_INFO for title-sponsor (shows company name as subtitle).
-- ROLE_TITLE for all others (shows role name as subtitle).

UPDATE "RoleSlideMapping" rsm
SET "displayMode" = 'COMPANY_INFO'::"SlideDisplayMode"
FROM "RoleDefinition" rd
WHERE rsm."roleDefinitionId" = rd.id
  AND rd.slug = 'title-sponsor'
  AND rsm."displayMode"::text IS DISTINCT FROM 'COMPANY_INFO';

UPDATE "RoleSlideMapping" rsm
SET "displayMode" = 'ROLE_TITLE'::"SlideDisplayMode"
FROM "RoleDefinition" rd
WHERE rsm."roleDefinitionId" = rd.id
  AND rd.slug IN (
    'president',
    'vice-president',
    'leadership-team',
    'leadership-team-st',
    'networking-education'
  )
  AND rsm."displayMode"::text IS DISTINCT FROM 'ROLE_TITLE';

-- ── Step 3: Update RoleDefinition.displayMode (authoritative source) ──────────

UPDATE "RoleDefinition"
SET "displayMode" = 'COMPANY_INFO'::"SlideDisplayMode",
    "updatedAt" = NOW()
WHERE slug = 'title-sponsor'
  AND "displayMode"::text IS DISTINCT FROM 'COMPANY_INFO';

UPDATE "RoleDefinition"
SET "displayMode" = 'ROLE_TITLE'::"SlideDisplayMode",
    "updatedAt" = NOW()
WHERE slug IN (
    'president',
    'vice-president',
    'leadership-team',
    'leadership-team-st',
    'networking-education'
  )
  AND "displayMode"::text IS DISTINCT FROM 'ROLE_TITLE';
