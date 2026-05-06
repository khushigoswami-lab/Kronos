-- Round 9 C42-C49 — Re-flatten SlideDefinition.displayOrder so each section
-- forms a contiguous block in canonical order. Idempotent: re-running on a
-- section-clean DB is a no-op.
--
-- Canonical section order matches src/lib/ppt-slides.ts SLIDE_SECTIONS.
-- Orphan sections (rows whose `section` is not in this list) are placed
-- AFTER all canonical sections, sorted alphabetically.
--
-- Strategy (avoids the negative-park sign-flip ordering trap):
--   1. Park every row at its current displayOrder - 1000000 to free up the
--      target range without violating any future unique constraints.
--      The park value preserves the ORIGINAL relative order as a stable
--      tiebreaker (negative-but-monotonically-increasing).
--   2. Compute the new displayOrder via a CTE using
--      ROW_NUMBER() OVER (ORDER BY canonical_index, original_displayOrder)
--      so the canonical section index is the primary key and the original
--      within-section order is the tiebreaker.
--
-- Note: SlideDefinition has no UNIQUE constraint on displayOrder today
-- (only @@unique([chapterId, slideKey])), so the park step is technically
-- not required for safety. We park anyway as defense-in-depth in case a
-- future migration adds such a constraint.

DO $$
DECLARE
  canonical TEXT[] := ARRAY[
    'Opening', 'Announcements & Sponsors', 'Leadership Team',
    'Clubs & Recognition', 'Extended LT', 'Mentors', 'Sponsor Break',
    'Stats & Education', 'Champions', 'Closing', 'Weekly Presentation',
    'Post-Weekly', 'VP Report', 'ST Report', 'Speaker Rotation',
    'Referrals & Testimonials', 'Reports & Closing', 'ST Report Details',
    'Weekly Stats', 'Announcements', 'Final Closing', 'Templates'
  ];
  ch RECORD;
  is_clean BOOLEAN;
  rn_count INTEGER;
BEGIN
  FOR ch IN SELECT id, slug FROM "Chapter" LOOP
    -- Idempotency check: any pair (a, b) where a's section ranks AFTER b's
    -- in canonical but a.displayOrder < b.displayOrder means the chapter
    -- still has interleaved sections. Restrict the check to canonical
    -- sections only — orphan ordering is alphabetical and recovered every
    -- time we run, so we don't gate the migration on it.
    SELECT NOT EXISTS (
      SELECT 1
      FROM "SlideDefinition" a
      JOIN "SlideDefinition" b ON a."chapterId" = b."chapterId"
      WHERE a."chapterId" = ch.id
        AND a.section <> b.section
        AND a."displayOrder" < b."displayOrder"
        AND array_position(canonical, a.section) > array_position(canonical, b.section)
        AND a.section = ANY(canonical)
        AND b.section = ANY(canonical)
    ) INTO is_clean;

    IF is_clean THEN
      RAISE NOTICE 'Round 9 chapter %: already section-clean — skipping', ch.slug;
      CONTINUE;
    END IF;

    -- Per-chapter EXCEPTION block. A failure on a single chapter (e.g.
    -- trigger error, lock timeout) RAISE NOTICE's and continues to the
    -- next chapter rather than aborting the whole migration. Negative
    -- displayOrder rows from a partially-applied chapter remain
    -- detectable post-migration via WHERE displayOrder < 0.
    BEGIN
      -- Step 1: park every row at displayOrder - 1000000. We pick a constant
      -- offset (not row-id-derived) because (a) there is no UNIQUE on
      -- displayOrder so we don't need uniqueness here, and (b) preserving
      -- the original relative ordering as a tiebreaker is what we WANT —
      -- ties broken by original displayOrder give us natural within-section
      -- ordering in step 2.
      UPDATE "SlideDefinition"
         SET "displayOrder" = "displayOrder" - 1000000
       WHERE "chapterId" = ch.id;

      -- Step 2: assign new displayOrder via CTE. Canonical section index is
      -- primary; within-section the original (parked) displayOrder is the
      -- tiebreaker. Orphan sections sort by section name alphabetically and
      -- come after canonical sections (CASE returns 999 for them).
      WITH ordered AS (
        SELECT
          id,
          ROW_NUMBER() OVER (
            ORDER BY
              CASE
                WHEN array_position(canonical, section) IS NULL THEN 999
                ELSE array_position(canonical, section)
              END,
              section,                         -- alphabetical within orphan group
              ("displayOrder" + 1000000)       -- restored original order tiebreaker
          ) AS new_order
        FROM "SlideDefinition"
        WHERE "chapterId" = ch.id
      )
      UPDATE "SlideDefinition" sd
         SET "displayOrder" = o.new_order,
             "updatedAt" = NOW()
        FROM ordered o
       WHERE sd.id = o.id;

      GET DIAGNOSTICS rn_count = ROW_COUNT;
      RAISE NOTICE 'Round 9 chapter %: re-flattened % rows', ch.slug, rn_count;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Round 9 chapter %: re-flatten FAILED (%) — skipping; rows may remain at parked displayOrder < 0', ch.slug, SQLERRM;
    END;
  END LOOP;
END $$;
