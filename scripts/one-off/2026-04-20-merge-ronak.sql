-- Apply manually after review. Change final ROLLBACK to COMMIT to take effect.
--
-- One-off merge: duplicate "Dr. Ronak Patel" member rows in prod.
--
-- SOURCE (INACTIVE, has real profile/scores): fc44fd81-842d-4af9-8c40-78c5f34a252f
--   - company=SattvaRig The Physio Clinic
--   - category=Health & Wellness > Physical Therapist > Physical Therapist
--   - MemberProfile with photo /uploads/members/dr-ronak-patel.jpg
--   - 7 MonthlyScore rows (real scores, AMBER/RED), 6 MONTHLY RawActivityData rows
--
-- TARGET (ACTIVE, shell row the system writes to going forward): 63b76177-a39c-4b16-83d8-f61d39ccd7ea
--   - company=TBD, category=TBD
--   - 6 zero/GREY MonthlyScore rows (shells), 2 RawActivityData rows (shell)
--   - no MemberProfile
--
-- NOTE: Member table has no `name` or `bniCategory` column (verified against prod schema).
-- Names come from firstName + lastName; the BNI category is stored in `category`.
--
-- Strategy:
--   1. Copy company/category onto TARGET.
--   2. Delete TARGET's shell MonthlyScore / RawActivityData / MemberProfile rows
--      (prevents UNIQUE(memberId, month) and UNIQUE(memberId, reportMonth, reportType) collisions).
--   3. Re-point SOURCE's FKs (MonthlyScore, RawActivityData, MemberProfile,
--      ChapterDesignation, ProfileSubmission, ProfileOtp) to TARGET.
--   4. Delete SOURCE Member row.
--
-- IMPORTANT: Deleting the SOURCE Member row BEFORE re-pointing FKs would cascade-destroy
-- the profile/scores we want to keep. Re-point first, delete last.

BEGIN;

-- ============================================================
-- VERIFY BEFORE: both rows and their related-row counts
-- ============================================================
\echo '--- VERIFY BEFORE ---'

SELECT
  m.id,
  m."firstName" || ' ' || m."lastName"                                    AS full_name,
  m.status,
  m.company,
  m.category,
  (SELECT COUNT(*) FROM "MemberProfile" mp WHERE mp."memberId" = m.id)    AS profile_count,
  (SELECT "memberPhotoUrl" FROM "MemberProfile" mp WHERE mp."memberId" = m.id) AS photo_url,
  (SELECT COUNT(*) FROM "MonthlyScore" ms WHERE ms."memberId" = m.id)     AS score_count,
  (SELECT COUNT(*) FROM "RawActivityData" r WHERE r."memberId" = m.id)    AS raw_count
FROM "Member" m
WHERE m.id IN (
  'fc44fd81-842d-4af9-8c40-78c5f34a252f',   -- SOURCE / INACTIVE
  '63b76177-a39c-4b16-83d8-f61d39ccd7ea'    -- TARGET / ACTIVE
)
ORDER BY m.status;

-- ============================================================
-- Step 1: copy company + category from SOURCE onto TARGET
-- ============================================================
\echo '--- STEP 1: copy company/category to TARGET ---'

UPDATE "Member" t
SET
  "company"  = s."company",
  "category" = s."category"
FROM "Member" s
WHERE t.id = '63b76177-a39c-4b16-83d8-f61d39ccd7ea'
  AND s.id = 'fc44fd81-842d-4af9-8c40-78c5f34a252f';

-- ============================================================
-- Step 2a: delete TARGET's shell MonthlyScore rows
-- (prevents UNIQUE(memberId, month) collision when re-pointing SOURCE)
-- ============================================================
\echo '--- STEP 2a: delete TARGET shell MonthlyScore rows ---'

DELETE FROM "MonthlyScore"
WHERE "memberId" = '63b76177-a39c-4b16-83d8-f61d39ccd7ea';

-- ============================================================
-- Step 2b: delete TARGET's shell RawActivityData rows
-- (prevents UNIQUE(memberId, reportMonth, reportType) collision)
-- ============================================================
\echo '--- STEP 2b: delete TARGET shell RawActivityData rows ---'

