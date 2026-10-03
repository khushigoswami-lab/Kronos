import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

vi.mock("@/lib/prisma", () => ({
  prisma: { member: { findFirst: vi.fn() }, profileDraft: { findUnique: vi.fn() }, $transaction: vi.fn() },
}));
vi.mock("@/lib/public-token", () => ({ resolveChapterByToken: vi.fn() }));
vi.mock("@/lib/profile-access", () => ({ requireProfileAccess: vi.fn() }));
vi.mock("@/lib/profile-preservation", () => ({
  appendProfileRevision: vi.fn(), canonicalJsonSha256: vi.fn(() => "legacy-hash"), saveProfileDraftRevision: vi.fn(),
}));
vi.mock("@/lib/profile-consolidation-route-adapter", () => ({
  resolvePublicProfileAliasForScopedMember: vi.fn(),
  preparePublicProfileAliasMutationConflictWithPrisma: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { resolveChapterByToken } from "@/lib/public-token";
import { requireProfileAccess } from "@/lib/profile-access";
import { appendProfileRevision, saveProfileDraftRevision } from "@/lib/profile-preservation";
import {
  preparePublicProfileAliasMutationConflictWithPrisma,
  resolvePublicProfileAliasForScopedMember,
} from "@/lib/profile-consolidation-route-adapter";
import { GET, PUT } from "./route";

const params = { params: Promise.resolve({ token: "token", memberId: "member-1" }) };
const request = (body?: unknown) => new NextRequest("http://localhost/draft", {
  method: body === undefined ? "GET" : "PUT",
  headers: { "content-type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const saved = { ok: true as const, entityId: "draft-1", revision: 1, replayed: false };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(resolveChapterByToken).mockResolvedValue({ id: "chapter-1", settings: {} } as never);
  vi.mocked(prisma.member.findFirst).mockResolvedValue({ id: "member-1", email: "sasha@example.com", status: "ACTIVE" } as never);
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
    vi.mocked(resolveChapterByToken).mockResolvedValue(null);
    expect((await PUT(request({ draftData: {} }), params)).status).toBe(404);
    vi.mocked(resolveChapterByToken).mockResolvedValue({ id: "chapter-1", settings: {} } as never);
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
});
