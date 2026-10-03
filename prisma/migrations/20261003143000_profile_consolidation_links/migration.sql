-- Additive only. No production mappings or chapter archival are seeded here.
CREATE TABLE "ProfileConsolidationLink" (
  "id" TEXT NOT NULL,
  "sourceChapterId" TEXT NOT NULL,
  "canonicalChapterId" TEXT NOT NULL,
  "sourceMemberId" TEXT NOT NULL,
  "canonicalMemberId" TEXT NOT NULL,
  "sourceProfileId" TEXT NOT NULL,
  "canonicalProfileId" TEXT NOT NULL,
  "evidenceManifestSha256" TEXT NOT NULL,
  "identityMethod" TEXT NOT NULL,
  "createdByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProfileConsolidationLink_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProfileConsolidationLink_distinct_endpoints" CHECK (
    "sourceChapterId"<>"canonicalChapterId" AND
    "sourceMemberId"<>"canonicalMemberId" AND
    "sourceProfileId"<>"canonicalProfileId"
  ),
  CONSTRAINT "ProfileConsolidationLink_identity_method" CHECK ("identityMethod"='EXACT_DUAL_UNIQUE'),
  CONSTRAINT "ProfileConsolidationLink_evidence_sha" CHECK ("evidenceManifestSha256"~'^[0-9a-f]{64}$'),
  CONSTRAINT "ProfileConsolidationLink_sourceChapterId_fkey" FOREIGN KEY ("sourceChapterId") REFERENCES "Chapter"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "ProfileConsolidationLink_canonicalChapterId_fkey" FOREIGN KEY ("canonicalChapterId") REFERENCES "Chapter"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "ProfileConsolidationLink_sourceMemberId_fkey" FOREIGN KEY ("sourceMemberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "ProfileConsolidationLink_canonicalMemberId_fkey" FOREIGN KEY ("canonicalMemberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "ProfileConsolidationLink_sourceProfileId_fkey" FOREIGN KEY ("sourceProfileId") REFERENCES "MemberProfile"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "ProfileConsolidationLink_canonicalProfileId_fkey" FOREIGN KEY ("canonicalProfileId") REFERENCES "MemberProfile"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "ProfileConsolidationLink_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "ProfileConsolidationLink_sourceMemberId_key" ON "ProfileConsolidationLink"("sourceMemberId");
CREATE UNIQUE INDEX "ProfileConsolidationLink_canonicalMemberId_key" ON "ProfileConsolidationLink"("canonicalMemberId");
CREATE UNIQUE INDEX "ProfileConsolidationLink_sourceProfileId_key" ON "ProfileConsolidationLink"("sourceProfileId");
CREATE UNIQUE INDEX "ProfileConsolidationLink_canonicalProfileId_key" ON "ProfileConsolidationLink"("canonicalProfileId");
CREATE INDEX "ProfileConsolidationLink_canonicalChapterId_idx" ON "ProfileConsolidationLink"("canonicalChapterId");
CREATE INDEX "ProfileConsolidationLink_sourceChapterId_idx" ON "ProfileConsolidationLink"("sourceChapterId");

CREATE FUNCTION "profile_consolidation_link_guard_v1"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source_owner TEXT; canonical_owner TEXT; actor_ok BOOLEAN; target_ok BOOLEAN;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Profile consolidation identity evidence is immutable';
  END IF;
  -- Same deterministic endpoint locks as the preservation services.
  PERFORM pg_advisory_xact_lock(hashtextextended(endpoint,0)) FROM
    (SELECT NEW."sourceChapterId"||':'||NEW."sourceMemberId" AS endpoint
     UNION SELECT NEW."canonicalChapterId"||':'||NEW."canonicalMemberId") endpoints ORDER BY endpoint;
  IF EXISTS (
    SELECT 1 FROM "ProfileConsolidationLink" WHERE
      "canonicalMemberId"=NEW."sourceMemberId" OR "sourceMemberId"=NEW."canonicalMemberId" OR
      "canonicalProfileId"=NEW."sourceProfileId" OR "sourceProfileId"=NEW."canonicalProfileId"
  ) THEN
    RAISE EXCEPTION 'Profile consolidation endpoint already participates in the opposite direction';
  END IF;
  SELECT role='SUPER_ADMIN' AND status='ACTIVE' AND NOT "activationPending" INTO actor_ok
    FROM "User" WHERE id=NEW."createdByUserId" FOR SHARE;
  IF actor_ok IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Profile consolidation requires a current active super administrator';
  END IF;
  SELECT m."chapterId" INTO source_owner FROM "Member" m JOIN "MemberProfile" p ON p."memberId"=m.id
    WHERE m.id=NEW."sourceMemberId" AND p.id=NEW."sourceProfileId" FOR SHARE OF m,p;
  SELECT m."chapterId", (m.status='ACTIVE' AND c.status='ACTIVE') INTO canonical_owner,target_ok
    FROM "Member" m JOIN "MemberProfile" p ON p."memberId"=m.id JOIN "Chapter" c ON c.id=m."chapterId"
    WHERE m.id=NEW."canonicalMemberId" AND p.id=NEW."canonicalProfileId" FOR SHARE OF m,p,c;
  IF source_owner IS DISTINCT FROM NEW."sourceChapterId" OR canonical_owner IS DISTINCT FROM NEW."canonicalChapterId" THEN
    RAISE EXCEPTION 'Profile consolidation profile ownership must match both exact chapter/member endpoints';
  END IF;
  IF target_ok IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Profile consolidation requires an active canonical chapter and member';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "profile_consolidation_link_guard"
  BEFORE INSERT OR UPDATE OR DELETE ON "ProfileConsolidationLink"
  FOR EACH ROW EXECUTE FUNCTION "profile_consolidation_link_guard_v1"();
