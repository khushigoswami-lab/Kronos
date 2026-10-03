import { Prisma, type PrismaClient } from "@prisma/client";
import { buildPreservationEnvelope, type PreservationEnvelope } from "@/lib/profile-preservation";

export type ProfileConsolidationIdentityMethod = "EXACT_DUAL_UNIQUE";

export type ProfileConsolidationIdentity = {
  sourceChapterId: string;
  sourceMemberId: string;
  sourceProfileId: string;
};

export type CanonicalProfileConsolidationIdentity = {
  canonicalChapterId: string;
  canonicalMemberId: string;
  canonicalProfileId: string;
};

/** A validated row from the immutable link plus its canonical routing facts. */
export type ProfileConsolidationLinkRecord = ProfileConsolidationIdentity & {
  id: string;
  sourceMemberChapterId: string;
  sourceProfileMemberId: string;
  canonicalChapterId: string;
  canonicalMemberId: string;
  canonicalProfileId: string;
  canonicalMemberChapterId: string;
  canonicalProfileMemberId: string;
  canonicalChapterSlug: string;
  canonicalChapterStatus: string;
  canonicalMemberStatus: string;
  evidenceManifestSha256: string;
  identityMethod: ProfileConsolidationIdentityMethod;
  createdByUserId: string;
  createdAt: Date;
};

export type ProfileConsolidationSnapshot = {
  id: string;
  chapterId: string;
  memberId: string;
  source: string;
  snapshotJson: unknown;
  triggeredAt: Date;
  submissionId: string | null;
};

export type ProfileConsolidationDraft = {
  id: string;
  memberId: string;
  revision: number;
  state: string;
  draftData: unknown;
};

type ProfileConsolidationHistoryAndDrafts = {
  sourceHistory: ProfileConsolidationSnapshot[];
  sourceDraft: ProfileConsolidationDraft | null;
  canonicalDraft: ProfileConsolidationDraft | null;
};

/**
 * The service consumes this narrow read-only port so it remains usable while
 * the additive link schema is merged independently. The production adapter is
 * below; tests deliberately use the same contract with in-memory fixtures.
 */
export interface ProfileConsolidationRepository {
  findExactActiveCanonicalLink(input: ProfileConsolidationIdentity): Promise<ProfileConsolidationLinkRecord | null>;
  findExactActiveCanonicalLinkByCanonical(input: CanonicalProfileConsolidationIdentity): Promise<ProfileConsolidationLinkRecord | null>;
  readSourceHistoryAndDrafts(link: ProfileConsolidationLinkRecord): Promise<ProfileConsolidationHistoryAndDrafts>;
}

type CanonicalProfileRoute = {
  kind: "CANONICAL_PROFILE_ROUTE";
  linkId: string;
  evidenceManifestSha256: string;
  canonical: {
    chapterId: string;
    memberId: string;
    profileId: string;
  };
  canonicalUrl: string;
};

export type PublicProfileConsolidationResolution = { kind: "NO_ALIAS" } | CanonicalProfileRoute;
type CanonicalProfileRouteData = Omit<CanonicalProfileRoute, "kind">;

export type CurrentCanonicalProfileReadAccess = {
  canonicalChapterId: string;
  canonicalMemberId: string;
  /** Set only by the caller after checking the current canonical permission or OTP grant. */
  authorized: boolean;
};

export type ProfileConsolidationContext =
  | { kind: "NO_ALIAS" }
  | { kind: "HISTORY_DENIED" }
  | { kind: "CONSOLIDATION_INTEGRITY_FAILURE" }
  | (CanonicalProfileRouteData & {
    kind: "CONSOLIDATION_CONTEXT";
    sourceHistory: ProfileConsolidationSnapshot[];
    sourceDraft: ProfileConsolidationDraft | null;
    canonicalDraft: ProfileConsolidationDraft | null;
    draftChoice: "NONE" | "SOURCE_ONLY" | "CANONICAL_ONLY" | "BOTH_RETAINED";
  });

