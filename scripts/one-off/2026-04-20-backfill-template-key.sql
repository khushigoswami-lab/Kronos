-- Backfill: give every existing RoleSlideMapping a templateKey derived from
-- the current catalog, so the catalog-fallback removal in the next commit
-- doesn't leave any DESIGNATION slide without a template.
-- Apply manually: change ROLLBACK → COMMIT after review.
--
-- Apply order:
--   1. Run this SQL on prod (flip ROLLBACK → COMMIT).
--   2. Deploy commit 2 (catalog removal) + UI picker.
--   3. From now on, all RoleSlideMapping inserts MUST supply templateKey
--      (DESIGNATION slides have no catalog fallback anymore).
BEGIN;

\echo '--- BEFORE: mappings with null templateKey ---'
SELECT COUNT(*) AS null_count FROM "RoleSlideMapping" WHERE "templateKey" IS NULL;

-- Source of truth: src/lib/ppt-slides.ts (type="DESIGNATION" entries).
-- Every UPDATE targets the catalog templateKey for the corresponding slideId.
UPDATE "RoleSlideMapping" SET "templateKey" = 'multi_person'    WHERE "templateKey" IS NULL AND "slideId" = 'slide_03_success_story';
UPDATE "RoleSlideMapping" SET "templateKey" = 'single_person'   WHERE "templateKey" IS NULL AND "slideId" = 'slide_04_president_announcement_1';
UPDATE "RoleSlideMapping" SET "templateKey" = 'single_person'   WHERE "templateKey" IS NULL AND "slideId" = 'slide_05_title_sponsor';
UPDATE "RoleSlideMapping" SET "templateKey" = 'multi_person'    WHERE "templateKey" IS NULL AND "slideId" = 'slide_06_gold_sponsor';
UPDATE "RoleSlideMapping" SET "templateKey" = 'multi_person'    WHERE "templateKey" IS NULL AND "slideId" = 'slide_07_silver_sponsors';
UPDATE "RoleSlideMapping" SET "templateKey" = 'multi_person'    WHERE "templateKey" IS NULL AND "slideId" = 'slide_08_chapter_partners';
UPDATE "RoleSlideMapping" SET "templateKey" = 'multi_person'    WHERE "templateKey" IS NULL AND "slideId" = 'slide_09_visitor_gifting_partners';
UPDATE "RoleSlideMapping" SET "templateKey" = 'single_person'   WHERE "templateKey" IS NULL AND "slideId" = 'slide_10_president_announcement_2';
UPDATE "RoleSlideMapping" SET "templateKey" = 'multi_person'    WHERE "templateKey" IS NULL AND "slideId" = 'slide_11_leadership_team';
UPDATE "RoleSlideMapping" SET "templateKey" = 'multi_person'    WHERE "templateKey" IS NULL AND "slideId" = 'slide_12_membership_committee';
UPDATE "RoleSlideMapping" SET "templateKey" = 'multi_person'    WHERE "templateKey" IS NULL AND "slideId" = 'slide_13_leadership_team_2';
UPDATE "RoleSlideMapping" SET "templateKey" = 'multi_person'    WHERE "templateKey" IS NULL AND "slideId" = 'slide_14_visitor_host_lead';
UPDATE "RoleSlideMapping" SET "templateKey" = 'multi_person'    WHERE "templateKey" IS NULL AND "slideId" = 'slide_15_visitor_host_members';
UPDATE "RoleSlideMapping" SET "templateKey" = 'single_person'   WHERE "templateKey" IS NULL AND "slideId" = 'slide_16_president_announcement_3';
UPDATE "RoleSlideMapping" SET "templateKey" = 'multi_person'    WHERE "templateKey" IS NULL AND "slideId" = 'slide_17_extended_lt';
UPDATE "RoleSlideMapping" SET "templateKey" = 'single_person'   WHERE "templateKey" IS NULL AND "slideId" = 'slide_17b_notable_networker';
UPDATE "RoleSlideMapping" SET "templateKey" = 'multi_person'    WHERE "templateKey" IS NULL AND "slideId" = 'slide_22_mentor_coordinator';
UPDATE "RoleSlideMapping" SET "templateKey" = 'multi_person'    WHERE "templateKey" IS NULL AND "slideId" = 'slide_23_mentors';
UPDATE "RoleSlideMapping" SET "templateKey" = 'single_person'   WHERE "templateKey" IS NULL AND "slideId" = 'slide_24_president_announcement_4';
UPDATE "RoleSlideMapping" SET "templateKey" = 'single_person'   WHERE "templateKey" IS NULL AND "slideId" = 'slide_25_title_sponsor_2';
UPDATE "RoleSlideMapping" SET "templateKey" = 'single_person'   WHERE "templateKey" IS NULL AND "slideId" = 'slide_27_president_announcement_5';
UPDATE "RoleSlideMapping" SET "templateKey" = 'single_person'   WHERE "templateKey" IS NULL AND "slideId" = 'slide_35_networking_education';
UPDATE "RoleSlideMapping" SET "templateKey" = 'single_person'   WHERE "templateKey" IS NULL AND "slideId" = 'slide_36_president_announcement_6';
UPDATE "RoleSlideMapping" SET "templateKey" = 'single_person'   WHERE "templateKey" IS NULL AND "slideId" = 'slide_38_president_announcement_7';
UPDATE "RoleSlideMapping" SET "templateKey" = 'multi_person'    WHERE "templateKey" IS NULL AND "slideId" = 'slide_39_gold_sponsor_2';
UPDATE "RoleSlideMapping" SET "templateKey" = 'single_person'   WHERE "templateKey" IS NULL AND "slideId" = 'slide_41_president_announcement_8';
UPDATE "RoleSlideMapping" SET "templateKey" = 'single_person'   WHERE "templateKey" IS NULL AND "slideId" = 'slide_48_president_announcement_9';
UPDATE "RoleSlideMapping" SET "templateKey" = 'multi_person'    WHERE "templateKey" IS NULL AND "slideId" = 'slide_49_silver_sponsor_announce';
UPDATE "RoleSlideMapping" SET "templateKey" = 'presenter_card'  WHERE "templateKey" IS NULL AND "slideId" = 'slide_62_feature_presentor_1';
UPDATE "RoleSlideMapping" SET "templateKey" = 'presenter_card'  WHERE "templateKey" IS NULL AND "slideId" = 'slide_62c_feature_presentor_2';
UPDATE "RoleSlideMapping" SET "templateKey" = 'presenter_card'  WHERE "templateKey" IS NULL AND "slideId" = 'slide_63_launchpad';
UPDATE "RoleSlideMapping" SET "templateKey" = 'single_person'   WHERE "templateKey" IS NULL AND "slideId" = 'slide_64_president_announcement_10';
UPDATE "RoleSlideMapping" SET "templateKey" = 'single_person'   WHERE "templateKey" IS NULL AND "slideId" = 'slide_68_president_announcement_11';
UPDATE "RoleSlideMapping" SET "templateKey" = 'title_only'      WHERE "templateKey" IS NULL AND "slideId" = 'slide_70_st_report_2';
UPDATE "RoleSlideMapping" SET "templateKey" = 'single_person'   WHERE "templateKey" IS NULL AND "slideId" = 'slide_75_president_announcement_12';
UPDATE "RoleSlideMapping" SET "templateKey" = 'multi_person'    WHERE "templateKey" IS NULL AND "slideId" = 'slide_76_training_announcement';
UPDATE "RoleSlideMapping" SET "templateKey" = 'multi_person'    WHERE "templateKey" IS NULL AND "slideId" = 'slide_80_symposium_announcement';
UPDATE "RoleSlideMapping" SET "templateKey" = 'single_person'   WHERE "templateKey" IS NULL AND "slideId" = 'slide_81_st_announcement';
UPDATE "RoleSlideMapping" SET "templateKey" = 'single_person'   WHERE "templateKey" IS NULL AND "slideId" = 'slide_91_president_announcement_13';

\echo '--- AFTER: remaining mappings with null templateKey (should be 0) ---'
SELECT COUNT(*) AS null_count_after FROM "RoleSlideMapping" WHERE "templateKey" IS NULL;

\echo '--- AFTER: all mappings with slideId + templateKey ---'
SELECT "slideId", "templateKey" FROM "RoleSlideMapping" ORDER BY "slideId";

\echo '--- AFTER: any mapping whose slideId is not covered by an UPDATE above (null means orphan) ---'
SELECT "slideId" FROM "RoleSlideMapping" WHERE "templateKey" IS NULL;

ROLLBACK;  -- DRY RUN — flip to COMMIT after review
