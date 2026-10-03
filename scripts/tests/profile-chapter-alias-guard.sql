-- PostgreSQL 15 regression test: ProfileConsolidationChapterLink guard assertions
-- Run by Root on EMPTY disposable fixture after minimal User/Chapter tables and migration.

-- 1. Seed synthetic actors
INSERT INTO "User" ("id", "role", "status", "activationPending") VALUES
  ('usr_admin_active',   'SUPER_ADMIN',   'ACTIVE',   false),
  ('usr_admin_inactive', 'SUPER_ADMIN',   'INACTIVE', false),
  ('usr_admin_pending',  'SUPER_ADMIN',   'ACTIVE',   true),
  ('usr_regular_active', 'CHAPTER_ADMIN', 'ACTIVE',   false);

-- 2. Seed four synthetic chapters
INSERT INTO "Chapter" ("id", "slug", "status") VALUES
  ('ch_source',   'synth-source',   'ACTIVE'),
  ('ch_canon',    'synth-canon',    'ACTIVE'),
  ('ch_inactive', 'synth-inactive', 'INACTIVE'),
  ('ch_tertiary', 'synth-tertiary', 'ACTIVE');

-- 3. Assertion: Valid mapping (98/89/9) persisted and counts/source retained
-- Direct INSERT exercises schema existence (fails with RED on missing table)
-- and verifies createdAt default column behavior when omitted.
INSERT INTO "ProfileConsolidationChapterLink" (
  "id", "sourceChapterId", "canonicalChapterId", "evidenceManifestSha256",
  "identityMethod", "sourceMemberCount", "matchedMemberCount", "unmatchedMemberCount",
  "createdByUserId"
) VALUES (
  'link_primary', 'ch_source', 'ch_canon',
  'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  'EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION', 98, 89, 9, 'usr_admin_active'
);

DO $$
DECLARE v_rec RECORD;
BEGIN
  SELECT * INTO v_rec FROM "ProfileConsolidationChapterLink" WHERE "id" = 'link_primary';
  IF v_rec.id IS NULL OR v_rec."sourceChapterId" <> 'ch_source' OR v_rec."canonicalChapterId" <> 'ch_canon'
     OR v_rec."sourceMemberCount" <> 98 OR v_rec."matchedMemberCount" <> 89 OR v_rec."unmatchedMemberCount" <> 9
     OR v_rec."createdAt" IS NULL THEN
    RAISE EXCEPTION 'FAIL: valid primary link content mismatch';
  END IF;
END $$;

-- 4. Assertion: Reject malformed digest (uppercase)
DO $$
DECLARE v_caught BOOLEAN := FALSE;
BEGIN
  BEGIN
    INSERT INTO "ProfileConsolidationChapterLink" ("id","sourceChapterId","canonicalChapterId","evidenceManifestSha256","identityMethod","sourceMemberCount","matchedMemberCount","unmatchedMemberCount","createdByUserId")
    VALUES ('link_err_sha_upper','ch_tertiary','ch_canon','E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855','EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION',10,8,2,'usr_admin_active');
  EXCEPTION WHEN SQLSTATE '23514' OR SQLSTATE 'P0001' THEN v_caught := TRUE;
  END;
  IF NOT v_caught THEN RAISE EXCEPTION 'FAIL: uppercase digest'; END IF;
END $$;

-- 5. Assertion: Reject malformed digest (short)
DO $$
DECLARE v_caught BOOLEAN := FALSE;
BEGIN
  BEGIN
    INSERT INTO "ProfileConsolidationChapterLink" ("id","sourceChapterId","canonicalChapterId","evidenceManifestSha256","identityMethod","sourceMemberCount","matchedMemberCount","unmatchedMemberCount","createdByUserId")
    VALUES ('link_err_sha_short','ch_tertiary','ch_canon','e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b85','EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION',10,8,2,'usr_admin_active');
  EXCEPTION WHEN SQLSTATE '23514' OR SQLSTATE 'P0001' THEN v_caught := TRUE;
  END;
  IF NOT v_caught THEN RAISE EXCEPTION 'FAIL: short digest'; END IF;
END $$;

