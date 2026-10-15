import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { SYNTHETIC_AUTH_SECRET, SYNTHETIC_PIN_SETTINGS, syntheticPinCookie } from "@/test/synthetic-public-auth";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    member: { findFirst: vi.fn(), findMany: vi.fn() },
    memberProfile: { findFirst: vi.fn(), findUnique: vi.fn() },
    profileDraft: { findUnique: vi.fn() },
    profileSubmission: { findFirst: vi.fn() },
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
  },
}));
vi.mock("@/lib/public-token", () => ({ resolveChapterByToken: vi.fn() }));
vi.mock("@/lib/profile-access", () => ({ requireProfileAccess: vi.fn() }));
vi.mock("@/lib/profile-access-grant-service", () => ({ consumeProfileAccessGrantForSubmission: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendProfileSubmissionConfirmationEmail: vi.fn(), sendProfileSubmissionAdminNotificationEmail: vi.fn() }));
vi.mock("@/lib/profile-preservation", () => ({
  appendProfileRevision: vi.fn(), canonicalJsonSha256: () => "mock-hash", submitProfileRevision: vi.fn(), saveProfileDraftRevision: vi.fn(),
}));
vi.mock("@/lib/profile-consolidation-route-adapter", () => ({
  resolvePublicProfileAliasForScopedMember: vi.fn(), resolvePublicProfileAliasWithPrisma: vi.fn(), preparePublicProfileAliasMutationConflictWithPrisma: vi.fn(),
}));
vi.mock("@/lib/profile-consolidation", () => ({
  createProfileConsolidationRepository: vi.fn((client) => ({ client })), readCanonicalProfileConsolidationContext: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { resolveChapterByToken } from "@/lib/public-token";
import { requireProfileAccess } from "@/lib/profile-access";
import { appendProfileRevision, submitProfileRevision, saveProfileDraftRevision } from "@/lib/profile-preservation";
import {
  resolvePublicProfileAliasForScopedMember, resolvePublicProfileAliasWithPrisma, preparePublicProfileAliasMutationConflictWithPrisma,
} from "@/lib/profile-consolidation-route-adapter";
import { readCanonicalProfileConsolidationContext } from "@/lib/profile-consolidation";
import { sendProfileSubmissionConfirmationEmail } from "@/lib/email";

import { GET as profileGET, POST as profilePOST } from "@/app/api/public/[token]/members/[memberId]/profile/route";
import { GET as draftGET, PUT as draftPUT } from "@/app/api/public/[token]/members/[memberId]/profile/draft/route";
import { GET as legacyTokenGET, POST as legacyTokenPOST } from "@/app/api/profile/[token]/route";

const INACTIVE_SRC = { id: "ch-s", name: "Source", slug: "test-kronos", status: "INACTIVE", settings: SYNTHETIC_PIN_SETTINGS };
const ACTIVE_KRONOS = { id: "ch-k", name: "Kronos", slug: "kronos", status: "ACTIVE", settings: SYNTHETIC_PIN_SETTINGS };
const SRC_MEM = { id: "m-s", chapterId: "ch-s", firstName: "S", lastName: "P", email: "s@e.co", company: "C", category: "K", status: "ACTIVE" };
const CANONICAL_MEM = { id: "m-c", chapterId: "ch-k", firstName: "S", lastName: "P", email: "s@e.co", company: "C", category: "K", status: "ACTIVE" };

const pParams = (token = "test-kronos", memberId = "m-s") => ({ params: Promise.resolve({ token, memberId }) });
const lParams = (token = "leg-tok") => ({ params: Promise.resolve({ token }) });
const req = (url: string, body?: unknown, method = "POST") => new NextRequest(url, {
  method, headers: { "content-type": "application/json", cookie: syntheticPinCookie("ch-s", "ch-k") }, body: body !== undefined ? JSON.stringify(body) : undefined,
});
const getReq = () => new NextRequest("http://localhost/test", { headers: { cookie: syntheticPinCookie("ch-s", "ch-k") } });

const submitBody = { requestId: "r1", draftId: "d1", expectedDraftRevision: 1, displayFirstName: "S", displayLastName: "P", companyName: "A", presentingCategory: "S" };
const draftBody = { requestId: "rd", draftId: "d1", expectedRevision: 1, draftData: { note: "t" } };
const MAPPED_ALIAS = { kind: "CANONICAL_REDIRECT" as const, canonicalUrl: "/profile/kronos/canonical-88", sourceProfileId: "sp-88" };
const EVT = "profile_consolidation.alias_mutation_conflict";
const MUTATION_CONFLICT = {
  kind: "ALIAS_MUTATION_CONFLICT" as const, status: 409 as const, canonicalUrl: "/profile/kronos/canonical-88",
  requiresCanonicalOtpReverification: true as const,
  sourceArchive: { chapterId: "ch-s", memberId: "m-s", sourceEvent: EVT as typeof EVT, envelope: {} as never },
};
const RETAIN = { kind: "RETAIN_SOURCE" } as const;

function mockInactiveSrc() {
  vi.mocked(resolveChapterByToken).mockResolvedValue(INACTIVE_SRC as never);
  vi.mocked(prisma.member.findFirst).mockResolvedValue(SRC_MEM as never);
}
function mockInactiveRedirect() {
  mockInactiveSrc();
  vi.mocked(resolvePublicProfileAliasForScopedMember).mockResolvedValue(MAPPED_ALIAS);
}
function mockInactiveConflict() {
  mockInactiveRedirect();
  vi.mocked(preparePublicProfileAliasMutationConflictWithPrisma).mockResolvedValue(MUTATION_CONFLICT);
}
function mockActiveCanonical() {
  vi.mocked(resolveChapterByToken).mockResolvedValue(ACTIVE_KRONOS as never);
  vi.mocked(prisma.member.findFirst).mockResolvedValue(CANONICAL_MEM as never);
}
function legProf(chStat = "ACTIVE", mStat = "ACTIVE", chId = "ch-k") {
  return {
    id: "leg-prof", profileToken: "leg-tok", memberId: "m-s",
    member: { id: "m-s", chapterId: chId, firstName: "H", lastName: "M", email: "s@e.co", company: "C", category: "A", status: mStat, chapter: { id: chId, status: chStat, settings: SYNTHETIC_PIN_SETTINGS } },
  };
}
const expectConflictArchived = () =>
  expect(appendProfileRevision).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ sourceEvent: EVT }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("APP_SECRET", SYNTHETIC_AUTH_SECRET);
  vi.mocked(prisma.$transaction).mockImplementation(async (cb: any) => cb({}));
  vi.mocked(requireProfileAccess).mockResolvedValue({ ok: true, required: false } as never);
  vi.mocked(resolvePublicProfileAliasForScopedMember).mockResolvedValue(RETAIN);
  vi.mocked(resolvePublicProfileAliasWithPrisma).mockResolvedValue(RETAIN);
  vi.mocked(submitProfileRevision).mockResolvedValue({ ok: true, created: true, replayed: false, submission: { id: "sub-1" } as never });
  vi.mocked(saveProfileDraftRevision).mockResolvedValue({ ok: true, entityId: "d-1", revision: 1, replayed: false });
  vi.mocked(readCanonicalProfileConsolidationContext).mockResolvedValue({ kind: "NO_ALIAS" } as never);
});
afterEach(() => vi.unstubAllEnvs());

