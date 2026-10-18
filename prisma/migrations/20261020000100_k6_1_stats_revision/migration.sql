-- Additive only. No legacy JSON is seeded, normalized or rewritten.
SET lock_timeout = '5s';
ALTER TABLE "PlatformSettings" ADD COLUMN "centralStatsVersion" INTEGER;
ALTER TABLE "PlatformSettings" ADD CONSTRAINT "PlatformSettings_stats_revision_nonnegative" CHECK ("centralStatsVersion" >= 0);
ALTER TABLE "SlideDefinition" ADD COLUMN "statsConfigVersion" INTEGER;
ALTER TABLE "SlideDefinition" ADD CONSTRAINT "SlideDefinition_stats_revision_nonnegative" CHECK ("statsConfigVersion" >= 0);
ALTER TABLE "SlideDefinition" ADD CONSTRAINT "SlideDefinition_id_chapterId_key" UNIQUE ("id", "chapterId");

-- Canonicalize JSONB arbitrary-precision numbers BEFORE crossing the JS boundary.
CREATE FUNCTION release1_stats_canonical(value jsonb) RETURNS text
LANGUAGE plpgsql IMMUTABLE STRICT AS $$
DECLARE result text; kind text := jsonb_typeof(value);
BEGIN
  IF kind = 'object' THEN
    SELECT '{' || COALESCE(string_agg(to_jsonb(key)::text || ':' || release1_stats_canonical(val), ',' ORDER BY key COLLATE "C"), '') || '}' INTO result FROM jsonb_each(value) e(key,val);
    RETURN result;
  ELSIF kind = 'array' THEN
    SELECT '[' || COALESCE(string_agg(release1_stats_canonical(val), ',' ORDER BY ord), '') || ']' INTO result FROM jsonb_array_elements(value) WITH ORDINALITY e(val,ord);
    RETURN result;
  ELSIF kind = 'number' THEN
    result := (value::text::numeric)::text;
    IF position('.' IN result) > 0 THEN result := rtrim(rtrim(result, '0'), '.'); END IF;
    IF result::numeric = 0 THEN RETURN '0'; END IF;
    RETURN result;
  END IF;
  RETURN value::text;
