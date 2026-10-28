import { publicPinTestRequest, withTestPublicPin } from "@/test/public-pin-fixture";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/prisma", () => ({ prisma: { member: { findFirst: vi.fn() } } }));
vi.mock("@/lib/public-token", () => ({ resolveChapterByToken: vi.fn() }));
vi.mock("@/lib/otp", () => ({ sendOtp: vi.fn() }));
vi.mock("@/lib/profile-consolidation-route-adapter", () => ({ resolvePublicProfileAliasForScopedMember: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { resolveChapterByToken } from "@/lib/public-token";
import { sendOtp } from "@/lib/otp";
import { resolvePublicProfileAliasForScopedMember } from "@/lib/profile-consolidation-route-adapter";
import { POST } from "./route";

const TOKEN = "valid-token-1234567890";
const CHAPTER_ID = "chapter-aaaaa";
const MEMBER_ID = "member-bbbbb";
const params = { params: Promise.resolve({ token: TOKEN }) };

const AuthorizedNextRequest = publicPinTestRequest(CHAPTER_ID);

function makeRequest(body: unknown): NextRequest {
  return new AuthorizedNextRequest(`http://localhost/api/public/${TOKEN}/otp/send`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
}

const member = {
  id: MEMBER_ID, chapterId: CHAPTER_ID, status: "ACTIVE", email: "Real@Company.co.in",
  firstName: "Sasha", lastName: "Goyal",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin({ id: CHAPTER_ID, name: "Kronos", settings: { requireProfileOtp: true } } as never));
  vi.mocked(prisma.member.findFirst).mockResolvedValue(member as never);
  vi.mocked(resolvePublicProfileAliasForScopedMember).mockResolvedValue({ kind: "RETAIN_SOURCE" });
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/public/:token/otp/send", () => {
  it("uses only the active member's trusted persisted email", async () => {
    const res = await POST(makeRequest({ memberId: MEMBER_ID }), params);

    expect(res.status).toBe(200);
    expect(sendOtp).toHaveBeenCalledWith(MEMBER_ID, "real@company.co.in", "Sasha Goyal");
    expect(await res.json()).toMatchObject({ otpRequired: true, maskedEmail: expect.any(String) });
  });

  it("rejects an attacker supplied recipient without sending email", async () => {
    const res = await POST(makeRequest({ memberId: MEMBER_ID, email: "attacker@example.test" }), params);

    expect(res.status).toBe(400);
    expect(sendOtp).not.toHaveBeenCalled();
  });

  it("fails closed when an ON-policy member has no trusted recipient", async () => {
    vi.mocked(prisma.member.findFirst).mockResolvedValue({ ...member, email: "pending-member@example.test" } as never);
    const res = await POST(makeRequest({ memberId: MEMBER_ID }), params);

    expect(res.status).toBe(400);
    expect(sendOtp).not.toHaveBeenCalled();
  });

  it("keeps missing or explicit OFF chapters compatible and ignores global bypass", async () => {
    vi.stubEnv("BYPASS_PROFILE_OTP", "true");
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin({ id: CHAPTER_ID, settings: {} } as never));

    const res = await POST(makeRequest({ memberId: MEMBER_ID }), params);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ otpRequired: false });
    expect(sendOtp).not.toHaveBeenCalled();
  });

  it("preserves rate-limit errors", async () => {
    vi.mocked(sendOtp).mockRejectedValue(new Error("Too many verification codes requested. Please try again later."));
    const res = await POST(makeRequest({ memberId: MEMBER_ID }), params);

    expect(res.status).toBe(429);
    expect(sendOtp).toHaveBeenCalledOnce();
  });

  it("returns a canonical conflict for a mapped source member without sending an OTP", async () => {
    vi.mocked(resolvePublicProfileAliasForScopedMember).mockResolvedValue({
      kind: "CANONICAL_REDIRECT", canonicalUrl: "/profile/canonical/member", sourceProfileId: "source-profile",
    });
    const response = await POST(makeRequest({ memberId: MEMBER_ID }), params);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ canonicalUrl: "/profile/canonical/member", requiresCanonicalOtpReverification: true });
    expect(sendOtp).not.toHaveBeenCalled();
  });

  it("returns 404 for an unscoped foreign member before an alias or email send", async () => {
    vi.mocked(prisma.member.findFirst).mockResolvedValue(null);
    const response = await POST(makeRequest({ memberId: "foreign-member" }), params);
    expect(response.status).toBe(404);
    expect(resolvePublicProfileAliasForScopedMember).not.toHaveBeenCalled();
    expect(sendOtp).not.toHaveBeenCalled();
  });
});
