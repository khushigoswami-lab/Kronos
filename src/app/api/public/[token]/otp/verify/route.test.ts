import { publicPinTestRequest, withTestPublicPin } from "@/test/public-pin-fixture";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/prisma", () => ({
  prisma: { member: { findFirst: vi.fn() }, $transaction: vi.fn() },
}));
vi.mock("@/lib/public-token", () => ({ resolveChapterByToken: vi.fn() }));
vi.mock("@/lib/profile-access-grant-service", () => ({
  issueProfileAccessGrant: vi.fn(),
  newProfileAccessGrantNonce: vi.fn(() => "nonce-for-profile-grant-test"),
}));
vi.mock("@/lib/profile-consolidation-route-adapter", () => ({ resolvePublicProfileAliasForScopedMember: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { resolveChapterByToken } from "@/lib/public-token";
import { issueProfileAccessGrant } from "@/lib/profile-access-grant-service";
import { resolvePublicProfileAliasForScopedMember } from "@/lib/profile-consolidation-route-adapter";
import { POST } from "./route";

const TOKEN = "valid-token-1234567890";
const CHAPTER_ID = "chapter-aaaaa";
const MEMBER_ID = "member-bbbbb";
const params = { params: Promise.resolve({ token: TOKEN }) };

const AuthorizedNextRequest = publicPinTestRequest(CHAPTER_ID);

function request(body: unknown) {
  return new AuthorizedNextRequest(`http://localhost/api/public/${TOKEN}/otp/verify`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin({ id: CHAPTER_ID, settings: { requireProfileOtp: true } } as never));
  vi.mocked(prisma.member.findFirst).mockResolvedValue({ id: MEMBER_ID, email: "Real@Company.co.in", status: "ACTIVE" } as never);
  vi.mocked(resolvePublicProfileAliasForScopedMember).mockResolvedValue({ kind: "RETAIN_SOURCE" });
  vi.mocked(issueProfileAccessGrant).mockResolvedValue({ ok: true, grantId: "grant-1", expiresAt: new Date(Date.now() + 30_000) } as never);
  vi.mocked(prisma.$transaction).mockImplementation(async (callback: any) => callback({}));
  vi.stubEnv("PROFILE_ACCESS_SIGNING_KEY", "test-signing-key");
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/public/:token/otp/verify", () => {
  it("consumes a valid OTP once and sends only an opaque HttpOnly grant cookie", async () => {
    const response = await POST(request({ memberId: MEMBER_ID, code: "123456" }), params);

    expect(response.status).toBe(200);
    expect(issueProfileAccessGrant).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      chapterId: CHAPTER_ID, memberId: MEMBER_ID, recipient: "real@company.co.in", otpCode: "123456",
    }));
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("profile_access_grant=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=lax");
    expect(cookie).not.toContain("real@company.co.in");
  });

  it("fails closed before OTP consumption when the grant signing key is absent", async () => {
    vi.stubEnv("PROFILE_ACCESS_SIGNING_KEY", "");
    const response = await POST(request({ memberId: MEMBER_ID, code: "123456" }), params);

    expect(response.status).toBe(503);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("does not accept a global bypass or an invalid OTP", async () => {
    vi.stubEnv("BYPASS_PROFILE_OTP", "true");
    vi.mocked(issueProfileAccessGrant).mockResolvedValue({ ok: false, reason: "INVALID_OTP" } as never);

    const response = await POST(request({ memberId: MEMBER_ID, code: "wrong" }), params);

    expect(response.status).toBe(401);
  });

  it("keeps OFF chapters compatible without issuing a cookie or transaction", async () => {
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin({ id: CHAPTER_ID, settings: {} } as never));
    const response = await POST(request({ memberId: MEMBER_ID, code: "any" }), params);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ verified: true, otpRequired: false });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("rejects a mapped source verification before consuming an OTP or issuing a grant", async () => {
    vi.mocked(resolvePublicProfileAliasForScopedMember).mockResolvedValue({
      kind: "CANONICAL_REDIRECT", canonicalUrl: "/profile/canonical/member", sourceProfileId: "source-profile",
    });
    const response = await POST(request({ memberId: MEMBER_ID, code: "123456" }), params);
    expect(response.status).toBe(409);
    expect(issueProfileAccessGrant).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("keeps an unscoped foreign verification at 404 with no grant transaction", async () => {
    vi.mocked(prisma.member.findFirst).mockResolvedValue(null);
    const response = await POST(request({ memberId: "foreign-member", code: "123456" }), params);
    expect(response.status).toBe(404);
    expect(resolvePublicProfileAliasForScopedMember).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
