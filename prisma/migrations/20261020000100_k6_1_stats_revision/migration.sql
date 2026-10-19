-- Additive only. No legacy JSON is seeded, normalized or rewritten.
SET lock_timeout = '5s';
ALTER TABLE public."PlatformSettings" ADD COLUMN "centralStatsVersion" pg_catalog.int4;
ALTER TABLE public."PlatformSettings" ADD CONSTRAINT "PlatformSettings_stats_revision_nonnegative" CHECK ("centralStatsVersion" >= 0);
ALTER TABLE public."SlideDefinition" ADD COLUMN "statsConfigVersion" pg_catalog.int4;
ALTER TABLE public."SlideDefinition" ADD CONSTRAINT "SlideDefinition_stats_revision_nonnegative" CHECK ("statsConfigVersion" >= 0);
ALTER TABLE public."SlideDefinition" ADD CONSTRAINT "SlideDefinition_id_chapterId_key" UNIQUE ("id", "chapterId");

-- Canonicalize JSONB arbitrary-precision numbers BEFORE crossing the JS boundary.
CREATE FUNCTION public."release1_stats_canonical"(value pg_catalog.jsonb) RETURNS pg_catalog.text
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp IMMUTABLE STRICT AS $$
DECLARE result pg_catalog.text; kind pg_catalog.text := pg_catalog.jsonb_typeof(value);
BEGIN
  IF kind = 'object' THEN
    SELECT '{' || COALESCE(pg_catalog.string_agg(pg_catalog.to_jsonb(key)::pg_catalog.text || ':' || public."release1_stats_canonical"(val), ',' ORDER BY key COLLATE pg_catalog."C"), '') || '}' INTO result FROM pg_catalog.jsonb_each(value) e(key,val);
    RETURN result;
  ELSIF kind = 'array' THEN
    SELECT '[' || COALESCE(pg_catalog.string_agg(public."release1_stats_canonical"(val), ',' ORDER BY ord), '') || ']' INTO result FROM pg_catalog.jsonb_array_elements(value) WITH ORDINALITY e(val,ord);
    RETURN result;
  ELSIF kind = 'number' THEN
    result := (value::pg_catalog.text::pg_catalog.numeric)::pg_catalog.text;
    IF pg_catalog.strpos(result, '.') > 0 THEN result := pg_catalog.rtrim(pg_catalog.rtrim(result, '0'), '.'); END IF;
    IF result::pg_catalog.numeric = 0 THEN RETURN '0'; END IF;
    RETURN result;
  END IF;
  RETURN value::pg_catalog.text;
END $$;
CREATE FUNCTION public."release1_stats_projection"(value pg_catalog.jsonb, central pg_catalog.bool, missing_row pg_catalog.bool DEFAULT false) RETURNS pg_catalog.jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp IMMUTABLE AS $$
DECLARE names pg_catalog.text[] := CASE WHEN central THEN ARRAY['centralGlobalStats','centralIndiaStats'] ELSE ARRAY['hasOverride','title','stats'] END;
  fields pg_catalog.jsonb := '{}'::pg_catalog.jsonb; name pg_catalog.text;
BEGIN
  FOREACH name IN ARRAY names LOOP
    fields := fields || pg_catalog.jsonb_build_object(name,
      CASE WHEN missing_row OR pg_catalog.jsonb_typeof(value) IS DISTINCT FROM 'object' OR NOT value ? name THEN pg_catalog.jsonb_build_object('presence','MISSING')
      WHEN value->name = 'null'::pg_catalog.jsonb THEN pg_catalog.jsonb_build_object('presence','NULL')
      ELSE pg_catalog.jsonb_build_object('presence','PRESENT','value',value->name) END);
  END LOOP;
  RETURN pg_catalog.jsonb_build_object('schemaVersion',1,'containerKind', CASE WHEN missing_row THEN 'MISSING_ROW' ELSE pg_catalog.upper(COALESCE(pg_catalog.jsonb_typeof(value),'null')) END,'fields',fields);
