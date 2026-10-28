import { publicPinTestRequest, withTestPublicPin } from "@/test/public-pin-fixture";
import { SEC1_UNUSABLE_EMAILS } from "@/test/sec1-recipient-cases";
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
const UNUSABLE_RECIPIENT_ERROR = "No code was sent because no usable email address is set up for your verification. Contact your chapter administrator for help.";
const SENDING_DISABLED_ERROR = "Verification email is temporarily unavailable. Please try again later or contact your chapter administrator.";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(sendOtp).mockReset().mockResolvedValue(undefined);
  vi.stubEnv("DISABLE_EMAILS", "");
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

  it("SEC1 route rejects before sendOtp", async () => {
    // A. Every unusable stored email: the approved 400, an error-only body, and sendOtp is never called.
    for (const email of SEC1_UNUSABLE_EMAILS) {
      vi.mocked(sendOtp).mockClear();
      vi.mocked(prisma.member.findFirst).mockResolvedValue({ ...member, email } as never);
      const res = await POST(makeRequest({ memberId: MEMBER_ID }), params);
      const label = `stored email ${String(JSON.stringify(email))}`;
      expect(res.status, label).toBe(400);
      expect(await res.json(), label).toEqual({ error: UNUSABLE_RECIPIENT_ERROR });
      expect(sendOtp, label).not.toHaveBeenCalled();
    }

    // B. Sending disabled, usable stored email, ON: the approved 503, error-only, no sendOtp.
    vi.mocked(sendOtp).mockClear();
    vi.mocked(prisma.member.findFirst).mockResolvedValue(member as never);
    vi.stubEnv("DISABLE_EMAILS", "true");
    const disabled = await POST(makeRequest({ memberId: MEMBER_ID }), params);
    expect(disabled.status).toBe(503);
    expect(await disabled.json()).toEqual({ error: SENDING_DISABLED_ERROR });
    expect(sendOtp).not.toHaveBeenCalled();

    // C. The unusable-recipient check runs before the kill switch.
    vi.mocked(prisma.member.findFirst).mockResolvedValue({ ...member, email: "sasha.shah@kronos.bni" } as never);
    const both = await POST(makeRequest({ memberId: MEMBER_ID }), params);
    expect(both.status).toBe(400);
    expect(await both.json()).toEqual({ error: UNUSABLE_RECIPIENT_ERROR });
    expect(sendOtp).not.toHaveBeenCalled();

    // D. A supplied email is rejected before the OFF return (before SEC-1 it got 200 { otpRequired: false }).
    vi.stubEnv("DISABLE_EMAILS", "");
    vi.mocked(prisma.member.findFirst).mockResolvedValue(member as never);
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin({ id: CHAPTER_ID, name: "Kronos", settings: {} } as never));
    const offSupplied = await POST(makeRequest({ memberId: MEMBER_ID, email: "owner@company.co.in" }), params);
    expect(offSupplied.status).toBe(400);
    expect(await offSupplied.json()).toEqual({ error: "OTP recipient is managed by the chapter" });
    expect(sendOtp).not.toHaveBeenCalled();
  });

  it("SEC1 route preserves valid send and failure responses", async () => {
    const ON = withTestPublicPin({ id: CHAPTER_ID, name: "Kronos", settings: { requireProfileOtp: true } } as never);
    const send = (body: Record<string, unknown> = { memberId: MEMBER_ID }) => POST(makeRequest(body), params);

    // 1. ON success: the stored email is trimmed and lower-cased before sendOtp; the mask is made by the server.
    vi.mocked(prisma.member.findFirst).mockResolvedValue({ ...member, email: "  Real@Company.co.in " } as never);
    const ok = await send();
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ otpRequired: true, maskedEmail: "re**@company.co.in" });
    expect(sendOtp).toHaveBeenCalledTimes(1);
    expect(sendOtp).toHaveBeenCalledWith(MEMBER_ID, "real@company.co.in", "Sasha Goyal");

    // 2. Only the exact value "true" disables sending (unchanged DISABLE_EMAILS meaning).
    for (const value of ["false", "TRUE", "1", ""]) {
      vi.mocked(sendOtp).mockClear();
      vi.stubEnv("DISABLE_EMAILS", value);
      const res = await send();
      expect(res.status, `DISABLE_EMAILS=${value}`).toBe(200);
      expect(sendOtp, `DISABLE_EMAILS=${value}`).toHaveBeenCalledTimes(1);
    }
    vi.stubEnv("DISABLE_EMAILS", "");

    // 3. OFF (missing key, and explicit false): no code, no send.
    for (const settings of [{}, { requireProfileOtp: false }]) {
      vi.mocked(sendOtp).mockClear();
      vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin({ id: CHAPTER_ID, name: "Kronos", settings } as never));
      const res = await send();
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ otpRequired: false });
      expect(sendOtp).not.toHaveBeenCalled();
    }

    // 4. A supplied email on ON and on OFF: the unchanged alternate-address error, no send.
    for (const settings of [{ requireProfileOtp: true }, {}]) {
      vi.mocked(sendOtp).mockClear();
      vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin({ id: CHAPTER_ID, name: "Kronos", settings } as never));
      const res = await send({ memberId: MEMBER_ID, email: "owner@company.co.in" });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "OTP recipient is managed by the chapter" });
      expect(sendOtp).not.toHaveBeenCalled();
    }
    vi.mocked(resolveChapterByToken).mockResolvedValue(ON);

    // 5. Sending disabled on ON: 503, no send.
    vi.mocked(sendOtp).mockClear();
    vi.stubEnv("DISABLE_EMAILS", "true");
    const disabled = await send();
    expect(disabled.status).toBe(503);
    expect(await disabled.json()).toEqual({ error: SENDING_DISABLED_ERROR });
    expect(sendOtp).not.toHaveBeenCalled();
    vi.stubEnv("DISABLE_EMAILS", "");

    // 6. Rate limit thrown by sendOtp: 429 with sendOtp's own message (accounting stays inside sendOtp).
    vi.mocked(sendOtp).mockClear();
    vi.mocked(sendOtp).mockRejectedValueOnce(new Error("Too many verification codes requested. Please try again later."));
    const limited = await send();
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ error: "Too many verification codes requested. Please try again later." });
    expect(sendOtp).toHaveBeenCalledTimes(1);

    // 7. Any other sender failure (SMTP): the unchanged 500 text.
    vi.mocked(sendOtp).mockClear();
    vi.mocked(sendOtp).mockRejectedValueOnce(new Error("SMTP connection refused"));
    const failed = await send();
    expect(failed.status).toBe(500);
    expect(await failed.json()).toEqual({ error: "Failed to send verification email. Please check your email configuration or try again." });
    expect(sendOtp).toHaveBeenCalledTimes(1);
  });
});