DELETE FROM "RawActivityData"
WHERE "memberId" = '63b76177-a39c-4b16-83d8-f61d39ccd7ea';

-- ============================================================
-- Step 2c: delete TARGET's MemberProfile if one exists
-- (prevents UNIQUE(memberId) collision)
-- ============================================================
\echo '--- STEP 2c: delete TARGET MemberProfile if present ---'

DELETE FROM "MemberProfile"
WHERE "memberId" = '63b76177-a39c-4b16-83d8-f61d39ccd7ea';

-- ============================================================
-- Step 3: re-point SOURCE's FK rows to TARGET
-- ============================================================
\echo '--- STEP 3a: re-point MonthlyScore ---'
UPDATE "MonthlyScore"
SET "memberId" = '63b76177-a39c-4b16-83d8-f61d39ccd7ea'
WHERE "memberId" = 'fc44fd81-842d-4af9-8c40-78c5f34a252f';

\echo '--- STEP 3b: re-point RawActivityData ---'
UPDATE "RawActivityData"
SET "memberId" = '63b76177-a39c-4b16-83d8-f61d39ccd7ea'
WHERE "memberId" = 'fc44fd81-842d-4af9-8c40-78c5f34a252f';

\echo '--- STEP 3c: re-point MemberProfile ---'
UPDATE "MemberProfile"
SET "memberId" = '63b76177-a39c-4b16-83d8-f61d39ccd7ea'
WHERE "memberId" = 'fc44fd81-842d-4af9-8c40-78c5f34a252f';

\echo '--- STEP 3d: re-point ChapterDesignation (safety, expected 0) ---'
UPDATE "ChapterDesignation"
SET "memberId" = '63b76177-a39c-4b16-83d8-f61d39ccd7ea'
WHERE "memberId" = 'fc44fd81-842d-4af9-8c40-78c5f34a252f';

\echo '--- STEP 3e: re-point ProfileSubmission (safety, expected 0) ---'
UPDATE "ProfileSubmission"
SET "memberId" = '63b76177-a39c-4b16-83d8-f61d39ccd7ea'
WHERE "memberId" = 'fc44fd81-842d-4af9-8c40-78c5f34a252f';

\echo '--- STEP 3f: re-point ProfileOtp (safety, expected 0) ---'
UPDATE "ProfileOtp"
SET "memberId" = '63b76177-a39c-4b16-83d8-f61d39ccd7ea'
WHERE "memberId" = 'fc44fd81-842d-4af9-8c40-78c5f34a252f';

-- ============================================================
-- Step 4: delete the SOURCE Member row
-- ============================================================
\echo '--- STEP 4: delete SOURCE Member row ---'

DELETE FROM "Member"
WHERE id = 'fc44fd81-842d-4af9-8c40-78c5f34a252f';

-- ============================================================
-- VERIFY AFTER: exactly one "Dr. Ronak Patel" row, with all data migrated
-- ============================================================
\echo '--- VERIFY AFTER ---'

SELECT
  m.id,
  m."firstName" || ' ' || m."lastName"                                    AS full_name,
  m.status,
  m.company,
  m.category,
  (SELECT COUNT(*) FROM "MemberProfile" mp WHERE mp."memberId" = m.id)    AS profile_count,
  (SELECT "memberPhotoUrl" FROM "MemberProfile" mp WHERE mp."memberId" = m.id) AS photo_url,
  (SELECT COUNT(*) FROM "MonthlyScore" ms WHERE ms."memberId" = m.id)     AS score_count,
  (SELECT COUNT(*) FROM "RawActivityData" r WHERE r."memberId" = m.id)    AS raw_count
FROM "Member" m
WHERE (m."firstName" || ' ' || m."lastName") = 'Dr. Ronak Patel'
ORDER BY m.status;

-- Dry-run guard: leave this as ROLLBACK for first execution.
-- After reviewing the verify-after output, change to COMMIT and re-run.
ROLLBACK;
