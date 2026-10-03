import { describe, expect, it, vi } from "vitest";
import {
  resolvePublicProfileAliasForScopedMember,
  resolvePublicProfileAliasRoute,
  type PublicProfileAliasRepository,
} from "../profile-consolidation-route-adapter";
import type { ProfileConsolidationLinkRecord } from "../profile-consolidation";

const link: ProfileConsolidationLinkRecord = {
  id: "link-1",
  sourceChapterId: "source-chapter",
  sourceMemberChapterId: "source-chapter",
  sourceMemberId: "source-member",
  sourceProfileMemberId: "source-member",
  sourceProfileId: "source-profile",
  canonicalChapterId: "canonical-chapter",
  canonicalMemberId: "canonical-member",
  canonicalProfileId: "canonical-profile",
  canonicalMemberChapterId: "canonical-chapter",
  canonicalProfileMemberId: "canonical-member",
  canonicalChapterSlug: "canonical-chapter",
  canonicalChapterStatus: "ACTIVE",
  canonicalMemberStatus: "ACTIVE",
  evidenceManifestSha256: "a".repeat(64),
  identityMethod: "EXACT_DUAL_UNIQUE",
  createdByUserId: "actor",
  createdAt: new Date("2026-10-03T00:00:00.000Z"),
};

function repository(record: ProfileConsolidationLinkRecord | null): PublicProfileAliasRepository {
  return { findExactActiveCanonicalLink: vi.fn().mockResolvedValue(record) };
}

describe("public profile consolidation route adapter", () => {
  it("uses only the profile obtained from an already-scoped source member", async () => {
    const client = {
      memberProfile: { findUnique: vi.fn().mockResolvedValue({ id: "source-profile" }) },
      $queryRaw: vi.fn().mockResolvedValue([link]),
    };
    await expect(resolvePublicProfileAliasForScopedMember({
      sourceChapterId: "source-chapter", sourceMemberId: "source-member",
    }, client as never)).resolves.toEqual({
      kind: "CANONICAL_REDIRECT", canonicalUrl: "/profile/canonical-chapter/canonical-member", sourceProfileId: "source-profile",
    });
    expect(client.memberProfile.findUnique).toHaveBeenCalledWith({
      where: { memberId: "source-member" }, select: { id: true },
    });
  });

  it("retains a source route without a profile instead of guessing an identity", async () => {
    const client = {
      memberProfile: { findUnique: vi.fn().mockResolvedValue(null) },
      $queryRaw: vi.fn(),
    };
    await expect(resolvePublicProfileAliasForScopedMember({
      sourceChapterId: "source-chapter", sourceMemberId: "source-member",
    }, client as never)).resolves.toEqual({ kind: "RETAIN_SOURCE" });
    expect(client.$queryRaw).not.toHaveBeenCalled();
  });

  it("redirects a fully bound old public profile only to the immutable canonical member route", async () => {
    await expect(resolvePublicProfileAliasRoute({
      sourceChapterId: "source-chapter",
      sourceMemberId: "source-member",
      sourceProfileId: "source-profile",
    }, repository(link))).resolves.toEqual({
      kind: "CANONICAL_REDIRECT",
      canonicalUrl: "/profile/canonical-chapter/canonical-member",
    });
  });

  it("retains the source route when no immutable exact mapping exists", async () => {
    await expect(resolvePublicProfileAliasRoute({
      sourceChapterId: "source-chapter",
      sourceMemberId: "source-member",
      sourceProfileId: "source-profile",
    }, repository(null))).resolves.toEqual({ kind: "RETAIN_SOURCE" });
  });

  it("does not redirect a link whose source profile belongs to another source member", async () => {
    await expect(resolvePublicProfileAliasRoute({
      sourceChapterId: "source-chapter",
      sourceMemberId: "source-member",
      sourceProfileId: "source-profile",
    }, repository({ ...link, sourceProfileMemberId: "foreign-member" }))).resolves.toEqual({ kind: "RETAIN_SOURCE" });
  });
});