END $$;
CREATE FUNCTION release1_stats_projection(value jsonb, central boolean, missing_row boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE names text[] := CASE WHEN central THEN ARRAY['centralGlobalStats','centralIndiaStats'] ELSE ARRAY['hasOverride','title','stats'] END;
  fields jsonb := '{}'::jsonb; name text;
BEGIN
  FOREACH name IN ARRAY names LOOP
    fields := fields || jsonb_build_object(name,
      CASE WHEN missing_row OR jsonb_typeof(value) IS DISTINCT FROM 'object' OR NOT value ? name THEN jsonb_build_object('presence','MISSING')
      WHEN value->name = 'null'::jsonb THEN jsonb_build_object('presence','NULL')
      ELSE jsonb_build_object('presence','PRESENT','value',value->name) END);
  END LOOP;
  RETURN jsonb_build_object('schemaVersion',1,'containerKind', CASE WHEN missing_row THEN 'MISSING_ROW' ELSE upper(COALESCE(jsonb_typeof(value),'null')) END,'fields',fields);
END $$;
CREATE TABLE "StatsChangeHistory" (
  "id" TEXT PRIMARY KEY, "schemaVersion" INTEGER NOT NULL CHECK ("schemaVersion" = 1),
  "scopeKind" TEXT NOT NULL CHECK ("scopeKind" IN ('CENTRAL','CHAPTER')), "scopeKey" TEXT NOT NULL,
  "chapterId" TEXT, "slideDefinitionId" TEXT,
  "actorKind" TEXT NOT NULL CHECK ("actorKind" IN ('USER','SCHEDULER','WORKER','IMPORT')),
  "actorRef" TEXT NOT NULL CHECK (length("actorRef") BETWEEN 1 AND 128),
  "operationRef" TEXT NOT NULL CHECK (length("operationRef") BETWEEN 1 AND 128),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT clock_timestamp(),
  "beforeRevision" INTEGER NOT NULL CHECK ("beforeRevision" >= 0),
  "afterRevision" INTEGER NOT NULL CHECK ("afterRevision"::bigint = "beforeRevision"::bigint + 1),
  "beforeSnapshot" JSONB NOT NULL, "afterSnapshot" JSONB NOT NULL,
  "beforeHash" TEXT NOT NULL CHECK ("beforeHash" ~ '^[0-9a-f]{64}$'),
  "afterHash" TEXT NOT NULL CHECK ("afterHash" ~ '^[0-9a-f]{64}$'),
  "changedGroups" TEXT[] NOT NULL CHECK (cardinality("changedGroups") > 0 AND "changedGroups" <@ ARRAY['GLOBAL','INDIA','CHAPTER_STATS']::text[] AND array_position("changedGroups",NULL) IS NULL),
  CONSTRAINT "StatsChangeHistory_scope" CHECK (
    ("scopeKind" = 'CENTRAL' AND "chapterId" IS NULL AND "slideDefinitionId" IS NULL AND "scopeKey" = 'CENTRAL:singleton' AND "changedGroups" <@ ARRAY['GLOBAL','INDIA']::text[]) OR
    ("scopeKind" = 'CHAPTER' AND "chapterId" IS NOT NULL AND "slideDefinitionId" IS NOT NULL AND "scopeKey" = 'CHAPTER:' || "chapterId" || ':' || "slideDefinitionId" AND "changedGroups" = ARRAY['CHAPTER_STATS']::text[])),
  CONSTRAINT "StatsChangeHistory_before_size" CHECK (octet_length(release1_stats_canonical("beforeSnapshot")) <= 262144),
  CONSTRAINT "StatsChangeHistory_after_size" CHECK (octet_length(release1_stats_canonical("afterSnapshot")) <= 262144),
  CONSTRAINT "StatsChangeHistory_before_hash" CHECK ("beforeHash" = encode(sha256(convert_to(release1_stats_canonical("beforeSnapshot"),'UTF8')),'hex')),
  CONSTRAINT "StatsChangeHistory_after_hash" CHECK ("afterHash" = encode(sha256(convert_to(release1_stats_canonical("afterSnapshot"),'UTF8')),'hex')),
  CONSTRAINT "StatsChangeHistory_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "StatsChangeHistory_slideDefinitionId_chapterId_fkey" FOREIGN KEY ("slideDefinitionId","chapterId") REFERENCES "SlideDefinition"("id","chapterId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  UNIQUE ("scopeKey","afterRevision")
);
CREATE INDEX "StatsChangeHistory_scopeKey_createdAt_id_idx" ON "StatsChangeHistory" ("scopeKey","createdAt","id");
CREATE INDEX "StatsChangeHistory_operationRef_idx" ON "StatsChangeHistory" ("operationRef");
CREATE INDEX "StatsChangeHistory_chapterId_idx" ON "StatsChangeHistory" ("chapterId");
CREATE INDEX "StatsChangeHistory_slideDefinitionId_chapterId_idx" ON "StatsChangeHistory" ("slideDefinitionId","chapterId");
CREATE FUNCTION "release1_reject_protected_mutation"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Protected history is append-only'; END $$;
CREATE TRIGGER "StatsChangeHistory_no_update_delete" BEFORE UPDATE OR DELETE ON "StatsChangeHistory" FOR EACH ROW EXECUTE FUNCTION "release1_reject_protected_mutation"();
CREATE TRIGGER "StatsChangeHistory_no_truncate" BEFORE TRUNCATE ON "StatsChangeHistory" FOR EACH STATEMENT EXECUTE FUNCTION "release1_reject_protected_mutation"();
REVOKE ALL ON TABLE "StatsChangeHistory" FROM PUBLIC;
-- Actual runtime names/ownership are uninspected: no guessed GRANT. An owner or
-- superuser can disable these triggers. Runtime append-only remains NOT PROVEN.
CREATE FUNCTION release1_is_stats_definition(key text, copy_id text) RETURNS boolean LANGUAGE plpgsql STABLE AS $$
DECLARE seen text[] := ARRAY[]::text[];
BEGIN
  LOOP
    IF key ~ '^slide_(28_global|29_india)_stats((__[0-9]+)|(__clone_[0-9]+))*$' THEN RETURN true; END IF;
    IF copy_id IS NULL OR copy_id = ANY(seen) THEN RETURN false; END IF;
    seen := seen || copy_id;
    SELECT "slideKey", "copyOfSlideId" INTO key, copy_id FROM "SlideDefinition" WHERE "id" = copy_id;
    IF NOT FOUND THEN RETURN false; END IF;
  END LOOP;
END $$;
CREATE FUNCTION release1_stats_write_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE prior jsonb; resulting jsonb; prior_revision integer := 0; resulting_revision integer;
  central boolean := TG_TABLE_NAME = 'PlatformSettings'; scope text; kind text;
  ch text; slide_id text; initial_empty boolean := false; identity_changed boolean := false;
BEGIN
  IF central THEN
    prior := release1_stats_projection(CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE jsonb_build_object('centralGlobalStats',OLD."centralGlobalStats",'centralIndiaStats',OLD."centralIndiaStats") END,true,TG_OP = 'INSERT');
    resulting := release1_stats_projection(jsonb_build_object('centralGlobalStats',NEW."centralGlobalStats",'centralIndiaStats',NEW."centralIndiaStats"),true);
    resulting_revision := COALESCE(NEW."centralStatsVersion",0);
    IF TG_OP <> 'INSERT' THEN prior_revision := COALESCE(OLD."centralStatsVersion",0); END IF;
    initial_empty := TG_OP = 'INSERT' AND NEW."centralGlobalStats" IS NULL AND NEW."centralIndiaStats" IS NULL;
    scope := 'CENTRAL:singleton'; kind := 'CENTRAL';
    IF NEW."id" <> 'singleton' AND NOT initial_empty THEN RAISE EXCEPTION 'STATS_CONFIG_INVALID'; END IF;
  ELSE
    IF NOT release1_is_stats_definition(NEW."slideKey",NEW."copyOfSlideId") AND (TG_OP = 'INSERT' OR NOT release1_is_stats_definition(OLD."slideKey",OLD."copyOfSlideId")) THEN RETURN NEW; END IF;
    -- Identity/visibility must not provide a detour around the stats protocol.
    IF TG_OP = 'UPDATE' THEN
      identity_changed := ROW(NEW."slideKey",NEW."chapterId",NEW."copyOfSlideId",NEW."isArchived",NEW."archivedAt",NEW."archiveBatchId")
        IS DISTINCT FROM ROW(OLD."slideKey",OLD."chapterId",OLD."copyOfSlideId",OLD."isArchived",OLD."archivedAt",OLD."archiveBatchId");
    END IF;
    prior := release1_stats_projection(CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD."config" END,false,TG_OP = 'INSERT');
    resulting := release1_stats_projection(NEW."config",false);
    resulting_revision := COALESCE(NEW."statsConfigVersion",0);
    IF TG_OP <> 'INSERT' THEN prior_revision := COALESCE(OLD."statsConfigVersion",0); END IF;
    initial_empty := TG_OP = 'INSERT' AND jsonb_typeof(NEW."config") = 'object' AND NOT (NEW."config" ?| ARRAY['hasOverride','title','stats']);
    ch := NEW."chapterId"; slide_id := NEW."id"; scope := 'CHAPTER:' || ch || ':' || slide_id; kind := 'CHAPTER';
  END IF;
  IF initial_empty AND resulting_revision = 0 THEN RETURN NEW; END IF;
  IF TG_OP <> 'INSERT' AND NOT identity_changed AND prior = resulting AND prior_revision = resulting_revision THEN RETURN NEW; END IF;
  IF resulting_revision::bigint <> prior_revision::bigint + 1 THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'STATS_VERSION_CONFLICT'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "StatsChangeHistory" h WHERE h."scopeKey" = scope AND h."scopeKind" = kind
    -- xmin is a 32-bit xid; txid_current() includes the epoch. Compare low bits.
    AND h.xmin::text::bigint = (txid_current() % 4294967296)
    AND h."chapterId" IS NOT DISTINCT FROM ch AND h."slideDefinitionId" IS NOT DISTINCT FROM slide_id
    AND h."beforeRevision" = prior_revision AND h."afterRevision" = resulting_revision
    AND h."beforeSnapshot" = prior AND h."afterSnapshot" = resulting) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'STATS_HISTORY_REQUIRED';
  END IF;
  RETURN NEW;
