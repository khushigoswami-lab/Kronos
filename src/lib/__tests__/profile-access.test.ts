import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/prisma", () => ({
  prisma: { profileAccessGrant: { findUnique: vi.fn() } },
}));

import { prisma } from "@/lib/prisma";
import { createProfileAccessGrantCookie, hashProfileAccessGrantNonce, hashProfileAccessGrantRecipient } from "@/lib/profile-access-grant";
import { requireProfileAccess } from "@/lib/profile-access";

const key = "profile-access-test-key";
const chapterId = "chapter-a";
const memberId = "member-a";
const recipient = "owner@example.test";
const nonce = "n8RI0qve2yHixkKp8OMZ3Zb5tnG7Q6Vm";

function request(cookie?: string) {
  return new NextRequest("http://localhost/api/public/chapter-a/members/member-a/profile", {
    headers: cookie ? { cookie: `profile_access_grant=${cookie}` } : undefined,
  });
}

function input(overrides: Partial<Parameters<typeof requireProfileAccess>[1]> = {}) {
  return {
    chapterSettings: { requireProfileOtp: true },
    chapterId,
    memberId,
    recipient,
    ...overrides,
  };
}

describe("requireProfileAccess", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("PROFILE_ACCESS_SIGNING_KEY", key);
  });

  afterEach(() => vi.unstubAllEnvs());

  it("allows the existing chapter workflow when the persisted policy is OFF", async () => {
    const result = await requireProfileAccess(request(), input({ chapterSettings: {} }));
    expect(result).toEqual({ ok: true, required: false });
    expect(prisma.profileAccessGrant.findUnique).not.toHaveBeenCalled();
  });

  it("fails closed for an ON chapter without a signing key or a grant cookie", async () => {
    vi.stubEnv("PROFILE_ACCESS_SIGNING_KEY", "");
    const configuration = await requireProfileAccess(request(), input());
    expect(configuration.ok).toBe(false);
    if (!configuration.ok) expect(configuration.response.status).toBe(503);

    vi.stubEnv("PROFILE_ACCESS_SIGNING_KEY", key);
    const missing = await requireProfileAccess(request(), input());
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.response.status).toBe(401);
  });

  it("accepts only a signed grant bound to this chapter, member, and current trusted recipient", async () => {
    const cookie = createProfileAccessGrantCookie({ grantId: "grant-a", nonce, signingKey: key });
    vi.mocked(prisma.profileAccessGrant.findUnique).mockResolvedValue({
      id: "grant-a", chapterId, memberId, purpose: "PROFILE_EDIT",
      nonceHash: hashProfileAccessGrantNonce(nonce),
      recipientHash: hashProfileAccessGrantRecipient(recipient),
      expiresAt: new Date(Date.now() + 60_000), consumedAt: null,
    } as never);

    await expect(requireProfileAccess(request(cookie!.value), input())).resolves.toEqual({
      ok: true,
      required: true,
      grant: expect.objectContaining({ id: "grant-a" }),
      nonce,
    });
  });

  it("returns 403 rather than treating a cross-member grant as authenticated", async () => {
    const cookie = createProfileAccessGrantCookie({ grantId: "grant-a", nonce, signingKey: key });
    vi.mocked(prisma.profileAccessGrant.findUnique).mockResolvedValue({
      id: "grant-a", chapterId, memberId: "member-b", purpose: "PROFILE_EDIT",
      nonceHash: hashProfileAccessGrantNonce(nonce),
      recipientHash: hashProfileAccessGrantRecipient(recipient),
      expiresAt: new Date(Date.now() + 60_000), consumedAt: null,
    } as never);

    const result = await requireProfileAccess(request(cookie!.value), input());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
  });
});