END $$;
CREATE TABLE public."StatsChangeHistory" (
  "id" pg_catalog.text PRIMARY KEY, "schemaVersion" pg_catalog.int4 NOT NULL CHECK ("schemaVersion" = 1),
  "scopeKind" pg_catalog.text NOT NULL CHECK ("scopeKind" IN ('CENTRAL','CHAPTER')), "scopeKey" pg_catalog.text NOT NULL,
  "chapterId" pg_catalog.text, "slideDefinitionId" pg_catalog.text,
  "actorKind" pg_catalog.text NOT NULL CHECK ("actorKind" IN ('USER','SCHEDULER','WORKER','IMPORT')),
  "actorRef" pg_catalog.text NOT NULL CHECK (pg_catalog.length("actorRef") BETWEEN 1 AND 128),
  "operationRef" pg_catalog.text NOT NULL CHECK (pg_catalog.length("operationRef") BETWEEN 1 AND 128),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT pg_catalog.clock_timestamp(),
  "beforeRevision" pg_catalog.int4 NOT NULL CHECK ("beforeRevision" >= 0),
  "afterRevision" pg_catalog.int4 NOT NULL CHECK ("afterRevision"::pg_catalog.int8 = "beforeRevision"::pg_catalog.int8 + 1),
  "beforeSnapshot" pg_catalog.jsonb NOT NULL, "afterSnapshot" pg_catalog.jsonb NOT NULL,
  "beforeHash" pg_catalog.text NOT NULL CHECK ("beforeHash" ~ '^[0-9a-f]{64}$'),
  "afterHash" pg_catalog.text NOT NULL CHECK ("afterHash" ~ '^[0-9a-f]{64}$'),
  "changedGroups" pg_catalog.text[] NOT NULL CHECK (pg_catalog.cardinality("changedGroups") > 0 AND "changedGroups" <@ ARRAY['GLOBAL','INDIA','CHAPTER_STATS']::pg_catalog.text[] AND pg_catalog.array_position("changedGroups",NULL) IS NULL),
  CONSTRAINT "StatsChangeHistory_scope" CHECK (
    ("scopeKind" = 'CENTRAL' AND "chapterId" IS NULL AND "slideDefinitionId" IS NULL AND "scopeKey" = 'CENTRAL:singleton' AND "changedGroups" <@ ARRAY['GLOBAL','INDIA']::pg_catalog.text[]) OR
    ("scopeKind" = 'CHAPTER' AND "chapterId" IS NOT NULL AND "slideDefinitionId" IS NOT NULL AND "scopeKey" = 'CHAPTER:' || "chapterId" || ':' || "slideDefinitionId" AND "changedGroups" = ARRAY['CHAPTER_STATS']::pg_catalog.text[])),
  CONSTRAINT "StatsChangeHistory_before_size" CHECK (pg_catalog.octet_length(public."release1_stats_canonical"("beforeSnapshot")) <= 262144),
  CONSTRAINT "StatsChangeHistory_after_size" CHECK (pg_catalog.octet_length(public."release1_stats_canonical"("afterSnapshot")) <= 262144),
  CONSTRAINT "StatsChangeHistory_before_hash" CHECK ("beforeHash" = pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(public."release1_stats_canonical"("beforeSnapshot"),'UTF8')),'hex')),
  CONSTRAINT "StatsChangeHistory_after_hash" CHECK ("afterHash" = pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(public."release1_stats_canonical"("afterSnapshot"),'UTF8')),'hex')),
  CONSTRAINT "StatsChangeHistory_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES public."Chapter"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "StatsChangeHistory_slideDefinitionId_chapterId_fkey" FOREIGN KEY ("slideDefinitionId","chapterId") REFERENCES public."SlideDefinition"("id","chapterId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  UNIQUE ("scopeKey","afterRevision")
);
CREATE INDEX "StatsChangeHistory_scopeKey_createdAt_id_idx" ON public."StatsChangeHistory" ("scopeKey","createdAt","id");
CREATE INDEX "StatsChangeHistory_operationRef_idx" ON public."StatsChangeHistory" ("operationRef");
CREATE INDEX "StatsChangeHistory_chapterId_idx" ON public."StatsChangeHistory" ("chapterId");
CREATE INDEX "StatsChangeHistory_slideDefinitionId_chapterId_idx" ON public."StatsChangeHistory" ("slideDefinitionId","chapterId");
CREATE FUNCTION public."release1_reject_protected_mutation"() RETURNS pg_catalog.trigger LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Protected history is append-only'; END $$;
CREATE TRIGGER "StatsChangeHistory_no_update_delete" BEFORE UPDATE OR DELETE ON public."StatsChangeHistory" FOR EACH ROW EXECUTE FUNCTION public."release1_reject_protected_mutation"();
CREATE TRIGGER "StatsChangeHistory_no_truncate" BEFORE TRUNCATE ON public."StatsChangeHistory" FOR EACH STATEMENT EXECUTE FUNCTION public."release1_reject_protected_mutation"();
REVOKE ALL ON TABLE public."StatsChangeHistory" FROM PUBLIC;
-- Actual runtime names/ownership are uninspected: no guessed GRANT. An owner or
-- superuser can disable these triggers. Runtime append-only remains NOT PROVEN.
CREATE FUNCTION public."release1_is_stats_definition"(key pg_catalog.text, copy_id pg_catalog.text) RETURNS pg_catalog.bool LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp STABLE AS $$
DECLARE seen pg_catalog.text[] := ARRAY[]::pg_catalog.text[];
BEGIN
  LOOP
    IF key ~ '^slide_(28_global|29_india)_stats((__[0-9]+)|(__clone_[0-9]+))*$' THEN RETURN true; END IF;
    IF copy_id IS NULL OR copy_id = ANY(seen) THEN RETURN false; END IF;
    seen := seen || copy_id;
    SELECT "slideKey", "copyOfSlideId" INTO key, copy_id FROM public."SlideDefinition" WHERE "id" = copy_id;
    IF NOT FOUND THEN RETURN false; END IF;
  END LOOP;
