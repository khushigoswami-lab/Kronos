import { describe, expect, it, vi } from "vitest";
import {
  preparePublicProfileAliasMutationConflict,
  readCanonicalProfileConsolidationContext,
  readProfileConsolidationContext,
  resolvePublicProfileConsolidation,
  type ProfileConsolidationLinkRecord,
  type ProfileConsolidationRepository,
} from "../profile-consolidation";

const link: ProfileConsolidationLinkRecord = {
  id: "link-1",
  sourceChapterId: "source-chapter",
  sourceMemberChapterId: "source-chapter",
  canonicalChapterId: "canonical-chapter",
  sourceMemberId: "source-member",
  sourceProfileMemberId: "source-member",
  canonicalMemberId: "canonical/member",
  sourceProfileId: "source-profile",
  canonicalProfileId: "canonical-profile",
  canonicalMemberChapterId: "canonical-chapter",
  canonicalProfileMemberId: "canonical/member",
  canonicalChapterSlug: "canonical chapter/2026",
  canonicalChapterStatus: "ACTIVE",
  canonicalMemberStatus: "ACTIVE",
  evidenceManifestSha256: "a".repeat(64),
  identityMethod: "EXACT_DUAL_UNIQUE",
  createdByUserId: "admin-1",
  createdAt: new Date("2026-10-03T00:00:00.000Z"),
};

function repository(overrides: Partial<ProfileConsolidationRepository> = {}): ProfileConsolidationRepository {
  return {
    findExactActiveCanonicalLink: vi.fn().mockResolvedValue(link),
    findExactActiveCanonicalLinkByCanonical: vi.fn().mockResolvedValue(link),
    readSourceHistoryAndDrafts: vi.fn().mockResolvedValue({
      sourceHistory: [{
        id: "snapshot-1",
        chapterId: "source-chapter",
        memberId: "source-member",
        source: "preservation_v1:submission.pending",
        snapshotJson: { retained: true },
        triggeredAt: new Date("2026-10-02T00:00:00.000Z"),
        submissionId: "submission-1",
      }],
      sourceDraft: { id: "source-draft", memberId: "source-member", revision: 4, state: "EDITING", draftData: { source: true } },
      canonicalDraft: { id: "canonical-draft", memberId: "canonical/member", revision: 2, state: "EDITING", draftData: { canonical: true } },
    }),
    ...overrides,
  };
}

const source = {
  sourceChapterId: "source-chapter",
  sourceMemberId: "source-member",
  sourceProfileId: "source-profile",
};

describe("profile consolidation public routing", () => {
  it("returns an exact active canonical route with only an encoded same-origin path", async () => {
    const result = await resolvePublicProfileConsolidation(source, repository());

    expect(result).toEqual({
      kind: "CANONICAL_PROFILE_ROUTE",
      linkId: "link-1",
      evidenceManifestSha256: "a".repeat(64),
      canonical: {
        chapterId: "canonical-chapter",
        memberId: "canonical/member",
        profileId: "canonical-profile",
      },
      canonicalUrl: "/profile/canonical%20chapter%2F2026/canonical%2Fmember",
    });
  });

  it.each([
    { sourceChapterId: "foreign-chapter" },
    { sourceMemberId: "foreign-member" },
    { sourceProfileId: "foreign-profile" },
    { sourceMemberChapterId: "foreign-chapter" },
    { sourceProfileMemberId: "foreign-member" },
    { canonicalMemberChapterId: "foreign-chapter" },
    { canonicalProfileMemberId: "foreign-member" },
    { canonicalMemberStatus: "INACTIVE" },
    { canonicalChapterStatus: "INACTIVE" },
  ])("denies routing when the repository row violates a required binding: %o", async (override) => {
    const result = await resolvePublicProfileConsolidation(source, repository({
      findExactActiveCanonicalLink: vi.fn().mockResolvedValue({ ...link, ...override }),
    }));

    expect(result).toEqual({ kind: "NO_ALIAS" });
  });
});

describe("profile consolidation context", () => {
  it("requires the exact current canonical endpoint before it reads retained source history", async () => {
    const repo = repository();
    await expect(readCanonicalProfileConsolidationContext({
      canonicalChapterId: "canonical-chapter",
      canonicalMemberId: "canonical/member",
      canonicalProfileId: "canonical-profile",
      access: { canonicalChapterId: "canonical-chapter", canonicalMemberId: "canonical/member", authorized: true },
    }, repo)).resolves.toMatchObject({ kind: "CONSOLIDATION_CONTEXT", draftChoice: "BOTH_RETAINED" });

    await expect(readCanonicalProfileConsolidationContext({
      canonicalChapterId: "canonical-chapter",
      canonicalMemberId: "foreign-member",
      canonicalProfileId: "canonical-profile",
      access: { canonicalChapterId: "canonical-chapter", canonicalMemberId: "foreign-member", authorized: true },
    }, repo)).resolves.toEqual({ kind: "NO_ALIAS" });
    expect(repo.readSourceHistoryAndDrafts).toHaveBeenCalledTimes(1);
  });

  it("does not expose source history or drafts without current canonical read authorization", async () => {
    const repo = repository();
    const result = await readProfileConsolidationContext({
      ...source,
      access: { canonicalChapterId: "canonical-chapter", canonicalMemberId: "canonical/member", authorized: false },
    }, repo);

    expect(result).toEqual({ kind: "HISTORY_DENIED" });
    expect(repo.readSourceHistoryAndDrafts).not.toHaveBeenCalled();
  });

  it("retains source immutable history and both draft heads for a current canonical reader to choose", async () => {
    const result = await readProfileConsolidationContext({
      ...source,
      access: { canonicalChapterId: "canonical-chapter", canonicalMemberId: "canonical/member", authorized: true },
    }, repository());

    expect(result).toMatchObject({
      kind: "CONSOLIDATION_CONTEXT",
      draftChoice: "BOTH_RETAINED",
      sourceHistory: [{ id: "snapshot-1", memberId: "source-member", snapshotJson: { retained: true } }],
      sourceDraft: { id: "source-draft", memberId: "source-member" },
      canonicalDraft: { id: "canonical-draft", memberId: "canonical/member" },
    });
  });
});

describe("old alias mutation conflicts", () => {
  it("prepares a SOURCE immutable archive and 409 canonical route without a canonical write or inherited OTP", async () => {
    const result = await preparePublicProfileAliasMutationConflict({
      ...source,
      requestId: "old-otp-write-1",
      mutationKind: "SUBMISSION",
      receivedPayload: { displayFirstName: "Old alias payload" },
    }, repository());

    expect(result).toMatchObject({
      kind: "ALIAS_MUTATION_CONFLICT",
      status: 409,
      canonicalUrl: "/profile/canonical%20chapter%2F2026/canonical%2Fmember",
      requiresCanonicalOtpReverification: true,
      sourceArchive: {
        chapterId: "source-chapter",
        memberId: "source-member",
        sourceEvent: "profile_consolidation.alias_mutation_conflict",
        envelope: {
          entityKind: "PROFILE",
          entityId: "source-profile",
          requestId: "old-otp-write-1",
          payload: {
            state: "CONFLICT",
            mutationKind: "SUBMISSION",
            receivedPayload: { displayFirstName: "Old alias payload" },
          },
        },
      },
    });
  });
});