export type PreparedPublicProfileAliasMutationConflict =
  | { kind: "NOT_ALIAS" }
  | {
    kind: "ALIAS_MUTATION_CONFLICT";
    status: 409;
    canonicalUrl: string;
    requiresCanonicalOtpReverification: true;
    sourceArchive: {
      chapterId: string;
      memberId: string;
      sourceEvent: "profile_consolidation.alias_mutation_conflict";
      envelope: PreservationEnvelope;
    };
  };

const SHA256_HEX = /^[0-9a-f]{64}$/;

function canonicalUrl(link: ProfileConsolidationLinkRecord): string {
  return `/profile/${encodeURIComponent(link.canonicalChapterSlug)}/${encodeURIComponent(link.canonicalMemberId)}`;
}

function isExactActiveLink(
  input: ProfileConsolidationIdentity,
  candidate: ProfileConsolidationLinkRecord | null,
): candidate is ProfileConsolidationLinkRecord {
  return Boolean(
    candidate
      && candidate.sourceChapterId === input.sourceChapterId
      && candidate.sourceMemberId === input.sourceMemberId
      && candidate.sourceProfileId === input.sourceProfileId
      && candidate.sourceMemberChapterId === input.sourceChapterId
      && candidate.sourceProfileMemberId === input.sourceMemberId
      && candidate.canonicalMemberChapterId === candidate.canonicalChapterId
      && candidate.canonicalProfileMemberId === candidate.canonicalMemberId
      && candidate.canonicalChapterStatus === "ACTIVE"
      && candidate.canonicalMemberStatus === "ACTIVE"
      && candidate.identityMethod === "EXACT_DUAL_UNIQUE"
      && SHA256_HEX.test(candidate.evidenceManifestSha256)
      && candidate.canonicalChapterId.length > 0
      && candidate.canonicalMemberId.length > 0
      && candidate.canonicalProfileId.length > 0
      && candidate.canonicalChapterSlug.length > 0,
  );
}

function asCanonicalRoute(link: ProfileConsolidationLinkRecord): CanonicalProfileRoute {
  return {
    kind: "CANONICAL_PROFILE_ROUTE",
    linkId: link.id,
    evidenceManifestSha256: link.evidenceManifestSha256,
    canonical: {
      chapterId: link.canonicalChapterId,
      memberId: link.canonicalMemberId,
      profileId: link.canonicalProfileId,
    },
    canonicalUrl: canonicalUrl(link),
  };
}

/**
 * Resolves aliases for public profile routes only. It cannot be used as a
 * global chapter/member resolver because the caller must supply all three
 * source identifiers from an already scoped public profile lookup.
 */
export async function resolvePublicProfileConsolidation(
  input: ProfileConsolidationIdentity,
  repository: Pick<ProfileConsolidationRepository, "findExactActiveCanonicalLink">,
): Promise<PublicProfileConsolidationResolution> {
  const candidate = await repository.findExactActiveCanonicalLink(input);
  if (!isExactActiveLink(input, candidate)) return { kind: "NO_ALIAS" };
  return asCanonicalRoute(candidate);
}

function draftChoice(
  sourceDraft: ProfileConsolidationDraft | null,
  canonicalDraft: ProfileConsolidationDraft | null,
): "NONE" | "SOURCE_ONLY" | "CANONICAL_ONLY" | "BOTH_RETAINED" {
  if (sourceDraft && canonicalDraft) return "BOTH_RETAINED";
  if (sourceDraft) return "SOURCE_ONLY";
  if (canonicalDraft) return "CANONICAL_ONLY";
  return "NONE";
}

function hasExactSourceHistory(
  source: ProfileConsolidationIdentity,
  context: ProfileConsolidationHistoryAndDrafts,
  canonicalMemberId: string,
): boolean {
  return context.sourceHistory.every((snapshot) => (
    snapshot.chapterId === source.sourceChapterId && snapshot.memberId === source.sourceMemberId
  )) && (!context.sourceDraft || context.sourceDraft.memberId === source.sourceMemberId)
    && (!context.canonicalDraft || context.canonicalDraft.memberId === canonicalMemberId);
}

