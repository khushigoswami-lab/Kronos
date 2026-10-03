-- Additive public-profile-only chapter alias authority. No mappings/archive or other data seeded.
CREATE TABLE "ProfileConsolidationChapterLink" (
  "id" TEXT NOT NULL,
  "sourceChapterId" TEXT NOT NULL,
  "canonicalChapterId" TEXT NOT NULL,
  "evidenceManifestSha256" TEXT NOT NULL,
  "identityMethod" TEXT NOT NULL,
  "sourceMemberCount" INTEGER NOT NULL,
  "matchedMemberCount" INTEGER NOT NULL,
  "unmatchedMemberCount" INTEGER NOT NULL,
  "createdByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProfileConsolidationChapterLink_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProfileConsolidationChapterLink_distinct" CHECK ("sourceChapterId"<>"canonicalChapterId"),
  CONSTRAINT "ProfileConsolidationChapterLink_evidence_sha" CHECK ("evidenceManifestSha256"~'^[0-9a-f]{64}$'),
  CONSTRAINT "ProfileConsolidationChapterLink_method" CHECK ("identityMethod"='EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION'),
  CONSTRAINT "ProfileConsolidationChapterLink_counts" CHECK ("sourceMemberCount">=0 AND "matchedMemberCount">=0 AND "unmatchedMemberCount">=0 AND "sourceMemberCount"="matchedMemberCount"+"unmatchedMemberCount"),
  CONSTRAINT "ProfileConsolidationChapterLink_source_fkey" FOREIGN KEY ("sourceChapterId") REFERENCES "Chapter"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "ProfileConsolidationChapterLink_target_fkey" FOREIGN KEY ("canonicalChapterId") REFERENCES "Chapter"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "ProfileConsolidationChapterLink_actor_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "ProfileConsolidationChapterLink_sourceChapterId_key" ON "ProfileConsolidationChapterLink"("sourceChapterId");
CREATE INDEX "ProfileConsolidationChapterLink_canonicalChapterId_idx" ON "ProfileConsolidationChapterLink"("canonicalChapterId");

CREATE FUNCTION "profile_chapter_alias_guard_v1"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor_ok BOOLEAN; source_exists BOOLEAN; target_ok BOOLEAN;
BEGIN
  IF TG_OP<>'INSERT' THEN
    RAISE EXCEPTION 'Public profile chapter alias evidence is immutable';
  END IF;
  -- Lock both chapter endpoints in stable order, serializing concurrent reverse/chaining inserts.
  PERFORM pg_advisory_xact_lock(hashtextextended('profile-chapter-alias:'||endpoint,0)) FROM
    (SELECT NEW."sourceChapterId" AS endpoint UNION SELECT NEW."canonicalChapterId") endpoints ORDER BY endpoint;
  IF EXISTS (SELECT 1 FROM "ProfileConsolidationChapterLink" WHERE
      "canonicalChapterId"=NEW."sourceChapterId" OR "sourceChapterId"=NEW."canonicalChapterId") THEN
    RAISE EXCEPTION 'Public profile chapter aliases cannot reverse or chain';
  END IF;
  SELECT role='SUPER_ADMIN' AND status='ACTIVE' AND NOT "activationPending" INTO actor_ok
    FROM "User" WHERE id=NEW."createdByUserId" FOR SHARE;
  IF actor_ok IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Public profile chapter alias requires a current active super administrator';
  END IF;
  SELECT true INTO source_exists FROM "Chapter" WHERE id=NEW."sourceChapterId" FOR SHARE;
  SELECT status='ACTIVE' INTO target_ok FROM "Chapter" WHERE id=NEW."canonicalChapterId" FOR SHARE;
  IF source_exists IS DISTINCT FROM true OR target_ok IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Public profile chapter alias requires exact source and active canonical chapter';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "profile_chapter_alias_guard" BEFORE INSERT OR UPDATE OR DELETE ON "ProfileConsolidationChapterLink"
  FOR EACH ROW EXECUTE FUNCTION "profile_chapter_alias_guard_v1"();
