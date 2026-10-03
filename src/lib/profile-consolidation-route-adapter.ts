import {
  createProfileConsolidationRepository,
  preparePublicProfileAliasMutationConflict,
  resolvePublicProfileConsolidation,
  type ProfileConsolidationIdentity,
  type ProfileConsolidationRepository,
  type PreparedPublicProfileAliasMutationConflict,
} from "@/lib/profile-consolidation";
import type { PrismaClient } from "@prisma/client";

export type PublicProfileAliasRepository = Pick<
  ProfileConsolidationRepository,
  "findExactActiveCanonicalLink"
>;

export type PublicProfileAliasRouteDecision =
  | { kind: "RETAIN_SOURCE" }
  | { kind: "CANONICAL_REDIRECT"; canonicalUrl: string };

export type ScopedPublicProfileAliasRouteDecision =
  | { kind: "RETAIN_SOURCE" }
  | { kind: "CANONICAL_REDIRECT"; canonicalUrl: string; sourceProfileId: string };

type ProfileConsolidationRouteClient = Pick<PrismaClient, "$queryRaw">;
type ScopedPublicProfileAliasClient = ProfileConsolidationRouteClient & Pick<PrismaClient, "memberProfile">;

/**
 * This adapter deliberately accepts the source chapter, member, and profile IDs
 * obtained by the already-scoped caller. It never resolves an alias by name,
 * token, or contact field, and it returns no canonical private data.
 */
export async function resolvePublicProfileAliasRoute(
  source: ProfileConsolidationIdentity,
  repository: PublicProfileAliasRepository,
): Promise<PublicProfileAliasRouteDecision> {
  const resolution = await resolvePublicProfileConsolidation(source, repository);
  if (resolution.kind === "NO_ALIAS") return { kind: "RETAIN_SOURCE" };
  return { kind: "CANONICAL_REDIRECT", canonicalUrl: resolution.canonicalUrl };
}

/**
 * Production boundary for a route that has already proved the source chapter
 * and member nesting. The three immutable IDs are the only alias inputs;
 * chapter token, member name, recipient, and submitted body never participate
 * in mapping resolution.
 */
export async function resolvePublicProfileAliasWithPrisma(
  source: ProfileConsolidationIdentity,
  client: ProfileConsolidationRouteClient,
): Promise<PublicProfileAliasRouteDecision> {
  return resolvePublicProfileAliasRoute(source, createProfileConsolidationRepository(client));
}

/**
 * Resolves the profile only after the route has scoped the source member to a
 * source chapter. A missing profile intentionally remains a legacy source
 * route; no name or contact fallback is permitted.
 */
export async function resolvePublicProfileAliasForScopedMember(
  input: Pick<ProfileConsolidationIdentity, "sourceChapterId" | "sourceMemberId">,
  client: ScopedPublicProfileAliasClient,
): Promise<ScopedPublicProfileAliasRouteDecision> {
  const sourceProfile = await client.memberProfile.findUnique({
    where: { memberId: input.sourceMemberId },
    select: { id: true },
  });
  if (!sourceProfile) return { kind: "RETAIN_SOURCE" };

  const decision = await resolvePublicProfileAliasWithPrisma({
    ...input,
    sourceProfileId: sourceProfile.id,
  }, client);
  if (decision.kind === "RETAIN_SOURCE") return decision;
  return { ...decision, sourceProfileId: sourceProfile.id };
}

/**
 * Builds a source-side conflict envelope only after a route has already
 * authorized the source request. This adapter deliberately has no OTP or
 * grant inputs, so it cannot turn a source grant into a canonical grant.
 */
export async function preparePublicProfileAliasMutationConflictWithPrisma(
  input: ProfileConsolidationIdentity & {
    requestId: string;
    mutationKind: "DRAFT" | "SUBMISSION";
    receivedPayload: unknown;
  },
  client: ProfileConsolidationRouteClient,
): Promise<PreparedPublicProfileAliasMutationConflict> {
  return preparePublicProfileAliasMutationConflict(input, createProfileConsolidationRepository(client));
}