/**
 * Returns immutable source history and retained draft alternatives only after
 * the caller proves current canonical read authorization. This helper does
 * not validate OTPs or roles itself and therefore never accepts old-alias
 * authorization as a canonical permission.
 */
export async function readProfileConsolidationContext(
  input: ProfileConsolidationIdentity & { access: CurrentCanonicalProfileReadAccess },
  repository: ProfileConsolidationRepository,
): Promise<ProfileConsolidationContext> {
  const source: ProfileConsolidationIdentity = {
    sourceChapterId: input.sourceChapterId,
    sourceMemberId: input.sourceMemberId,
    sourceProfileId: input.sourceProfileId,
  };
  const candidate = await repository.findExactActiveCanonicalLink(source);
  if (!isExactActiveLink(source, candidate)) return { kind: "NO_ALIAS" };

  if (
    !input.access.authorized
    || input.access.canonicalChapterId !== candidate.canonicalChapterId
    || input.access.canonicalMemberId !== candidate.canonicalMemberId
  ) {
    return { kind: "HISTORY_DENIED" };
  }

  const context = await repository.readSourceHistoryAndDrafts(candidate);
  if (!hasExactSourceHistory(source, context, candidate.canonicalMemberId)) {
    return { kind: "CONSOLIDATION_INTEGRITY_FAILURE" };
  }

  return {
    ...asCanonicalRoute(candidate),
    kind: "CONSOLIDATION_CONTEXT",
    sourceHistory: context.sourceHistory,
    sourceDraft: context.sourceDraft,
    canonicalDraft: context.canonicalDraft,
    draftChoice: draftChoice(context.sourceDraft, context.canonicalDraft),
  };
}

/**
 * Reverse lookup exists only for an already-authorized canonical profile
 * reader. It first proves the exact canonical endpoint, then reuses the
 * source-side validator so a loose inverse row cannot expose source history.
 */
export async function readCanonicalProfileConsolidationContext(
  input: CanonicalProfileConsolidationIdentity & { access: CurrentCanonicalProfileReadAccess },
  repository: ProfileConsolidationRepository,
): Promise<ProfileConsolidationContext> {
  const candidate = await repository.findExactActiveCanonicalLinkByCanonical(input);
  if (!candidate) return { kind: "NO_ALIAS" };
  const source: ProfileConsolidationIdentity = {
    sourceChapterId: candidate.sourceChapterId,
    sourceMemberId: candidate.sourceMemberId,
    sourceProfileId: candidate.sourceProfileId,
  };
  if (
    !isExactActiveLink(source, candidate)
    || candidate.canonicalChapterId !== input.canonicalChapterId
    || candidate.canonicalMemberId !== input.canonicalMemberId
    || candidate.canonicalProfileId !== input.canonicalProfileId
  ) {
    return { kind: "NO_ALIAS" };
  }
  return readProfileConsolidationContext({ ...source, access: input.access }, repository);
}

/**
 * Prepares, but does not write, the immutable source-side conflict receipt for
 * an old alias mutation. The route must first verify the SOURCE OTP/session,
 * append this envelope to the SOURCE ProfileSnapshot inside its transaction,
 * and return the 409. A canonical write always needs a new canonical OTP.
 */