-- 6. Assertion: Reject malformed identity method
DO $$
DECLARE v_caught BOOLEAN := FALSE;
BEGIN
  BEGIN
    INSERT INTO "ProfileConsolidationChapterLink" ("id","sourceChapterId","canonicalChapterId","evidenceManifestSha256","identityMethod","sourceMemberCount","matchedMemberCount","unmatchedMemberCount","createdByUserId")
    VALUES ('link_err_method','ch_tertiary','ch_canon','e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','EXACT_DUAL_UNIQUE',10,8,2,'usr_admin_active');
  EXCEPTION WHEN SQLSTATE '23514' OR SQLSTATE 'P0001' THEN v_caught := TRUE;
  END;
  IF NOT v_caught THEN RAISE EXCEPTION 'FAIL: invalid method'; END IF;
END $$;

-- 7. Assertion: Reject count sum mismatch (sourceMemberCount <> matched + unmatched)
DO $$
DECLARE v_caught BOOLEAN := FALSE;
BEGIN
  BEGIN
    INSERT INTO "ProfileConsolidationChapterLink" ("id","sourceChapterId","canonicalChapterId","evidenceManifestSha256","identityMethod","sourceMemberCount","matchedMemberCount","unmatchedMemberCount","createdByUserId")
    VALUES ('link_err_countsum','ch_tertiary','ch_canon','e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION',100,89,9,'usr_admin_active');
  EXCEPTION WHEN SQLSTATE '23514' OR SQLSTATE 'P0001' THEN v_caught := TRUE;
  END;
  IF NOT v_caught THEN RAISE EXCEPTION 'FAIL: countsum mismatch'; END IF;
END $$;

-- 8. Assertion: Reject negative count values
DO $$
DECLARE v_caught BOOLEAN := FALSE;
BEGIN
  BEGIN
    INSERT INTO "ProfileConsolidationChapterLink" ("id","sourceChapterId","canonicalChapterId","evidenceManifestSha256","identityMethod","sourceMemberCount","matchedMemberCount","unmatchedMemberCount","createdByUserId")
    VALUES ('link_err_negative','ch_tertiary','ch_canon','e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION',10,15,-5,'usr_admin_active');
  EXCEPTION WHEN SQLSTATE '23514' OR SQLSTATE 'P0001' THEN v_caught := TRUE;
  END;
  IF NOT v_caught THEN RAISE EXCEPTION 'FAIL: negative count'; END IF;
END $$;

-- 9. Assertion: Reject self-link (sourceChapterId = canonicalChapterId)
DO $$
DECLARE v_caught BOOLEAN := FALSE;
BEGIN
  BEGIN
    INSERT INTO "ProfileConsolidationChapterLink" ("id","sourceChapterId","canonicalChapterId","evidenceManifestSha256","identityMethod","sourceMemberCount","matchedMemberCount","unmatchedMemberCount","createdByUserId")
    VALUES ('link_err_self','ch_tertiary','ch_tertiary','e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION',10,8,2,'usr_admin_active');
  EXCEPTION WHEN SQLSTATE '23514' OR SQLSTATE 'P0001' THEN v_caught := TRUE;
  END;
  IF NOT v_caught THEN RAISE EXCEPTION 'FAIL: self-link'; END IF;
END $$;

-- 10. Assertion: Reject inactive target chapter
DO $$
DECLARE v_caught BOOLEAN := FALSE;
BEGIN
  BEGIN
    INSERT INTO "ProfileConsolidationChapterLink" ("id","sourceChapterId","canonicalChapterId","evidenceManifestSha256","identityMethod","sourceMemberCount","matchedMemberCount","unmatchedMemberCount","createdByUserId")
    VALUES ('link_err_inact_tgt','ch_tertiary','ch_inactive','e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION',10,8,2,'usr_admin_active');
  EXCEPTION WHEN SQLSTATE 'P0001' OR SQLSTATE '23514' THEN v_caught := TRUE;
  END;
  IF NOT v_caught THEN RAISE EXCEPTION 'FAIL: inactive target'; END IF;
END $$;

-- 11. Assertion: Reject missing foreign chapter
DO $$
DECLARE v_caught BOOLEAN := FALSE;
BEGIN
  BEGIN
    INSERT INTO "ProfileConsolidationChapterLink" ("id","sourceChapterId","canonicalChapterId","evidenceManifestSha256","identityMethod","sourceMemberCount","matchedMemberCount","unmatchedMemberCount","createdByUserId")
    VALUES ('link_err_foreign_ch','ch_tertiary','ch_nonexistent','e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION',10,8,2,'usr_admin_active');
  EXCEPTION WHEN SQLSTATE '23503' OR SQLSTATE 'P0001' THEN v_caught := TRUE;
  END;
  IF NOT v_caught THEN RAISE EXCEPTION 'FAIL: missing foreign chapter'; END IF;
