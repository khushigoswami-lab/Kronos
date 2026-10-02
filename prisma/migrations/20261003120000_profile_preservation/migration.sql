-- MR-D: additive profile preservation floor.
-- This migration is intentionally forward-only. It never seeds or activates
-- profilePreservationRequired for a real chapter; activation is a separately
-- reviewed guarded operation after capture/restore verification.

DO $$
BEGIN
  CREATE TYPE "ProfileDraftState" AS ENUM ('EDITING', 'SUBMITTED', 'DISCARDED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "Chapter"
    ADD COLUMN "profilePreservationRequired" BOOLEAN NOT NULL DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ProfileDraft" ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 0;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ProfileDraft"
    ADD COLUMN "state" "ProfileDraftState" NOT NULL DEFAULT 'EDITING';
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ProfileSubmission" ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 0;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

-- Keep the legacy one-row-per-member unique index intact. Pre-preservation
-- Prisma clients use it as their ON CONFLICT target and expect Member's
-- singular profileDraft relation. Historical draft payloads live in the
-- append-only ProfileSnapshot ledger; a fresh edit advances the same head.
CREATE INDEX IF NOT EXISTS "ProfileDraft_memberId_state_revision_idx"
  ON "ProfileDraft" ("memberId", "state", "revision");

CREATE INDEX IF NOT EXISTS "ProfileSubmission_memberId_status_revision_idx"
  ON "ProfileSubmission" ("memberId", "status", "revision");

-- The legacy bridge serializes every profile write with the same per-member
-- advisory lock used by the new service. Rows contain exact raw OLD/NEW JSON;
-- they deliberately do not use the preservation envelope format.
CREATE OR REPLACE FUNCTION "profile_preservation_bridge_v1"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  row_json JSONB;
  row_side TEXT;
  member_id TEXT;
  chapter_id TEXT;
BEGIN
  FOR row_json, row_side IN
    SELECT to_jsonb(OLD), 'old'::TEXT WHERE TG_OP IN ('UPDATE', 'DELETE')
    UNION ALL
    SELECT to_jsonb(NEW), 'new'::TEXT WHERE TG_OP IN ('INSERT', 'UPDATE')
  LOOP
    member_id := NULL;
    chapter_id := NULL;

    IF TG_TABLE_NAME = 'Member' THEN
      member_id := row_json ->> 'id';
      chapter_id := row_json ->> 'chapterId';
    ELSIF TG_TABLE_NAME = 'MemberProfile' THEN
      member_id := row_json ->> 'memberId';
    ELSIF TG_TABLE_NAME = 'ProfileDraft' THEN
      member_id := row_json ->> 'memberId';
    ELSIF TG_TABLE_NAME = 'ProfileSubmission' THEN
      member_id := row_json ->> 'memberId';
      IF member_id IS NULL THEN
        SELECT "memberId" INTO member_id
        FROM "MemberProfile"
        WHERE "id" = row_json ->> 'memberProfileId';
      END IF;
    END IF;

    IF member_id IS NOT NULL AND chapter_id IS NULL THEN
      SELECT "chapterId" INTO chapter_id FROM "Member" WHERE "id" = member_id;
    END IF;

    IF member_id IS NOT NULL AND chapter_id IS NOT NULL THEN
      PERFORM pg_advisory_xact_lock(hashtextextended(chapter_id || ':' || member_id, 0));
      INSERT INTO "ProfileSnapshot" (
        "id", "memberId", "chapterId", "snapshotJson", "source"
      ) VALUES (
        md5(TG_TABLE_NAME || ':' || TG_OP || ':' || row_side || ':' || txid_current()::TEXT || ':' || clock_timestamp()::TEXT || ':' || random()::TEXT),
        member_id,
        chapter_id,
        row_json,
        'preservation_bridge_v1:' || TG_TABLE_NAME || ':' || TG_OP || ':' || row_side
      );
    END IF;
  END LOOP;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

-- The protected deletion guard runs before the bridge (trigger names sort in
-- that order). A direct legacy draft DELETE becomes a sealed retained head;
-- other protected rows cannot be hard-deleted, including through cascades.
CREATE OR REPLACE FUNCTION "profile_preservation_delete_guard_v1"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  member_id TEXT;
  chapter_id TEXT;
  protected BOOLEAN := false;
BEGIN
  IF TG_TABLE_NAME = 'Member' THEN
    member_id := OLD."id";
    chapter_id := OLD."chapterId";
  ELSIF TG_TABLE_NAME = 'MemberProfile' THEN
    member_id := OLD."memberId";
  ELSIF TG_TABLE_NAME = 'ProfileDraft' THEN
    member_id := OLD."memberId";
  ELSIF TG_TABLE_NAME = 'ProfileSubmission' THEN
    member_id := OLD."memberId";
    IF member_id IS NULL THEN
      SELECT "memberId" INTO member_id FROM "MemberProfile" WHERE "id" = OLD."memberProfileId";
    END IF;
  END IF;

  IF member_id IS NOT NULL AND chapter_id IS NULL THEN
    SELECT "chapterId" INTO chapter_id FROM "Member" WHERE "id" = member_id;
  END IF;
  IF chapter_id IS NOT NULL THEN
    SELECT "profilePreservationRequired" INTO protected FROM "Chapter" WHERE "id" = chapter_id;
  END IF;

  IF COALESCE(protected, false) IS NOT TRUE THEN
    RETURN OLD;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(chapter_id || ':' || member_id, 0));

  IF TG_TABLE_NAME = 'ProfileDraft' THEN
    INSERT INTO "ProfileSnapshot" (
      "id", "memberId", "chapterId", "snapshotJson", "source"
    ) VALUES (
      md5('ProfileDraft:DELETE:old:' || txid_current()::TEXT || ':' || clock_timestamp()::TEXT || ':' || random()::TEXT),
      member_id,
      chapter_id,
      to_jsonb(OLD),
      'preservation_bridge_v1:ProfileDraft:DELETE:old'
    );
    IF OLD."state" = 'EDITING' THEN
      UPDATE "ProfileDraft"
      SET "state" = 'DISCARDED', "revision" = "revision" + 1, "updatedAt" = CURRENT_TIMESTAMP
      WHERE "id" = OLD."id";
    END IF;
    RETURN NULL;
  END IF;

  RAISE EXCEPTION 'Protected profile preservation record cannot be deleted';