export async function preparePublicProfileAliasMutationConflict(
  input: ProfileConsolidationIdentity & {
    requestId: string;
    mutationKind: "DRAFT" | "SUBMISSION";
    receivedPayload: unknown;
  },
  repository: ProfileConsolidationRepository,
): Promise<PreparedPublicProfileAliasMutationConflict> {
  if (input.requestId.length === 0 || input.requestId.length > 200) {
    throw new TypeError("Invalid profile consolidation conflict request ID");
  }

  const source: ProfileConsolidationIdentity = {
    sourceChapterId: input.sourceChapterId,
    sourceMemberId: input.sourceMemberId,
    sourceProfileId: input.sourceProfileId,
  };
  const resolution = await resolvePublicProfileConsolidation(source, repository);
  if (resolution.kind === "NO_ALIAS") return { kind: "NOT_ALIAS" };

  const envelope = buildPreservationEnvelope({
    entityKind: "PROFILE",
    entityId: source.sourceProfileId,
    revision: 0,
    requestId: input.requestId,
    payload: {
      state: "CONFLICT",
      conflict: "PROFILE_CONSOLIDATION_ALIAS_MUTATION",
      mutationKind: input.mutationKind,
      receivedPayload: input.receivedPayload,
      canonical: {
        chapterId: resolution.canonical.chapterId,
        memberId: resolution.canonical.memberId,
        profileId: resolution.canonical.profileId,
        url: resolution.canonicalUrl,
      },
      evidenceManifestSha256: resolution.evidenceManifestSha256,
    },
  });

  return {
    kind: "ALIAS_MUTATION_CONFLICT",
    status: 409,
    canonicalUrl: resolution.canonicalUrl,
    requiresCanonicalOtpReverification: true,
    sourceArchive: {
      chapterId: source.sourceChapterId,
      memberId: source.sourceMemberId,
      sourceEvent: "profile_consolidation.alias_mutation_conflict",
      envelope,
    },
  };
}

type ProfileConsolidationQueryClient = Pick<PrismaClient, "$queryRaw">;

/**
 * Prisma-model-independent production adapter. The SQL joins make a stale or
 * partially rebound link invisible, and the service repeats those checks so a
 * repository implementation can never widen routing by returning a loose row.
 */
