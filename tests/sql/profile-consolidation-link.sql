-- Run only against the coordinator's explicitly owned scratch fixture.
BEGIN;
DO $$ BEGIN
  IF to_regclass('public."ProfileConsolidationLink"') IS NULL THEN
    RAISE EXCEPTION 'Required immutable consolidation link is missing';
  END IF;
END $$;

INSERT INTO "User" (id,email,"passwordHash",role,"firstName","lastName",status,"updatedAt") VALUES
('consolidation-fixture-admin','consolidation-admin@example.invalid','fixture-do-not-login','SUPER_ADMIN','Owned','Fixture','ACTIVE',now()),
('consolidation-fixture-inactive','consolidation-inactive@example.invalid','fixture-do-not-login','SUPER_ADMIN','Owned','Fixture','INACTIVE',now()),
('consolidation-fixture-ca','consolidation-ca@example.invalid','fixture-do-not-login','CHAPTER_ADMIN','Owned','Fixture','ACTIVE',now());
INSERT INTO "Chapter" (id,name,slug,"updatedAt") VALUES
('consolidation-fixture-source','Owned source fixture','owned-consolidation-source',now()),
('consolidation-fixture-target','Owned target fixture','owned-consolidation-target',now()),
('consolidation-fixture-third','Owned third fixture','owned-consolidation-third',now());
INSERT INTO "Member" (id,"chapterId","firstName","lastName",email,company,category,"joinDate","updatedAt") VALUES
('consolidation-fixture-source-member','consolidation-fixture-source','Owned','Source','source@example.invalid','Owned fixture','Owned',now(),now()),
('consolidation-fixture-target-member','consolidation-fixture-target','Owned','Target','target@example.invalid','Owned fixture','Owned',now(),now()),
('consolidation-fixture-third-member','consolidation-fixture-third','Owned','Third','third@example.invalid','Owned fixture','Owned',now(),now());
INSERT INTO "MemberProfile" (id,"memberId","profileToken","displayFirstName","displayLastName","updatedAt") VALUES
('consolidation-fixture-source-profile','consolidation-fixture-source-member','owned-source-token','Owned','Source',now()),
('consolidation-fixture-target-profile','consolidation-fixture-target-member','owned-target-token','Owned','Target',now()),
('consolidation-fixture-third-profile','consolidation-fixture-third-member','owned-third-token','Owned','Third',now());