END $$;
CREATE FUNCTION public."release1_stats_write_guard"() RETURNS pg_catalog.trigger LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE prior pg_catalog.jsonb; resulting pg_catalog.jsonb; prior_revision pg_catalog.int4 := 0; resulting_revision pg_catalog.int4;
  central pg_catalog.bool := TG_TABLE_NAME = 'PlatformSettings'; scope pg_catalog.text; kind pg_catalog.text;
  ch pg_catalog.text; slide_id pg_catalog.text; initial_empty pg_catalog.bool := false; identity_changed pg_catalog.bool := false;
BEGIN
  IF central THEN
    prior := public."release1_stats_projection"(CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE pg_catalog.jsonb_build_object('centralGlobalStats',OLD."centralGlobalStats",'centralIndiaStats',OLD."centralIndiaStats") END,true,TG_OP = 'INSERT');
    resulting := public."release1_stats_projection"(pg_catalog.jsonb_build_object('centralGlobalStats',NEW."centralGlobalStats",'centralIndiaStats',NEW."centralIndiaStats"),true);
    resulting_revision := COALESCE(NEW."centralStatsVersion",0);
    IF TG_OP <> 'INSERT' THEN prior_revision := COALESCE(OLD."centralStatsVersion",0); END IF;
    initial_empty := TG_OP = 'INSERT' AND NEW."centralGlobalStats" IS NULL AND NEW."centralIndiaStats" IS NULL;
    scope := 'CENTRAL:singleton'; kind := 'CENTRAL';
    IF NEW."id" <> 'singleton' AND NOT initial_empty THEN RAISE EXCEPTION 'STATS_CONFIG_INVALID'; END IF;
  ELSE
    IF NOT public."release1_is_stats_definition"(NEW."slideKey",NEW."copyOfSlideId") AND (TG_OP = 'INSERT' OR NOT public."release1_is_stats_definition"(OLD."slideKey",OLD."copyOfSlideId")) THEN RETURN NEW; END IF;
    -- Identity/visibility must not provide a detour around the stats protocol.
    IF TG_OP = 'UPDATE' THEN
      identity_changed := ROW(NEW."slideKey",NEW."chapterId",NEW."copyOfSlideId",NEW."isArchived",NEW."archivedAt",NEW."archiveBatchId")
        IS DISTINCT FROM ROW(OLD."slideKey",OLD."chapterId",OLD."copyOfSlideId",OLD."isArchived",OLD."archivedAt",OLD."archiveBatchId");
    END IF;
    prior := public."release1_stats_projection"(CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD."config" END,false,TG_OP = 'INSERT');
    resulting := public."release1_stats_projection"(NEW."config",false);
    resulting_revision := COALESCE(NEW."statsConfigVersion",0);
    IF TG_OP <> 'INSERT' THEN prior_revision := COALESCE(OLD."statsConfigVersion",0); END IF;
    initial_empty := TG_OP = 'INSERT' AND pg_catalog.jsonb_typeof(NEW."config") = 'object' AND NOT (NEW."config" ?| ARRAY['hasOverride','title','stats']);
    ch := NEW."chapterId"; slide_id := NEW."id"; scope := 'CHAPTER:' || ch || ':' || slide_id; kind := 'CHAPTER';
  END IF;
  IF initial_empty AND resulting_revision = 0 THEN RETURN NEW; END IF;
  IF TG_OP <> 'INSERT' AND NOT identity_changed AND prior = resulting AND prior_revision = resulting_revision THEN RETURN NEW; END IF;
  IF resulting_revision::pg_catalog.int8 <> prior_revision::pg_catalog.int8 + 1 THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'STATS_VERSION_CONFLICT'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public."StatsChangeHistory" h WHERE h."scopeKey" = scope AND h."scopeKind" = kind
    -- xmin is a 32-bit xid; txid_current() includes the epoch. Compare low bits.
    AND h.xmin::pg_catalog.text::pg_catalog.int8 = (pg_catalog.txid_current() % 4294967296)
    AND h."chapterId" IS NOT DISTINCT FROM ch AND h."slideDefinitionId" IS NOT DISTINCT FROM slide_id
    AND h."beforeRevision" = prior_revision AND h."afterRevision" = resulting_revision
    AND h."beforeSnapshot" = prior AND h."afterSnapshot" = resulting) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'STATS_HISTORY_REQUIRED';
  END IF;
  RETURN NEW;