END;
$$;

-- A protected sealed draft is a retained head. The service can begin the next
-- explicit edit only after it has archived the sealed payload and set this
-- transaction-local exact head ID. Legacy ON CONFLICT updates lack that
-- setting, so they cannot reopen or overwrite a sealed head.
CREATE OR REPLACE FUNCTION "profile_preservation_draft_update_guard_v1"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  chapter_id TEXT;
  protected BOOLEAN := false;
BEGIN
  SELECT "chapterId" INTO chapter_id FROM "Member" WHERE "id" = OLD."memberId";
  SELECT "profilePreservationRequired" INTO protected FROM "Chapter" WHERE "id" = chapter_id;
  IF COALESCE(protected, false) IS NOT TRUE THEN
    RETURN NEW;
  END IF;

  IF OLD."state" = 'EDITING' THEN
    -- Old Prisma clients omit revision from their UPSERT update clause. Give
    -- those compatible writes a monotonic revision before the bridge sees NEW.
    IF NEW."revision" <= OLD."revision" THEN
      NEW."revision" := OLD."revision" + 1;
    END IF;
    RETURN NEW;
  END IF;

  IF current_setting('profile_preservation.reopen_draft_id', true) = OLD."id"
    AND NEW."state" = 'EDITING'
    AND NEW."revision" = OLD."revision" + 1 THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Protected sealed profile draft cannot be updated';
END;
$$;

-- Once a chapter is protected, ordinary API/settings updates cannot disable
-- it. The Chapter DELETE check must read OLD before cascades begin.
CREATE OR REPLACE FUNCTION "profile_preservation_chapter_guard_v1"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD."profilePreservationRequired" THEN
    RAISE EXCEPTION 'Protected chapter cannot be deleted';
  END IF;
  IF TG_OP = 'UPDATE'
    AND OLD."profilePreservationRequired"
    AND NEW."profilePreservationRequired" IS NOT TRUE THEN
    RAISE EXCEPTION 'Profile preservation cannot be disabled once enabled';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION "profile_snapshot_immutable_guard_v1"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  protected BOOLEAN := false;
