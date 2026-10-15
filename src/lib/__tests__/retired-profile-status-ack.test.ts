import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { SYNTHETIC_AUTH_SECRET, SYNTHETIC_PIN_SETTINGS, syntheticPinCookie, syntheticProfileGrant } from "@/test/synthetic-public-auth";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    member: { findFirst: vi.fn(), findUnique: vi.fn() },
    chapter: { findFirst: vi.fn(), findUnique: vi.fn() },
    memberProfile: { findFirst: vi.fn(), findUnique: vi.fn() },
    profileSubmission: { findFirst: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() },
    profileAccessGrant: { findUnique: vi.fn() },
    $transaction: vi.fn(async (cb: (tx: unknown) => unknown) => cb({})),
  },
}));
vi.mock("@/lib/public-token", () => ({ resolveChapterByToken: vi.fn() }));
vi.mock("@/lib/profile-access", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/profile-access")>(),
  requireProfileAccess: vi.fn((await importOriginal<typeof import("@/lib/profile-access")>()).requireProfileAccess),
}));
vi.mock("@/lib/profile-consolidation-route-adapter", () => ({
  resolvePublicProfileAliasForScopedMember: vi.fn(),
  resolvePublicProfileAliasWithPrisma: vi.fn(),
  resolvePublicProfileAliasRoute: vi.fn(),
}));
vi.mock("@/lib/profile-consolidation", () => ({
  createProfileConsolidationRepository: vi.fn(),
  resolvePublicProfileConsolidation: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { resolveChapterByToken } from "@/lib/public-token";
import { requireProfileAccess } from "@/lib/profile-access";
import { resolvePublicProfileAliasForScopedMember } from "@/lib/profile-consolidation-route-adapter";
import { GET as statusGET } from "@/app/api/public/[token]/members/[memberId]/profile/status/route";
import { PATCH as ackPATCH } from "@/app/api/public/[token]/members/[memberId]/profile/review-decision/[submissionId]/ack/route";

const TOKEN = "tok-1";
const C_INACTIVE = "c-inactive";
const C_ACTIVE = "c-active";
const M_ID = "m-1";
const S_ID = "s-1";

const settings = { ...SYNTHETIC_PIN_SETTINGS, requireProfileOtp: true };
const incChap = { id: C_INACTIVE, name: "I", slug: "i", status: "INACTIVE", settings };
const actChap = { id: C_ACTIVE, name: "A", slug: "a", status: "ACTIVE", settings };
const inMem = { id: M_ID, chapterId: C_INACTIVE, email: "m@e.com", status: "ACTIVE", chapter: { status: "INACTIVE", settings: {} } };
const actMem = { id: M_ID, chapterId: C_ACTIVE, email: "m@e.com", status: "ACTIVE", chapter: { status: "ACTIVE", settings: {} } };
const canonAlias = { kind: "CANONICAL_REDIRECT" as const, canonicalUrl: "/profile/canon/mem", sourceProfileId: "prof-1" };
const otpDenial = { ok: false as const, response: NextResponse.json({ error: "Verification required" }, { status: 401 }) };

const sParams = { params: Promise.resolve({ token: TOKEN, memberId: M_ID }) };
const aParams = { params: Promise.resolve({ token: TOKEN, memberId: M_ID, submissionId: S_ID }) };
let requestCookie = "";
const sReq = () => new NextRequest(`http://localhost/api/public/${TOKEN}/members/${M_ID}/profile/status`, { headers: { cookie: requestCookie } });
const aReq = () => new NextRequest(`http://localhost/api/public/${TOKEN}/members/${M_ID}/profile/review-decision/${S_ID}/ack`, { method: "PATCH", headers: { cookie: requestCookie } });

const setRouteContext = (chap: any, mem: any, alias: any = { kind: "RETAIN_SOURCE" }, access: any = { ok: true, required: false }) => {
  vi.mocked(resolveChapterByToken).mockResolvedValue(chap);
  vi.mocked(prisma.member.findFirst).mockResolvedValue(mem);
  vi.mocked(resolvePublicProfileAliasForScopedMember).mockResolvedValue(alias);
  const grant = syntheticProfileGrant(chap.id, mem.id, mem.email);
  requestCookie = `${syntheticPinCookie(chap.id)}; ${grant.cookie}`;
  vi.mocked(prisma.profileAccessGrant.findUnique).mockResolvedValue(grant.record as never);
  if (!access.ok) vi.mocked(requireProfileAccess).mockResolvedValueOnce(access as never);
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("APP_SECRET", SYNTHETIC_AUTH_SECRET);
  vi.stubEnv("PROFILE_ACCESS_SIGNING_KEY", SYNTHETIC_AUTH_SECRET);
  vi.mocked(prisma.profileSubmission.findMany).mockResolvedValue([]);
  vi.mocked(prisma.profileSubmission.updateMany).mockResolvedValue({ count: 1 });
});
afterEach(() => vi.unstubAllEnvs());

describe("StatusGET retired chapter policy", () => {
  it("returns 404 before access check or reading submissions when chapter is INACTIVE and unlinked", async () => {
    setRouteContext(incChap, inMem);
    const res = await statusGET(sReq(), sParams);
    expect(res.status).toBe(404);
    expect(requireProfileAccess).not.toHaveBeenCalled();
    expect(prisma.profileSubmission.findFirst).not.toHaveBeenCalled();
  });

  it("redirects 307 to canonical URL when source chapter is INACTIVE but has an exact mapped alias", async () => {
    setRouteContext(incChap, inMem, canonAlias);
    const res = await statusGET(sReq(), sParams);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("/profile/canon/mem");
    expect(prisma.profileSubmission.findFirst).not.toHaveBeenCalled();
  });

  it("returns 200 normal status when chapter and member are ACTIVE", async () => {
    setRouteContext(actChap, actMem);
    vi.mocked(prisma.profileSubmission.findFirst)
      .mockResolvedValueOnce({
        id: "sub-p", submittedAt: new Date("2026-10-01T00:00:00Z"), submittedData: { name: "Alice" }, status: "PENDING",
      } as never)
      .mockResolvedValueOnce(null);

    const res = await statusGET(sReq(), sParams);
    expect(res.status).toBe(200);
    expect((await res.json()).pendingSubmission).toEqual({
      id: "sub-p", submittedAt: "2026-10-01T00:00:00.000Z", fieldCount: 1,
    });
    expect(prisma.profileSubmission.findFirst).toHaveBeenCalled();
  });

  it("denies access when OTP profile access is rejected for an active chapter", async () => {
    setRouteContext(actChap, actMem, { kind: "RETAIN_SOURCE" }, otpDenial);
    const res = await statusGET(sReq(), sParams);
    expect(res.status).toBe(401);
    expect(prisma.profileSubmission.findFirst).not.toHaveBeenCalled();
  });
});

describe("ackPATCH retired chapter policy", () => {
  it("returns 404 before profile access or submission update when chapter is INACTIVE and unlinked", async () => {
    setRouteContext(incChap, inMem);
    const res = await ackPATCH(aReq(), aParams);
    expect(res.status).toBe(404);
    expect(requireProfileAccess).not.toHaveBeenCalled();
    expect(prisma.profileSubmission.updateMany).not.toHaveBeenCalled();
  });

  it("requires trusted source access and returns 409 without mutation when source chapter is INACTIVE but mapped", async () => {
    setRouteContext(incChap, inMem, canonAlias);
    const res = await ackPATCH(aReq(), aParams);
    expect(res.status).toBe(409);
    expect((await res.json()).canonicalUrl).toBe("/profile/canon/mem");
    expect(requireProfileAccess).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ chapterId: C_INACTIVE, memberId: M_ID, recipient: "m@e.com", allowConsumed: true }),
    );
    expect(prisma.profileSubmission.updateMany).not.toHaveBeenCalled();
  });

  it("denies access on mapped source when trusted source OTP check fails without mutation", async () => {
    setRouteContext(incChap, inMem, canonAlias, otpDenial);
    const res = await ackPATCH(aReq(), aParams);
    expect(res.status).toBe(401);
    expect(prisma.profileSubmission.updateMany).not.toHaveBeenCalled();
  });

  it("acknowledges decision with 200 and performs mutation when chapter and member are ACTIVE", async () => {
    setRouteContext(actChap, actMem);
    vi.mocked(prisma.profileSubmission.updateMany).mockResolvedValue({ count: 1 });
    const res = await ackPATCH(aReq(), aParams);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(prisma.profileSubmission.updateMany).toHaveBeenCalledWith({
      where: { id: S_ID, memberId: M_ID, status: { in: ["APPROVED", "REJECTED"] }, decisionAcknowledgedAt: null },
      data: { decisionAcknowledgedAt: expect.any(Date) },
    });
  });

  it("denies active ack when OTP profile access is rejected", async () => {
    setRouteContext(actChap, actMem, { kind: "RETAIN_SOURCE" }, otpDenial);
    const res = await ackPATCH(aReq(), aParams);
    expect(res.status).toBe(401);
    expect(prisma.profileSubmission.updateMany).not.toHaveBeenCalled();
  });
});