END $$;
CREATE CONSTRAINT TRIGGER "PlatformSettings_stats_protocol" AFTER INSERT OR UPDATE ON public."PlatformSettings" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public."release1_stats_write_guard"();
CREATE CONSTRAINT TRIGGER "SlideDefinition_stats_protocol" AFTER INSERT OR UPDATE ON public."SlideDefinition" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public."release1_stats_write_guard"();

-- The protocol updates stats BEFORE inserting history, so validate the resulting
-- revision at transaction end. Together with the write guard's OLD + 1 check,
-- this requires exactly current-before-save + 1, never an invented future slot.
CREATE FUNCTION public."release1_stats_history_insert_guard"() RETURNS pg_catalog.trigger LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE revision pg_catalog.int4; writing_xid pg_catalog.int8; resulting pg_catalog.jsonb;
BEGIN
  IF NEW."scopeKind" = 'CENTRAL' THEN
    SELECT COALESCE("centralStatsVersion",0), xmin::pg_catalog.text::pg_catalog.int8,
      public."release1_stats_projection"(pg_catalog.jsonb_build_object('centralGlobalStats',"centralGlobalStats",'centralIndiaStats',"centralIndiaStats"),true)
      INTO revision, writing_xid, resulting FROM public."PlatformSettings" WHERE "id" = 'singleton';
  ELSE
    SELECT COALESCE("statsConfigVersion",0), xmin::pg_catalog.text::pg_catalog.int8, public."release1_stats_projection"("config",false)
      INTO revision, writing_xid, resulting FROM public."SlideDefinition" WHERE "id" = NEW."slideDefinitionId" AND "chapterId" = NEW."chapterId";
  END IF;
  IF revision IS DISTINCT FROM NEW."afterRevision" OR writing_xid IS DISTINCT FROM (pg_catalog.txid_current() % 4294967296)
    OR resulting IS DISTINCT FROM NEW."afterSnapshot" THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'STATS_HISTORY_REVISION_CONFLICT';
  END IF;
  RETURN NEW;
END $$;
CREATE CONSTRAINT TRIGGER "StatsChangeHistory_insert_protocol" AFTER INSERT ON public."StatsChangeHistory" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public."release1_stats_history_insert_guard"();

-- There is no privileged protocol session setting: refuse singleton destruction
-- outright. TRUNCATE cannot select columns or rows and must always be refused.
CREATE FUNCTION public."release1_stats_settings_delete_guard"() RETURNS pg_catalog.trigger LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF TG_OP = 'TRUNCATE' OR OLD."id" = 'singleton' THEN
    RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'STATS_SETTINGS_DELETE_FORBIDDEN';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER "PlatformSettings_stats_no_delete" BEFORE DELETE ON public."PlatformSettings" FOR EACH ROW EXECUTE FUNCTION public."release1_stats_settings_delete_guard"();
CREATE TRIGGER "PlatformSettings_stats_no_truncate" BEFORE TRUNCATE ON public."PlatformSettings" FOR EACH STATEMENT EXECUTE FUNCTION public."release1_stats_settings_delete_guard"();
RESET lock_timeout;
