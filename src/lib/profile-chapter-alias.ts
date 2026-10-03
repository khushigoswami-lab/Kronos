import { Prisma, type PrismaClient } from "@prisma/client";

export type PublicProfileChapterAliasDecision =
  | { kind: "RETAIN_SOURCE" }
  | { kind: "CANONICAL_REDIRECT"; canonicalUrl: string };

export type ProfileConsolidationChapterLinkRow = {
  id: string;
  sourceChapterId: string;
  canonicalChapterId: string;
  evidenceManifestSha256: string;
  identityMethod: string;
  sourceMemberCount: number;
  matchedMemberCount: number;
  unmatchedMemberCount: number;
  createdByUserId: string;
  createdAt: Date;
  canonicalChapterSlug: string | null;
  canonicalChapterStatus: string | null;
  chainedTargetLinkId: string | null;
};

const SHA256_LOWER_HEX = /^[0-9a-f]{64}$/;
const EXPECTED_IDENTITY_METHOD = "EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION";

export function isValidChapterAlias(
  sourceChapterId: string,
  candidate: ProfileConsolidationChapterLinkRow | null | undefined,
): candidate is ProfileConsolidationChapterLinkRow & { canonicalChapterSlug: string } {
  if (!candidate) return false;

  if (typeof candidate.sourceChapterId !== "string" || candidate.sourceChapterId !== sourceChapterId) {
    return false;
  }

  if (
    typeof candidate.canonicalChapterId !== "string" ||
    candidate.canonicalChapterId.length === 0 ||
    candidate.canonicalChapterId === sourceChapterId
  ) {
    return false;
  }

  if (candidate.chainedTargetLinkId) {
    return false;
  }

  if (candidate.identityMethod !== EXPECTED_IDENTITY_METHOD) {
    return false;
  }

  if (
    typeof candidate.evidenceManifestSha256 !== "string" ||
    !SHA256_LOWER_HEX.test(candidate.evidenceManifestSha256)
  ) {
    return false;
  }

  if (
    typeof candidate.sourceMemberCount !== "number" ||
    !Number.isInteger(candidate.sourceMemberCount) ||
    candidate.sourceMemberCount < 0 ||
    typeof candidate.matchedMemberCount !== "number" ||
    !Number.isInteger(candidate.matchedMemberCount) ||
    candidate.matchedMemberCount < 0 ||
    typeof candidate.unmatchedMemberCount !== "number" ||
    !Number.isInteger(candidate.unmatchedMemberCount) ||
    candidate.unmatchedMemberCount < 0 ||
    candidate.sourceMemberCount !== candidate.matchedMemberCount + candidate.unmatchedMemberCount
  ) {
    return false;
  }

  if (candidate.canonicalChapterStatus !== "ACTIVE") {
    return false;
  }

  if (
    typeof candidate.canonicalChapterSlug !== "string" ||
    candidate.canonicalChapterSlug.trim().length === 0
  ) {
    return false;
  }

  return true;
}

/**
 * Resolves explicit chapter-level profile alias for public profile routes.
 * Uses exact source chapter ID, queries parameterized SQL, and enforces
 * all provenance and immutability invariants.
 */
export async function resolvePublicProfileChapterAlias(
  sourceChapterId: string,
  client: Pick<PrismaClient, "$queryRaw">,
): Promise<PublicProfileChapterAliasDecision> {
  if (typeof sourceChapterId !== "string" || sourceChapterId.trim().length === 0) {
    return { kind: "RETAIN_SOURCE" };
  }

  const rows = await client.$queryRaw<ProfileConsolidationChapterLinkRow[]>(Prisma.sql`
    SELECT
      link."id",
      link."sourceChapterId",
      link."canonicalChapterId",
      link."evidenceManifestSha256",
      link."identityMethod"::text AS "identityMethod",
      link."sourceMemberCount",
      link."matchedMemberCount",
      link."unmatchedMemberCount",
      link."createdByUserId",
      link."createdAt",
      canonical_chapter."slug" AS "canonicalChapterSlug",
      canonical_chapter."status"::text AS "canonicalChapterStatus",
      chained."id" AS "chainedTargetLinkId"
    FROM "ProfileConsolidationChapterLink" AS link
    LEFT JOIN "Chapter" AS canonical_chapter
      ON canonical_chapter."id" = link."canonicalChapterId"
    LEFT JOIN "ProfileConsolidationChapterLink" AS chained
      ON chained."sourceChapterId" = link."canonicalChapterId"
    WHERE link."sourceChapterId" = ${sourceChapterId}
    LIMIT 1
  `);

  const row = rows[0];
  if (!isValidChapterAlias(sourceChapterId, row)) {
    return { kind: "RETAIN_SOURCE" };
  }

  return {
    kind: "CANONICAL_REDIRECT",
    canonicalUrl: `/profile/${encodeURIComponent(row.canonicalChapterSlug)}`,
  };
}