export function createProfileConsolidationRepository(
  client: ProfileConsolidationQueryClient,
): ProfileConsolidationRepository {
  return {
    async findExactActiveCanonicalLink(input) {
      const rows = await client.$queryRaw<ProfileConsolidationLinkRecord[]>(Prisma.sql`
        SELECT
          link."id",
          link."sourceChapterId",
          link."canonicalChapterId",
          link."sourceMemberId",
          link."canonicalMemberId",
          link."sourceProfileId",
          link."canonicalProfileId",
          source_member."chapterId" AS "sourceMemberChapterId",
          source_profile."memberId" AS "sourceProfileMemberId",
          canonical_member."chapterId" AS "canonicalMemberChapterId",
          canonical_profile."memberId" AS "canonicalProfileMemberId",
          link."evidenceManifestSha256",
          link."identityMethod"::text AS "identityMethod",
          link."createdByUserId",
          link."createdAt",
          canonical_chapter."slug" AS "canonicalChapterSlug",
          canonical_chapter."status"::text AS "canonicalChapterStatus",
          canonical_member."status"::text AS "canonicalMemberStatus"
        FROM "ProfileConsolidationLink" AS link
        INNER JOIN "Chapter" AS source_chapter
          ON source_chapter."id" = link."sourceChapterId"
        INNER JOIN "Member" AS source_member
          ON source_member."id" = link."sourceMemberId"
          AND source_member."chapterId" = link."sourceChapterId"
        INNER JOIN "MemberProfile" AS source_profile
          ON source_profile."id" = link."sourceProfileId"
          AND source_profile."memberId" = link."sourceMemberId"
        INNER JOIN "Chapter" AS canonical_chapter
          ON canonical_chapter."id" = link."canonicalChapterId"
          AND canonical_chapter."status"::text = 'ACTIVE'
        INNER JOIN "Member" AS canonical_member
          ON canonical_member."id" = link."canonicalMemberId"
          AND canonical_member."chapterId" = link."canonicalChapterId"
          AND canonical_member."status"::text = 'ACTIVE'
        INNER JOIN "MemberProfile" AS canonical_profile
          ON canonical_profile."id" = link."canonicalProfileId"
          AND canonical_profile."memberId" = link."canonicalMemberId"
        WHERE link."sourceChapterId" = ${input.sourceChapterId}
          AND link."sourceMemberId" = ${input.sourceMemberId}
          AND link."sourceProfileId" = ${input.sourceProfileId}
        LIMIT 1
      `);
      return rows[0] ?? null;
    },

    async findExactActiveCanonicalLinkByCanonical(input) {
      const rows = await client.$queryRaw<ProfileConsolidationLinkRecord[]>(Prisma.sql`
        SELECT
          link."id",
          link."sourceChapterId",
          link."canonicalChapterId",
          link."sourceMemberId",
          link."canonicalMemberId",
          link."sourceProfileId",
          link."canonicalProfileId",
          source_member."chapterId" AS "sourceMemberChapterId",
          source_profile."memberId" AS "sourceProfileMemberId",
          canonical_member."chapterId" AS "canonicalMemberChapterId",
          canonical_profile."memberId" AS "canonicalProfileMemberId",
          link."evidenceManifestSha256",
          link."identityMethod"::text AS "identityMethod",
          link."createdByUserId",
          link."createdAt",
          canonical_chapter."slug" AS "canonicalChapterSlug",
          canonical_chapter."status"::text AS "canonicalChapterStatus",
          canonical_member."status"::text AS "canonicalMemberStatus"
        FROM "ProfileConsolidationLink" AS link
        INNER JOIN "Chapter" AS source_chapter
          ON source_chapter."id" = link."sourceChapterId"
        INNER JOIN "Member" AS source_member
          ON source_member."id" = link."sourceMemberId"
          AND source_member."chapterId" = link."sourceChapterId"
        INNER JOIN "MemberProfile" AS source_profile
          ON source_profile."id" = link."sourceProfileId"
          AND source_profile."memberId" = link."sourceMemberId"
        INNER JOIN "Chapter" AS canonical_chapter
          ON canonical_chapter."id" = link."canonicalChapterId"
          AND canonical_chapter."status"::text = 'ACTIVE'
        INNER JOIN "Member" AS canonical_member
          ON canonical_member."id" = link."canonicalMemberId"
          AND canonical_member."chapterId" = link."canonicalChapterId"
          AND canonical_member."status"::text = 'ACTIVE'
        INNER JOIN "MemberProfile" AS canonical_profile
          ON canonical_profile."id" = link."canonicalProfileId"
          AND canonical_profile."memberId" = link."canonicalMemberId"
        WHERE link."canonicalChapterId" = ${input.canonicalChapterId}
          AND link."canonicalMemberId" = ${input.canonicalMemberId}
          AND link."canonicalProfileId" = ${input.canonicalProfileId}
        LIMIT 1
      `);
      return rows[0] ?? null;
    },

    async readSourceHistoryAndDrafts(link) {
      const [sourceHistory, sourceDraftRows, canonicalDraftRows] = await Promise.all([
        client.$queryRaw<ProfileConsolidationSnapshot[]>(Prisma.sql`
          SELECT "id", "chapterId", "memberId", "source", "snapshotJson", "triggeredAt", "submissionId"
          FROM "ProfileSnapshot"
          WHERE "chapterId" = ${link.sourceChapterId} AND "memberId" = ${link.sourceMemberId}
          ORDER BY "triggeredAt" ASC, "id" ASC
        `),
        client.$queryRaw<ProfileConsolidationDraft[]>(Prisma.sql`
          SELECT "id", "memberId", "revision", "state"::text AS "state", "draftData"
          FROM "ProfileDraft" WHERE "memberId" = ${link.sourceMemberId}
          LIMIT 1
        `),
        client.$queryRaw<ProfileConsolidationDraft[]>(Prisma.sql`
          SELECT "id", "memberId", "revision", "state"::text AS "state", "draftData"
          FROM "ProfileDraft" WHERE "memberId" = ${link.canonicalMemberId}
          LIMIT 1
        `),
      ]);
      return {
        sourceHistory,
        sourceDraft: sourceDraftRows[0] ?? null,
        canonicalDraft: canonicalDraftRows[0] ?? null,
      };
    },
  };
}
