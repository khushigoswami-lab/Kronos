-- Round 6 C30+C31 — flip Visitor Host Lead (slide_14) + Mentor Coordinator
-- (slide_22) to sponsor_card template (dash + bottom-weighted layout).
--
-- The slideId column on RoleSlideMapping is GLOBALLY unique — a slide can
-- only be mapped to one role. Pre-flight expected lvh slug to own slide_14
-- but the prod row points to visitor-host-team; both slugs have Anuj
-- Anjaria assigned via ChapterDesignation, so the rendered slide is the
-- same person either way. Just bump the templateKey on whichever role
-- currently owns the mapping.
--
-- Idempotent: IS DISTINCT FROM guards re-runs.

-- Step 1: slide_14 (Visitor Host Lead) → sponsor_card
UPDATE "RoleSlideMapping"
SET "templateKey" = 'sponsor_card'
WHERE "slideId" = 'slide_14_visitor_host_lead'
  AND "templateKey" IS DISTINCT FROM 'sponsor_card';

-- Step 2: slide_22 (Mentor Coordinator) → sponsor_card
UPDATE "RoleSlideMapping"
SET "templateKey" = 'sponsor_card'
WHERE "slideId" = 'slide_22_mentor_coordinator'
  AND "templateKey" IS DISTINCT FROM 'sponsor_card';
