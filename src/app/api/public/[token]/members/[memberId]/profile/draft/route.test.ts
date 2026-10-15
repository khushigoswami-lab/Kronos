import { publicPinTestRequest, withTestPublicPin } from "@/test/public-pin-fixture";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    member: { findFirst: vi.fn() },
    memberProfile: { findFirst: vi.fn() },
    profileDraft: { findUnique: vi.fn() },
    $transaction: vi.fn(),
  },
}));
vi.mock("@/lib/public-token", () => ({ resolveChapterByToken: vi.fn() }));
vi.mock("@/lib/profile-access", () => ({ requireProfileAccess: vi.fn() }));
vi.mock("@/lib/profile-preservation", async () => {
  const actual = await vi.importActual<typeof import("@/lib/profile-preservation")>("@/lib/profile-preservation");
  return {
    ...actual,
    appendProfileRevision: vi.fn(),
    canonicalJsonSha256: vi.fn((val: any) => {
      if (val && typeof val === "object" && "legacy" in (val as Record<string, unknown>)) {
        return "legacy-hash";
      }
      return actual.canonicalJsonSha256(val);
    }),
    saveProfileDraftRevision: vi.fn(),
  };
});
vi.mock("@/lib/profile-consolidation-route-adapter", () => ({
  resolvePublicProfileAliasForScopedMember: vi.fn(),
  preparePublicProfileAliasMutationConflictWithPrisma: vi.fn(),
}));
vi.mock("@/lib/profile-consolidation", () => ({
  createProfileConsolidationRepository: vi.fn((client) => ({ client })),
  readCanonicalProfileConsolidationContext: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { resolveChapterByToken } from "@/lib/public-token";
import { requireProfileAccess } from "@/lib/profile-access";
import { appendProfileRevision, saveProfileDraftRevision } from "@/lib/profile-preservation";
import {
  preparePublicProfileAliasMutationConflictWithPrisma,
  resolvePublicProfileAliasForScopedMember,
} from "@/lib/profile-consolidation-route-adapter";
import {
  createProfileConsolidationRepository,
  readCanonicalProfileConsolidationContext,
} from "@/lib/profile-consolidation";
import { GET, PUT } from "./route";

const params = { params: Promise.resolve({ token: "token", memberId: "member-1" }) };
const AuthorizedNextRequest = publicPinTestRequest("chapter-1");
const request = (body?: unknown) => new AuthorizedNextRequest("http://localhost/draft", {
  method: body === undefined ? "GET" : "PUT",
  headers: { "content-type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const saved = { ok: true as const, entityId: "draft-1", revision: 1, replayed: false };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin({ id: "chapter-1", status: "ACTIVE", settings: {} } as never));
  vi.mocked(prisma.member.findFirst).mockResolvedValue({ id: "member-1", email: "sasha@example.com", status: "ACTIVE" } as never);
  vi.mocked(prisma.memberProfile.findFirst).mockResolvedValue({ id: "profile-1" } as never);
  vi.mocked(readCanonicalProfileConsolidationContext).mockResolvedValue({ kind: "NO_ALIAS" } as never);
  vi.mocked(requireProfileAccess).mockResolvedValue({ ok: true, required: false } as never);
  vi.mocked(resolvePublicProfileAliasForScopedMember).mockResolvedValue({ kind: "RETAIN_SOURCE" });
  vi.mocked(saveProfileDraftRevision).mockResolvedValue(saved);
  vi.mocked(prisma.$transaction).mockImplementation(async (callback: any) => callback({}));
});

describe("profile draft preservation adapter", () => {
  it("exposes only an EDITING draft and reports a sealed head separately", async () => {
    vi.mocked(prisma.profileDraft.findUnique).mockResolvedValue({ id: "sealed", revision: 5, state: "SUBMITTED" } as never);
    const response = await GET(request(), params);
    expect(await response.json()).toEqual({
      data: null, updatedAt: null, draftId: null, revision: null,
      closedDraft: { id: "sealed", revision: 5, state: "SUBMITTED" },
      consolidatedDraft: null,
    });
  });

  it("returns an editable legacy-compatible unique head", async () => {
    const updatedAt = new Date("2026-10-03T10:00:00Z");
    vi.mocked(prisma.profileDraft.findUnique).mockResolvedValue({
      id: "draft-1", revision: 3, state: "EDITING", draftData: { field: "value" }, updatedAt,
    } as never);
    const response = await GET(request(), params);
    expect(await response.json()).toEqual({
      data: { field: "value" }, updatedAt: updatedAt.toISOString(), draftId: "draft-1", revision: 3, closedDraft: null,
      consolidatedDraft: null,
    });
  });

  it("rejects malformed draft data before a preservation write", async () => {
    const response = await PUT(request({ draftData: "wrong" }), params);
    expect(response.status).toBe(400);
    expect(saveProfileDraftRevision).not.toHaveBeenCalled();
  });

  it("returns an access denial before saving a draft", async () => {
    vi.mocked(requireProfileAccess).mockResolvedValue({
      ok: false, response: NextResponse.json({ error: "Profile verification is required" }, { status: 401 }),
    } as never);
    const response = await PUT(request({ draftData: {} }), params);
    expect(response.status).toBe(401);
    expect(saveProfileDraftRevision).not.toHaveBeenCalled();
  });

  it("retains a validated legacy body through the first-server adapter", async () => {
    const response = await PUT(request({ otpCode: "legacy-value", draftData: { legacy: true } }), params);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { id: "draft-1", memberId: "member-1", revision: 1, replayed: false } });
    expect(saveProfileDraftRevision).toHaveBeenCalledWith({}, expect.objectContaining({
      requestId: "legacy:draft:legacy-hash", legacy: true,
    }));
  });

  it("rejects foreign tokens and missing active members before access", async () => {
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin(null));
    expect((await PUT(request({ draftData: {} }), params)).status).toBe(404);
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin({ id: "chapter-1", status: "ACTIVE", settings: {} } as never));
    vi.mocked(prisma.member.findFirst).mockResolvedValue(null);
    expect((await PUT(request({ draftData: {} }), params)).status).toBe(404);
    expect(requireProfileAccess).not.toHaveBeenCalled();
  });

  it("returns recoverable 409 for a delayed sealed-draft autosave", async () => {
    vi.mocked(saveProfileDraftRevision).mockResolvedValue({ ok: false, status: 409, currentRevision: 5, recoverable: true });
    const response = await PUT(request({ draftData: { late: true }, draftId: "sealed", expectedRevision: 5, requestId: "late-1" }), params);
    expect(response.status).toBe(409);
    expect(saveProfileDraftRevision).toHaveBeenCalledWith({}, expect.objectContaining({
      chapterId: "chapter-1", memberId: "member-1", draftId: "sealed", requestId: "late-1",
    }));
  });

  it("archives an authorized mapped source autosave and never mutates a canonical draft", async () => {
    vi.mocked(resolvePublicProfileAliasForScopedMember).mockResolvedValue({
      kind: "CANONICAL_REDIRECT", canonicalUrl: "/profile/canonical/member", sourceProfileId: "source-profile",
    });
    vi.mocked(preparePublicProfileAliasMutationConflictWithPrisma).mockResolvedValue({
      kind: "ALIAS_MUTATION_CONFLICT", status: 409, canonicalUrl: "/profile/canonical/member",
      requiresCanonicalOtpReverification: true,
      sourceArchive: { chapterId: "chapter-1", memberId: "member-1", sourceEvent: "profile_consolidation.alias_mutation_conflict", envelope: {} as never },
    });
    const response = await PUT(request({ requestId: "late-1", draftData: { retained: true } }), params);
    expect(response.status).toBe(409);
    expect(appendProfileRevision).toHaveBeenCalledOnce();
    expect(saveProfileDraftRevision).not.toHaveBeenCalled();
  });

  it("returns consolidatedDraft: null when no alias link exists", async () => {
    vi.mocked(readCanonicalProfileConsolidationContext).mockResolvedValue({ kind: "NO_ALIAS" } as never);
    const response = await GET(request(), params);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.consolidatedDraft).toBeNull();
    expect(body).toHaveProperty("data");
    expect(body).toHaveProperty("updatedAt");
    expect(body).toHaveProperty("draftId");
    expect(body).toHaveProperty("revision");
    expect(body).toHaveProperty("closedDraft");
  });

  it("returns consolidatedDraft: null when canonical memberProfile is not found", async () => {
    vi.mocked(prisma.memberProfile.findFirst).mockResolvedValue(null);
    const response = await GET(request(), params);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.consolidatedDraft).toBeNull();
    expect(readCanonicalProfileConsolidationContext).not.toHaveBeenCalled();
  });

  it("returns 409 when consolidation context reports integrity failure", async () => {
    vi.mocked(readCanonicalProfileConsolidationContext).mockResolvedValue({
      kind: "CONSOLIDATION_INTEGRITY_FAILURE",
    } as never);
    const response = await GET(request(), params);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: "Retained source history could not be verified",
    });
  });

  it("returns 403 when consolidation context reports history denied", async () => {
    vi.mocked(readCanonicalProfileConsolidationContext).mockResolvedValue({
      kind: "HISTORY_DENIED",
    } as never);
    const response = await GET(request(), params);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: "Current canonical profile access is required",
    });
  });

  it("returns consolidatedDraft for verified context with EDITING source differing from canonical draft", async () => {
    vi.mocked(prisma.profileDraft.findUnique).mockResolvedValue({
      id: "canonical-draft-1",
      revision: 1,
      state: "EDITING",
      draftData: { bio: "canonical bio" },
      updatedAt: new Date("2026-10-03T10:00:00Z"),
    } as never);
    vi.mocked(readCanonicalProfileConsolidationContext).mockResolvedValue({
      kind: "CONSOLIDATION_CONTEXT",
      linkId: "link-1",
      evidenceManifestSha256: "manifest-hash",
      canonical: { chapterId: "chapter-1", memberId: "member-1", profileId: "profile-1" },
      canonicalUrl: "/profile/ch1/member-1",
      sourceHistory: [],
      sourceDraft: {
        id: "source-draft-1",
        memberId: "source-member-1",
        revision: 4,
        state: "EDITING",
        draftData: { bio: "source bio from prev chapter" },
      },
      canonicalDraft: {
        id: "canonical-draft-1",
        memberId: "member-1",
        revision: 1,
        state: "EDITING",
        draftData: { bio: "canonical bio" },
      },
      draftChoice: "BOTH_RETAINED",
    } as never);

    const response = await GET(request(), params);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data).toEqual({ bio: "canonical bio" });
    expect(body.consolidatedDraft).toEqual({
      draftData: { bio: "source bio from prev chapter" },
      sourceLabel: "Previous chapter draft",
      revision: 4,
    });
  });

  it("returns consolidatedDraft when canonical draft is null and source draft is EDITING", async () => {
    vi.mocked(prisma.profileDraft.findUnique).mockResolvedValue(null);
    vi.mocked(readCanonicalProfileConsolidationContext).mockResolvedValue({
      kind: "CONSOLIDATION_CONTEXT",
      linkId: "link-1",
      evidenceManifestSha256: "manifest-hash",
      canonical: { chapterId: "chapter-1", memberId: "member-1", profileId: "profile-1" },
      canonicalUrl: "/profile/ch1/member-1",
      sourceHistory: [],
      sourceDraft: {
        id: "source-draft-1",
        memberId: "source-member-1",
        revision: 2,
        state: "EDITING",
        draftData: { name: "Prior Chapter Name" },
      },
      canonicalDraft: null,
      draftChoice: "SOURCE_ONLY",
    } as never);

    const response = await GET(request(), params);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data).toBeNull();
    expect(body.consolidatedDraft).toEqual({
      draftData: { name: "Prior Chapter Name" },
      sourceLabel: "Previous chapter draft",
      revision: 2,
    });
  });

  it("returns consolidatedDraft: null when source draft payload is identical to canonical draft", async () => {
    const identicalData = { bio: "same bio everywhere" };
    vi.mocked(prisma.profileDraft.findUnique).mockResolvedValue({
      id: "canonical-draft-1",
      revision: 2,
      state: "EDITING",
      draftData: identicalData,
      updatedAt: new Date("2026-10-03T10:00:00Z"),
    } as never);
    vi.mocked(readCanonicalProfileConsolidationContext).mockResolvedValue({
      kind: "CONSOLIDATION_CONTEXT",
      linkId: "link-1",
      evidenceManifestSha256: "manifest-hash",
      canonical: { chapterId: "chapter-1", memberId: "member-1", profileId: "profile-1" },
      canonicalUrl: "/profile/ch1/member-1",
      sourceHistory: [],
      sourceDraft: {
        id: "source-draft-1",
        memberId: "source-member-1",
        revision: 3,
        state: "EDITING",
        draftData: { bio: "same bio everywhere" },
      },
      canonicalDraft: {
        id: "canonical-draft-1",
        memberId: "member-1",
        revision: 2,
        state: "EDITING",
        draftData: identicalData,
      },
      draftChoice: "BOTH_RETAINED",
    } as never);

    const response = await GET(request(), params);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.consolidatedDraft).toBeNull();
  });

  it("returns consolidatedDraft: null when source draft is not EDITING", async () => {
    vi.mocked(prisma.profileDraft.findUnique).mockResolvedValue(null);
    vi.mocked(readCanonicalProfileConsolidationContext).mockResolvedValue({
      kind: "CONSOLIDATION_CONTEXT",
      linkId: "link-1",
      evidenceManifestSha256: "manifest-hash",
      canonical: { chapterId: "chapter-1", memberId: "member-1", profileId: "profile-1" },
      canonicalUrl: "/profile/ch1/member-1",
      sourceHistory: [],
      sourceDraft: {
        id: "source-draft-1",
        memberId: "source-member-1",
        revision: 5,
        state: "SUBMITTED",
        draftData: { bio: "submitted bio" },
      },
      canonicalDraft: null,
      draftChoice: "SOURCE_ONLY",
    } as never);

    const response = await GET(request(), params);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.consolidatedDraft).toBeNull();
  });

  it("passes exact 3 canonical scoped IDs to readCanonicalProfileConsolidationContext", async () => {
    await GET(request(), params);
    expect(readCanonicalProfileConsolidationContext).toHaveBeenCalledWith({
      canonicalChapterId: "chapter-1",
      canonicalMemberId: "member-1",
      canonicalProfileId: "profile-1",
      access: {
        canonicalChapterId: "chapter-1",
        canonicalMemberId: "member-1",
        authorized: true,
      },
    }, expect.anything());
    expect(prisma.memberProfile.findFirst).toHaveBeenCalledWith({
      where: { memberId: "member-1", member: { is: { chapterId: "chapter-1" } } },
      select: { id: true },
    });
  });

  it("never reads profile or consolidation data when access is denied or request is alias/inactive/foreign", async () => {
    // 1. Access denied
    vi.mocked(requireProfileAccess).mockResolvedValueOnce({
      ok: false, response: NextResponse.json({ error: "denied" }, { status: 401 }),
    } as never);
    await GET(request(), params);
    expect(readCanonicalProfileConsolidationContext).not.toHaveBeenCalled();
    expect(prisma.memberProfile.findFirst).not.toHaveBeenCalled();

    // 2. Alias redirect
    vi.mocked(resolvePublicProfileAliasForScopedMember).mockResolvedValueOnce({
      kind: "CANONICAL_REDIRECT", canonicalUrl: "/profile/canonical", sourceProfileId: "sp-1",
    });
    const aliasRes = await GET(request(), params);
    expect(aliasRes.status).toBe(307);
    expect(readCanonicalProfileConsolidationContext).not.toHaveBeenCalled();
    expect(prisma.memberProfile.findFirst).not.toHaveBeenCalled();

    // 3. Inactive member
    vi.mocked(prisma.member.findFirst).mockResolvedValueOnce({
      id: "member-1", email: "sasha@example.com", status: "INACTIVE",
    } as never);
    const inactiveRes = await GET(request(), params);
    expect(inactiveRes.status).toBe(404);
    expect(readCanonicalProfileConsolidationContext).not.toHaveBeenCalled();
    expect(prisma.memberProfile.findFirst).not.toHaveBeenCalled();

    // 4. Foreign token
    vi.mocked(resolveChapterByToken).mockResolvedValueOnce(withTestPublicPin(null));
    const foreignRes = await GET(request(), params);
    expect(foreignRes.status).toBe(404);
    expect(readCanonicalProfileConsolidationContext).not.toHaveBeenCalled();
    expect(prisma.memberProfile.findFirst).not.toHaveBeenCalled();
  });
});