BEGIN
  SELECT "profilePreservationRequired" INTO protected
  FROM "Chapter"
  WHERE "id" = OLD."chapterId";
  IF COALESCE(protected, false) THEN
    RAISE EXCEPTION 'Protected profile snapshots are immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "a_profile_preservation_chapter_guard" ON "Chapter";
CREATE TRIGGER "a_profile_preservation_chapter_guard"
  BEFORE UPDATE OR DELETE ON "Chapter"
  FOR EACH ROW EXECUTE FUNCTION "profile_preservation_chapter_guard_v1"();

DROP TRIGGER IF EXISTS "a_profile_preservation_member_delete_guard" ON "Member";
CREATE TRIGGER "a_profile_preservation_member_delete_guard"
  BEFORE DELETE ON "Member"
  FOR EACH ROW EXECUTE FUNCTION "profile_preservation_delete_guard_v1"();

DROP TRIGGER IF EXISTS "a_profile_preservation_member_profile_delete_guard" ON "MemberProfile";
CREATE TRIGGER "a_profile_preservation_member_profile_delete_guard"
  BEFORE DELETE ON "MemberProfile"
  FOR EACH ROW EXECUTE FUNCTION "profile_preservation_delete_guard_v1"();

DROP TRIGGER IF EXISTS "a_profile_preservation_draft_delete_guard" ON "ProfileDraft";
CREATE TRIGGER "a_profile_preservation_draft_delete_guard"
  BEFORE DELETE ON "ProfileDraft"
  FOR EACH ROW EXECUTE FUNCTION "profile_preservation_delete_guard_v1"();

DROP TRIGGER IF EXISTS "a_profile_preservation_draft_update_guard" ON "ProfileDraft";
CREATE TRIGGER "a_profile_preservation_draft_update_guard"
  BEFORE UPDATE ON "ProfileDraft"
  FOR EACH ROW EXECUTE FUNCTION "profile_preservation_draft_update_guard_v1"();

DROP TRIGGER IF EXISTS "a_profile_preservation_submission_delete_guard" ON "ProfileSubmission";
CREATE TRIGGER "a_profile_preservation_submission_delete_guard"
  BEFORE DELETE ON "ProfileSubmission"
  FOR EACH ROW EXECUTE FUNCTION "profile_preservation_delete_guard_v1"();

DROP TRIGGER IF EXISTS "a_profile_preservation_snapshot_immutable_guard" ON "ProfileSnapshot";
CREATE TRIGGER "a_profile_preservation_snapshot_immutable_guard"
  BEFORE UPDATE OR DELETE ON "ProfileSnapshot"
  FOR EACH ROW EXECUTE FUNCTION "profile_snapshot_immutable_guard_v1"();

DROP TRIGGER IF EXISTS "b_profile_preservation_member_bridge" ON "Member";
CREATE TRIGGER "b_profile_preservation_member_bridge"
  BEFORE INSERT OR UPDATE OR DELETE ON "Member"
  FOR EACH ROW EXECUTE FUNCTION "profile_preservation_bridge_v1"();

DROP TRIGGER IF EXISTS "b_profile_preservation_member_profile_bridge" ON "MemberProfile";
CREATE TRIGGER "b_profile_preservation_member_profile_bridge"
  BEFORE INSERT OR UPDATE OR DELETE ON "MemberProfile"
  FOR EACH ROW EXECUTE FUNCTION "profile_preservation_bridge_v1"();

DROP TRIGGER IF EXISTS "b_profile_preservation_draft_bridge" ON "ProfileDraft";
CREATE TRIGGER "b_profile_preservation_draft_bridge"
  BEFORE INSERT OR UPDATE OR DELETE ON "ProfileDraft"
  FOR EACH ROW EXECUTE FUNCTION "profile_preservation_bridge_v1"();

DROP TRIGGER IF EXISTS "b_profile_preservation_submission_bridge" ON "ProfileSubmission";
CREATE TRIGGER "b_profile_preservation_submission_bridge"
  BEFORE INSERT OR UPDATE OR DELETE ON "ProfileSubmission"
  FOR EACH ROW EXECUTE FUNCTION "profile_preservation_bridge_v1"();