CREATE FUNCTION pg_temp.expect_consolidation_error(statement text, expected_state text, message_fragment text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE rejected boolean := false;
BEGIN
  BEGIN EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE <> expected_state OR position(message_fragment in SQLERRM)=0 THEN RAISE; END IF;
    rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Required rejection did not occur: %',message_fragment; END IF;
END $$;

CREATE FUNCTION pg_temp.insert_link(actor text, source_profile text, method text, evidence text)
RETURNS void LANGUAGE sql AS $$
INSERT INTO "ProfileConsolidationLink" (id,"sourceChapterId","canonicalChapterId","sourceMemberId","canonicalMemberId","sourceProfileId","canonicalProfileId","evidenceManifestSha256","identityMethod","createdByUserId")
VALUES ('consolidation-fixture-link','consolidation-fixture-source','consolidation-fixture-target','consolidation-fixture-source-member','consolidation-fixture-target-member',source_profile,'consolidation-fixture-target-profile',evidence,method,actor);
$$;

SELECT pg_temp.expect_consolidation_error($q$SELECT pg_temp.insert_link('consolidation-fixture-inactive','consolidation-fixture-source-profile','EXACT_DUAL_UNIQUE',repeat('a',64))$q$,'P0001','current active super administrator');
SELECT pg_temp.expect_consolidation_error($q$SELECT pg_temp.insert_link('consolidation-fixture-ca','consolidation-fixture-source-profile','EXACT_DUAL_UNIQUE',repeat('a',64))$q$,'P0001','current active super administrator');
SELECT pg_temp.expect_consolidation_error($q$SELECT pg_temp.insert_link('consolidation-fixture-admin','consolidation-fixture-target-profile','EXACT_DUAL_UNIQUE',repeat('a',64))$q$,'P0001','profile ownership');
UPDATE "Chapter" SET status='INACTIVE' WHERE id='consolidation-fixture-target';
SELECT pg_temp.expect_consolidation_error($q$SELECT pg_temp.insert_link('consolidation-fixture-admin','consolidation-fixture-source-profile','EXACT_DUAL_UNIQUE',repeat('a',64))$q$,'P0001','active canonical chapter and member');
UPDATE "Chapter" SET status='ACTIVE' WHERE id='consolidation-fixture-target';
UPDATE "Member" SET status='INACTIVE' WHERE id='consolidation-fixture-target-member';
SELECT pg_temp.expect_consolidation_error($q$SELECT pg_temp.insert_link('consolidation-fixture-admin','consolidation-fixture-source-profile','EXACT_DUAL_UNIQUE',repeat('a',64))$q$,'P0001','active canonical chapter and member');
UPDATE "Member" SET status='ACTIVE' WHERE id='consolidation-fixture-target-member';
SELECT pg_temp.expect_consolidation_error($q$SELECT pg_temp.insert_link('consolidation-fixture-admin','consolidation-fixture-source-profile','EXACT_EMAIL_ONLY_UNIQUE',repeat('a',64))$q$,'23514','ProfileConsolidationLink_identity_method');
SELECT pg_temp.expect_consolidation_error($q$SELECT pg_temp.insert_link('consolidation-fixture-admin','consolidation-fixture-source-profile','EXACT_DUAL_UNIQUE','bad-proof')$q$,'23514','ProfileConsolidationLink_evidence_sha');

SELECT pg_temp.insert_link('consolidation-fixture-admin','consolidation-fixture-source-profile','EXACT_DUAL_UNIQUE',repeat('a',64));
SELECT pg_temp.expect_consolidation_error($q$
INSERT INTO "ProfileConsolidationLink" (id,"sourceChapterId","canonicalChapterId","sourceMemberId","canonicalMemberId","sourceProfileId","canonicalProfileId","evidenceManifestSha256","identityMethod","createdByUserId")
SELECT 'consolidation-fixture-reverse',"canonicalChapterId","sourceChapterId","canonicalMemberId","sourceMemberId","canonicalProfileId","sourceProfileId","evidenceManifestSha256","identityMethod","createdByUserId"
FROM "ProfileConsolidationLink" WHERE id='consolidation-fixture-link'
$q$,'P0001','endpoint already participates');
SELECT pg_temp.expect_consolidation_error($q$
INSERT INTO "ProfileConsolidationLink" (id,"sourceChapterId","canonicalChapterId","sourceMemberId","canonicalMemberId","sourceProfileId","canonicalProfileId","evidenceManifestSha256","identityMethod","createdByUserId")
SELECT 'consolidation-fixture-chain',"canonicalChapterId",'consolidation-fixture-third',"canonicalMemberId",'consolidation-fixture-third-member',"canonicalProfileId",'consolidation-fixture-third-profile',"evidenceManifestSha256","identityMethod","createdByUserId"
FROM "ProfileConsolidationLink" WHERE id='consolidation-fixture-link'
$q$,'P0001','endpoint already participates');
SELECT pg_temp.expect_consolidation_error($q$UPDATE "ProfileConsolidationLink" SET "evidenceManifestSha256"=repeat('b',64) WHERE id='consolidation-fixture-link'$q$,'P0001','immutable');
SELECT pg_temp.expect_consolidation_error($q$DELETE FROM "ProfileConsolidationLink" WHERE id='consolidation-fixture-link'$q$,'P0001','immutable');
SELECT pg_temp.expect_consolidation_error($q$DELETE FROM "MemberProfile" WHERE id='consolidation-fixture-source-profile'$q$,'23503','ProfileConsolidationLink_sourceProfileId_fkey');
SELECT pg_temp.expect_consolidation_error($q$DELETE FROM "Member" WHERE id='consolidation-fixture-target-member'$q$,'23503','ProfileConsolidationLink');
SELECT pg_temp.expect_consolidation_error($q$DELETE FROM "Chapter" WHERE id='consolidation-fixture-source'$q$,'23503','ProfileConsolidationLink');
-- Source archival keeps both endpoints, tokens and the immutable record.
UPDATE "Chapter" SET status='INACTIVE' WHERE id='consolidation-fixture-source';
DO $$ BEGIN
 IF (SELECT count(*) FROM "ProfileConsolidationLink" WHERE id='consolidation-fixture-link')<>1
 OR (SELECT count(*) FROM "MemberProfile" WHERE id IN ('consolidation-fixture-source-profile','consolidation-fixture-target-profile'))<>2
 THEN RAISE EXCEPTION 'Archive must retain both profiles and the link'; END IF;
END $$;
ROLLBACK;