END $$;

-- 12. Assertion: Reject inactive actor
DO $$
DECLARE v_caught BOOLEAN := FALSE;
BEGIN
  BEGIN
    INSERT INTO "ProfileConsolidationChapterLink" ("id","sourceChapterId","canonicalChapterId","evidenceManifestSha256","identityMethod","sourceMemberCount","matchedMemberCount","unmatchedMemberCount","createdByUserId")
    VALUES ('link_err_inact_act','ch_tertiary','ch_canon','e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION',10,8,2,'usr_admin_inactive');
  EXCEPTION WHEN SQLSTATE 'P0001' OR SQLSTATE '23503' OR SQLSTATE '23514' THEN v_caught := TRUE;
  END;
  IF NOT v_caught THEN RAISE EXCEPTION 'FAIL: inactive actor'; END IF;
END $$;

-- 13. Assertion: Reject pending actor
DO $$
DECLARE v_caught BOOLEAN := FALSE;
BEGIN
  BEGIN
    INSERT INTO "ProfileConsolidationChapterLink" ("id","sourceChapterId","canonicalChapterId","evidenceManifestSha256","identityMethod","sourceMemberCount","matchedMemberCount","unmatchedMemberCount","createdByUserId")
    VALUES ('link_err_pend_act','ch_tertiary','ch_canon','e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION',10,8,2,'usr_admin_pending');
  EXCEPTION WHEN SQLSTATE 'P0001' OR SQLSTATE '23503' OR SQLSTATE '23514' THEN v_caught := TRUE;
  END;
  IF NOT v_caught THEN RAISE EXCEPTION 'FAIL: pending actor'; END IF;
END $$;

-- 14. Assertion: Reject regular (non-SUPER_ADMIN) actor
DO $$
DECLARE v_caught BOOLEAN := FALSE;
BEGIN
  BEGIN
    INSERT INTO "ProfileConsolidationChapterLink" ("id","sourceChapterId","canonicalChapterId","evidenceManifestSha256","identityMethod","sourceMemberCount","matchedMemberCount","unmatchedMemberCount","createdByUserId")
    VALUES ('link_err_reg_act','ch_tertiary','ch_canon','e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION',10,8,2,'usr_regular_active');
  EXCEPTION WHEN SQLSTATE 'P0001' OR SQLSTATE '23503' OR SQLSTATE '23514' THEN v_caught := TRUE;
  END;
  IF NOT v_caught THEN RAISE EXCEPTION 'FAIL: regular actor'; END IF;
END $$;

-- 15. Assertion: Reject UPDATE (immutability)
DO $$
DECLARE v_caught BOOLEAN := FALSE;
BEGIN
  BEGIN
    UPDATE "ProfileConsolidationChapterLink" SET "sourceMemberCount" = 99 WHERE "id" = 'link_primary';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN v_caught := TRUE;
  END;
  IF NOT v_caught THEN RAISE EXCEPTION 'FAIL: UPDATE immutable link'; END IF;
END $$;

-- 16. Assertion: Reject DELETE (immutability)
DO $$
DECLARE v_caught BOOLEAN := FALSE;
BEGIN
  BEGIN
    DELETE FROM "ProfileConsolidationChapterLink" WHERE "id" = 'link_primary';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN v_caught := TRUE;
  END;
  IF NOT v_caught THEN RAISE EXCEPTION 'FAIL: DELETE immutable link'; END IF;
END $$;

-- 17. Assertion: Reject duplicate source chapter
DO $$
DECLARE v_caught BOOLEAN := FALSE;
BEGIN
  BEGIN
    INSERT INTO "ProfileConsolidationChapterLink" ("id","sourceChapterId","canonicalChapterId","evidenceManifestSha256","identityMethod","sourceMemberCount","matchedMemberCount","unmatchedMemberCount","createdByUserId")
    VALUES ('link_err_dup_src','ch_source','ch_tertiary','e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION',10,8,2,'usr_admin_active');
  EXCEPTION WHEN SQLSTATE '23505' OR SQLSTATE 'P0001' THEN v_caught := TRUE;
  END;
  IF NOT v_caught THEN RAISE EXCEPTION 'FAIL: duplicate source'; END IF;