END $$;
CREATE CONSTRAINT TRIGGER "PlatformSettings_stats_protocol" AFTER INSERT OR UPDATE ON "PlatformSettings" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION release1_stats_write_guard();
CREATE CONSTRAINT TRIGGER "SlideDefinition_stats_protocol" AFTER INSERT OR UPDATE ON "SlideDefinition" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION release1_stats_write_guard();

-- The protocol updates stats BEFORE inserting history, so validate the resulting
-- revision at transaction end. Together with the write guard's OLD + 1 check,
-- this requires exactly current-before-save + 1, never an invented future slot.
CREATE FUNCTION release1_stats_history_insert_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE revision integer; writing_xid bigint; resulting jsonb;
BEGIN
  IF NEW."scopeKind" = 'CENTRAL' THEN
    SELECT COALESCE("centralStatsVersion",0), xmin::text::bigint,
      release1_stats_projection(jsonb_build_object('centralGlobalStats',"centralGlobalStats",'centralIndiaStats',"centralIndiaStats"),true)
      INTO revision, writing_xid, resulting FROM "PlatformSettings" WHERE "id" = 'singleton';
  ELSE
    SELECT COALESCE("statsConfigVersion",0), xmin::text::bigint, release1_stats_projection("config",false)
      INTO revision, writing_xid, resulting FROM "SlideDefinition" WHERE "id" = NEW."slideDefinitionId" AND "chapterId" = NEW."chapterId";
  END IF;
  IF revision IS DISTINCT FROM NEW."afterRevision" OR writing_xid IS DISTINCT FROM (txid_current() % 4294967296)
    OR resulting IS DISTINCT FROM NEW."afterSnapshot" THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'STATS_HISTORY_REVISION_CONFLICT';
  END IF;
  RETURN NEW;
END $$;
CREATE CONSTRAINT TRIGGER "StatsChangeHistory_insert_protocol" AFTER INSERT ON "StatsChangeHistory" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION release1_stats_history_insert_guard();

-- There is no privileged protocol session setting: refuse singleton destruction
-- outright. TRUNCATE cannot select columns or rows and must always be refused.
CREATE FUNCTION release1_stats_settings_delete_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'TRUNCATE' OR OLD."id" = 'singleton' THEN
    RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'STATS_SETTINGS_DELETE_FORBIDDEN';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER "PlatformSettings_stats_no_delete" BEFORE DELETE ON "PlatformSettings" FOR EACH ROW EXECUTE FUNCTION release1_stats_settings_delete_guard();
CREATE TRIGGER "PlatformSettings_stats_no_truncate" BEFORE TRUNCATE ON "PlatformSettings" FOR EACH STATEMENT EXECUTE FUNCTION release1_stats_settings_delete_guard();
RESET lock_timeout;