describe("retired source profile endpoints", () => {
  describe("GET /api/public/[token]/members/[memberId]/profile", () => {
    it("fails 404 before profile read on inactive source with RETAIN_SOURCE", async () => {
      mockInactiveSrc();
      const res = await profileGET(getReq(), pParams());
      expect(res.status).toBe(404);
      expect(requireProfileAccess).not.toHaveBeenCalled();
      expect(prisma.memberProfile.findUnique).not.toHaveBeenCalled();
      expect(prisma.profileSubmission.findFirst).not.toHaveBeenCalled();
    });

    it("redirects 307 before retirement check on inactive source with CANONICAL_REDIRECT", async () => {
      mockInactiveRedirect();
      const res = await profileGET(getReq(), pParams());
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toContain("/profile/kronos/canonical-88");
      expect(requireProfileAccess).not.toHaveBeenCalled();
    });

    it("returns 200 normal read when chapter is ACTIVE and no alias exists", async () => {
      mockActiveCanonical();
      vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue(null);
      vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue(null);

      const res = await profileGET(getReq(), pParams("kronos", "m-c"));
      expect(res.status).toBe(200);
      expect(requireProfileAccess).toHaveBeenCalled();
    });
  });

  describe("POST /api/public/[token]/members/[memberId]/profile", () => {
    it("fails 404 before write or access on inactive source with RETAIN_SOURCE", async () => {
      mockInactiveSrc();
      const res = await profilePOST(req("http://localhost/p", submitBody), pParams());
      expect(res.status).toBe(404);
      expect(requireProfileAccess).not.toHaveBeenCalled();
      expect(submitProfileRevision).not.toHaveBeenCalled();
      expect(sendProfileSubmissionConfirmationEmail).not.toHaveBeenCalled();
    });

    it("returns 409 conflict and archives before retirement check on inactive source with CANONICAL_REDIRECT", async () => {
      mockInactiveConflict();
      const res = await profilePOST(req("http://localhost/p", submitBody), pParams());
      expect(res.status).toBe(409);
      expectConflictArchived();
      expect(submitProfileRevision).not.toHaveBeenCalled();
      expect(await res.json()).toMatchObject({ requiresCanonicalOtpReverification: true, canonicalUrl: "/profile/kronos/canonical-88" });
    });

    it("returns 200 normal submit when chapter is ACTIVE and no alias exists", async () => {
      mockActiveCanonical();
      const res = await profilePOST(req("http://localhost/p", submitBody), pParams("kronos", "m-c"));
      expect(res.status).toBe(200);
      expect(submitProfileRevision).toHaveBeenCalled();
    });
  });

  describe("GET /api/public/[token]/members/[memberId]/profile/draft", () => {
    it("fails 404 before draft read on inactive source with RETAIN_SOURCE", async () => {
      mockInactiveSrc();
      const res = await draftGET(getReq(), pParams());
      expect(res.status).toBe(404);
      expect(requireProfileAccess).not.toHaveBeenCalled();
      expect(prisma.profileDraft.findUnique).not.toHaveBeenCalled();
      expect(readCanonicalProfileConsolidationContext).not.toHaveBeenCalled();
    });

    it("redirects 307 to canonical draft on inactive source with CANONICAL_REDIRECT", async () => {
      mockInactiveRedirect();
      const res = await draftGET(getReq(), pParams());
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toContain("/profile/kronos/canonical-88");
      expect(requireProfileAccess).not.toHaveBeenCalled();
    });

    it("returns 200 normal draft read when chapter is ACTIVE and no alias exists", async () => {
      mockActiveCanonical();
      vi.mocked(prisma.profileDraft.findUnique).mockResolvedValue({ id: "d-1", revision: 1, state: "EDITING", draftData: { bio: "b" } } as never);
      vi.mocked(prisma.memberProfile.findFirst).mockResolvedValue(null);

      const res = await draftGET(getReq(), pParams("kronos", "m-c"));
      expect(res.status).toBe(200);
      expect(requireProfileAccess).toHaveBeenCalled();
    });
  });

  describe("PUT /api/public/[token]/members/[memberId]/profile/draft", () => {
    it("fails 404 before draft save on inactive source with RETAIN_SOURCE", async () => {
      mockInactiveSrc();
      const res = await draftPUT(req("http://localhost/d", draftBody, "PUT"), pParams());
      expect(res.status).toBe(404);
      expect(requireProfileAccess).not.toHaveBeenCalled();
      expect(saveProfileDraftRevision).not.toHaveBeenCalled();
    });

    it("returns 409 conflict and archives on inactive source with CANONICAL_REDIRECT", async () => {
      mockInactiveConflict();
      const res = await draftPUT(req("http://localhost/d", draftBody, "PUT"), pParams());
      expect(res.status).toBe(409);
      expectConflictArchived();
      expect(saveProfileDraftRevision).not.toHaveBeenCalled();
    });

    it("returns 200 normal draft autosave when chapter is ACTIVE and no alias exists", async () => {
      mockActiveCanonical();
      const res = await draftPUT(req("http://localhost/d", draftBody, "PUT"), pParams("kronos", "m-c"));
      expect(res.status).toBe(200);
      expect(saveProfileDraftRevision).toHaveBeenCalled();
    });
  });

  describe("legacy profileToken /api/profile/[token]", () => {
    it("GET preserves readonly historical contract when source or member is INACTIVE", async () => {
      vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue(legProf("INACTIVE", "INACTIVE", "ch-s") as never);
      vi.mocked(prisma.member.findMany).mockResolvedValue([{ id: "m-s", firstName: "Alice", lastName: "A" }] as never);

      const res = await legacyTokenGET(getReq(), lParams());
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ data: expect.objectContaining({ id: "leg-prof" }), members: expect.any(Array) });
    });

    it("GET redirects 307 when legacy profile has mapped alias", async () => {
      vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue(legProf() as never);
      vi.mocked(resolvePublicProfileAliasWithPrisma).mockResolvedValue({ kind: "CANONICAL_REDIRECT", canonicalUrl: "/profile/kronos/canonical-88" });

      const res = await legacyTokenGET(getReq(), lParams());
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toContain("/profile/kronos/canonical-88");
    });

    it("POST rejects 404 when no alias and source chapter is INACTIVE", async () => {
      vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue(legProf("INACTIVE", "ACTIVE", "ch-s") as never);

      const res = await legacyTokenPOST(req("http://localhost/t", submitBody), lParams());
      expect(res.status).toBe(404);
      expect(submitProfileRevision).not.toHaveBeenCalled();
    });

    it("POST rejects 404 when no alias and member is INACTIVE", async () => {
      vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue(legProf("ACTIVE", "INACTIVE", "ch-k") as never);

      const res = await legacyTokenPOST(req("http://localhost/t", submitBody), lParams());
      expect(res.status).toBe(404);
      expect(submitProfileRevision).not.toHaveBeenCalled();
    });

    it("POST returns 409 conflict and archives mutation when legacy profile has mapped alias", async () => {
      vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue(legProf("INACTIVE", "ACTIVE", "ch-s") as never);
      vi.mocked(resolvePublicProfileAliasWithPrisma).mockResolvedValue({ kind: "CANONICAL_REDIRECT", canonicalUrl: "/profile/kronos/canonical-88" });
      vi.mocked(preparePublicProfileAliasMutationConflictWithPrisma).mockResolvedValue(MUTATION_CONFLICT);

      const res = await legacyTokenPOST(req("http://localhost/t", submitBody), lParams());
      expect(res.status).toBe(409);
      expectConflictArchived();
      expect(submitProfileRevision).not.toHaveBeenCalled();
    });

    it("POST returns 201 when chapter and member are ACTIVE with no alias", async () => {
      vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue(legProf("ACTIVE", "ACTIVE", "ch-k") as never);

      const res = await legacyTokenPOST(req("http://localhost/t", submitBody), lParams());
      expect(res.status).toBe(201);
      expect(submitProfileRevision).toHaveBeenCalled();
    });
  });
});