END $$;

-- 18. Assertion: Reject reverse link (B -> A when A -> B exists)
DO $$
DECLARE v_caught BOOLEAN := FALSE;
BEGIN
  BEGIN
    INSERT INTO "ProfileConsolidationChapterLink" ("id","sourceChapterId","canonicalChapterId","evidenceManifestSha256","identityMethod","sourceMemberCount","matchedMemberCount","unmatchedMemberCount","createdByUserId")
    VALUES ('link_err_reverse','ch_canon','ch_source','e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION',10,8,2,'usr_admin_active');
  EXCEPTION WHEN SQLSTATE 'P0001' OR SQLSTATE '23505' OR SQLSTATE '23514' THEN v_caught := TRUE;
  END;
  IF NOT v_caught THEN RAISE EXCEPTION 'FAIL: reverse link'; END IF;
END $$;

-- 19. Assertion: Reject chain forward (B -> C where canonical B is made a source)
DO $$
DECLARE v_caught BOOLEAN := FALSE;
BEGIN
  BEGIN
    INSERT INTO "ProfileConsolidationChapterLink" ("id","sourceChapterId","canonicalChapterId","evidenceManifestSha256","identityMethod","sourceMemberCount","matchedMemberCount","unmatchedMemberCount","createdByUserId")
    VALUES ('link_err_chain_fwd','ch_canon','ch_tertiary','e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION',10,8,2,'usr_admin_active');
  EXCEPTION WHEN SQLSTATE 'P0001' OR SQLSTATE '23505' OR SQLSTATE '23514' THEN v_caught := TRUE;
  END;
  IF NOT v_caught THEN RAISE EXCEPTION 'FAIL: forward chaining'; END IF;
END $$;

-- 20. Assertion: Reject chain backward (C -> A where source A is made a canonical)
DO $$
DECLARE v_caught BOOLEAN := FALSE;
BEGIN
  BEGIN
    INSERT INTO "ProfileConsolidationChapterLink" ("id","sourceChapterId","canonicalChapterId","evidenceManifestSha256","identityMethod","sourceMemberCount","matchedMemberCount","unmatchedMemberCount","createdByUserId")
    VALUES ('link_err_chain_bwd','ch_tertiary','ch_source','e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855','EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION',10,8,2,'usr_admin_active');
  EXCEPTION WHEN SQLSTATE 'P0001' OR SQLSTATE '23505' OR SQLSTATE '23514' THEN v_caught := TRUE;
  END;
  IF NOT v_caught THEN RAISE EXCEPTION 'FAIL: backward chaining'; END IF;
END $$;

-- 21. Assertion: Source chapter can be set inactive after link while original link retained
UPDATE "Chapter" SET "status" = 'INACTIVE' WHERE "id" = 'ch_source';

DO $$
DECLARE
  v_source_status TEXT;
  v_link_retained BOOLEAN;
BEGIN
  SELECT "status" INTO v_source_status FROM "Chapter" WHERE "id" = 'ch_source';
  IF v_source_status <> 'INACTIVE' THEN
    RAISE EXCEPTION 'FAIL: expected source chapter status INACTIVE';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM "ProfileConsolidationChapterLink"
    WHERE "id" = 'link_primary'
      AND "sourceChapterId" = 'ch_source'
      AND "canonicalChapterId" = 'ch_canon'
      AND "sourceMemberCount" = 98
      AND "matchedMemberCount" = 89
      AND "unmatchedMemberCount" = 9
  ) INTO v_link_retained;

  IF NOT v_link_retained THEN
    RAISE EXCEPTION 'FAIL: original link and counts not retained';
  END IF;
END $$;

-- 22. Assertion: Block deletion of referenced actor User (FK restrict)
DO $$
DECLARE v_caught BOOLEAN := FALSE;
BEGIN
  BEGIN
    DELETE FROM "User" WHERE "id" = 'usr_admin_active';
  EXCEPTION WHEN SQLSTATE '23503' OR SQLSTATE 'P0001' THEN v_caught := TRUE;
  END;
  IF NOT v_caught THEN RAISE EXCEPTION 'FAIL: User FK deletion'; END IF;
END $$;

-- 23. Assertion: Block deletion of referenced source Chapter (FK restrict)
DO $$
DECLARE v_caught BOOLEAN := FALSE;
BEGIN
  BEGIN
    DELETE FROM "Chapter" WHERE "id" = 'ch_source';
  EXCEPTION WHEN SQLSTATE '23503' OR SQLSTATE 'P0001' THEN v_caught := TRUE;
  END;
  IF NOT v_caught THEN RAISE EXCEPTION 'FAIL: source Chapter FK deletion'; END IF;
END $$;

-- 24. Assertion: Block deletion of referenced canonical Chapter (FK restrict)
DO $$
DECLARE v_caught BOOLEAN := FALSE;
BEGIN
  BEGIN
    DELETE FROM "Chapter" WHERE "id" = 'ch_canon';
  EXCEPTION WHEN SQLSTATE '23503' OR SQLSTATE 'P0001' THEN v_caught := TRUE;
  END;
  IF NOT v_caught THEN RAISE EXCEPTION 'FAIL: canonical Chapter FK deletion'; END IF;
END $$;

-- 25. Final verification: exact link content, table count, synthetic rows preserved
DO $$
DECLARE
  v_link_count INT;
  v_link RECORD;
  v_source RECORD;
  v_canonical RECORD;
  v_actor RECORD;
BEGIN
  SELECT count(*) INTO v_link_count FROM "ProfileConsolidationChapterLink";
  IF v_link_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: expected exactly 1 link';
  END IF;

  SELECT * INTO v_link FROM "ProfileConsolidationChapterLink" WHERE "id" = 'link_primary';
  IF v_link.id IS NULL OR v_link."sourceChapterId" <> 'ch_source' OR v_link."canonicalChapterId" <> 'ch_canon'
     OR v_link."evidenceManifestSha256" <> 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
     OR v_link."identityMethod" <> 'EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION'
     OR v_link."sourceMemberCount" <> 98 OR v_link."matchedMemberCount" <> 89 OR v_link."unmatchedMemberCount" <> 9
     OR v_link."createdByUserId" <> 'usr_admin_active' OR v_link."createdAt" IS NULL THEN
    RAISE EXCEPTION 'FAIL: primary link content mismatch';
  END IF;

  SELECT * INTO v_source FROM "Chapter" WHERE "id" = 'ch_source';
  IF v_source.id IS NULL OR v_source.status <> 'INACTIVE' THEN
    RAISE EXCEPTION 'FAIL: synthetic source chapter missing or status not INACTIVE';
  END IF;

  SELECT * INTO v_canonical FROM "Chapter" WHERE "id" = 'ch_canon';
  IF v_canonical.id IS NULL OR v_canonical.status <> 'ACTIVE' THEN
    RAISE EXCEPTION 'FAIL: synthetic canonical chapter missing or status not ACTIVE';
  END IF;

  SELECT * INTO v_actor FROM "User" WHERE "id" = 'usr_admin_active';
  IF v_actor.id IS NULL THEN
    RAISE EXCEPTION 'FAIL: synthetic actor User missing';
  END IF;
END $$;

-- 26. Produce finalPASS only after exact link content, table count, and rows preserved
SELECT 'PASS' AS "finalPASS"
WHERE (SELECT count(*) FROM "ProfileConsolidationChapterLink") = 1
  AND EXISTS (
    SELECT 1 FROM "ProfileConsolidationChapterLink"
    WHERE "id" = 'link_primary'
      AND "sourceChapterId" = 'ch_source'
      AND "canonicalChapterId" = 'ch_canon'
      AND "evidenceManifestSha256" = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
      AND "identityMethod" = 'EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION'
      AND "sourceMemberCount" = 98
      AND "matchedMemberCount" = 89
      AND "unmatchedMemberCount" = 9
      AND "createdByUserId" = 'usr_admin_active'
      AND "createdAt" IS NOT NULL
  )
  AND EXISTS (
    SELECT 1 FROM "Chapter"
    WHERE "id" = 'ch_source' AND "status" = 'INACTIVE'
  )
  AND EXISTS (
    SELECT 1 FROM "Chapter"
    WHERE "id" = 'ch_canon' AND "status" = 'ACTIVE'
  )
  AND EXISTS (
    SELECT 1 FROM "User"
    WHERE "id" = 'usr_admin_active'
  );
