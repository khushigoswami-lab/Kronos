import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createSignedPublicPinCookie, getPublicPinCookieName } from "@/lib/public-pin";
import { createProfileAccessGrantCookie, hashProfileAccessGrantNonce, hashProfileAccessGrantRecipient } from "@/lib/profile-access-grant";

vi.mock("@/lib/prisma", () => ({ prisma: {
  memberProfile: { findUnique: vi.fn() }, member: { findMany: vi.fn() },
  profileAccessGrant: { findUnique: vi.fn() }, $transaction: vi.fn(),
} }));
vi.mock("@/lib/profile-preservation", async (original) => ({
  ...await original<typeof import("@/lib/profile-preservation")>(),
  submitProfileRevision: vi.fn(), appendProfileRevision: vi.fn(),
}));
vi.mock("@/lib/profile-consolidation-route-adapter", () => ({
  resolvePublicProfileAliasWithPrisma: vi.fn(), preparePublicProfileAliasMutationConflictWithPrisma: vi.fn(),
}));
import { prisma } from "@/lib/prisma";
import { submitProfileRevision } from "@/lib/profile-preservation";
import { resolvePublicProfileAliasWithPrisma } from "@/lib/profile-consolidation-route-adapter";
import { GET, POST } from "./route";

const key = "synthetic-k4-otp-signing-key";
const nonce = "synthetic-opaque-nonce-at-least-16";
const recipient = "synthetic@example.test";
const params = { params: Promise.resolve({ token: "synthetic-profile" }) };
const payload = { displayFirstName: "Synthetic", displayLastName: "Member", companyName: "Synthetic", presentingCategory: "Testing", requestId: "synthetic-submit" };
let profile: any;
let grant: any;
const tx = { $executeRaw: vi.fn(), profileAccessGrant: { findUnique: vi.fn(), updateMany: vi.fn() } };

function request(method: "GET" | "POST", access = false, body = payload, pin = true) {
  const cookies = pin ? [`${getPublicPinCookieName("synthetic-chapter")}=${createSignedPublicPinCookie("synthetic-chapter")}`] : [];
  if (access) {
    const cookie = createProfileAccessGrantCookie({ grantId: "synthetic-grant", nonce, signingKey: key })!;
    cookies.push(`${cookie.name}=${cookie.value}`);
  }
  return new NextRequest("http://localhost/api/profile/synthetic-profile", {
    method, headers: { cookie: cookies.join("; "), "content-type": "application/json" },
    ...(method === "POST" ? { body: JSON.stringify(body) } : {}),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("APP_SECRET", "synthetic-k4-only-0123456789abcdef0123456789");
  vi.stubEnv("PROFILE_ACCESS_SIGNING_KEY", key);
  profile = { id: "synthetic-profile-id", memberId: "synthetic-member", member: {
    id: "synthetic-member", chapterId: "synthetic-chapter", email: recipient, status: "ACTIVE",
    chapter: { id: "synthetic-chapter", status: "ACTIVE", settings: { publicPin: "1234", requireProfileOtp: true } },
  } };
  grant = { id: "synthetic-grant", chapterId: "synthetic-chapter", memberId: "synthetic-member", purpose: "PROFILE_EDIT",
    nonceHash: hashProfileAccessGrantNonce(nonce), recipientHash: hashProfileAccessGrantRecipient(recipient),
    expiresAt: new Date(Date.now() + 60000), consumedAt: null };
  vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue(profile as never);
  vi.mocked(prisma.member.findMany).mockResolvedValue([]);
  vi.mocked(prisma.profileAccessGrant.findUnique).mockResolvedValue(grant as never);
  tx.profileAccessGrant.findUnique.mockImplementation(async () => grant);
  tx.profileAccessGrant.updateMany.mockImplementation(async ({ data }) => { Object.assign(grant, data); return { count: 1 }; });
  vi.mocked(prisma.$transaction).mockImplementation(async (callback: any) => callback(tx));
  vi.mocked(resolvePublicProfileAliasWithPrisma).mockResolvedValue({ kind: "RETAIN_SOURCE" });
  vi.mocked(submitProfileRevision).mockResolvedValue({ ok: true, created: true, replayed: false, submission: { id: "synthetic-submission", revision: 1 } } as never);
});
afterEach(() => vi.unstubAllEnvs());

describe("ordinary legacy profile uses real member-bound OTP and transactional consumption", () => {
  it.each([GET, POST])("valid chapter PIN alone cannot access ordinary profile (%#)", async (handler) => {
    const response = await handler(request(handler === GET ? "GET" : "POST"), params);
    expect(response.status).toBe(401);
    expect((await response.json()).error).toMatch(/verification/i);
    expect(prisma.member.findMany).not.toHaveBeenCalled();
    expect(submitProfileRevision).not.toHaveBeenCalled();
  });
  it.each([GET, POST])("rejects a validly signed grant owned by a different member (%#)", async (handler) => {
    grant.memberId = "synthetic-foreign-member";
    expect((await handler(request(handler === GET ? "GET" : "POST", true), params)).status).toBe(403);
    expect(submitProfileRevision).not.toHaveBeenCalled();
  });
  it("accepts a bound GET without consuming its submission grant", async () => {
    expect((await GET(request("GET", true), params)).status).toBe(200);
    expect(grant.consumedAt).toBeNull();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
  it("never serializes chapter authorization settings in an authorized GET", async () => {
    const response = await GET(request("GET", true), params);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(Object.keys(body.data.member).includes("chapter")).toBe(false);
    expect(Object.keys(body.data.member).includes("status")).toBe(false);
  });
  it("consumes in the submission transaction, allows exact replay, and rejects changed replay", async () => {
    expect((await POST(request("POST", true), params)).status).toBe(201);
    expect(grant.consumedAt).toBeInstanceOf(Date);
    expect(grant.finalSubmissionId).toBe("synthetic-submission");
    expect(grant.idempotencyKey).toBe("synthetic-submit");
    expect(submitProfileRevision).toHaveBeenCalledWith(tx, expect.objectContaining({ memberId: "synthetic-member", chapterId: "synthetic-chapter" }));
    expect((await POST(request("POST", true), params)).status).toBe(201);
    expect((await POST(request("POST", true, { ...payload, companyName: "Changed" }), params)).status).toBe(409);
    expect(submitProfileRevision).toHaveBeenCalledTimes(2);
    expect(tx.profileAccessGrant.updateMany).toHaveBeenCalledOnce();
  });
  it.each([GET, POST])("rejects expired grants before data or submission (%#)", async (handler) => {
    grant.expiresAt = new Date(0);
    expect((await handler(request(handler === GET ? "GET" : "POST", true), params)).status).toBe(401);
    expect(prisma.member.findMany).not.toHaveBeenCalled();
    expect(submitProfileRevision).not.toHaveBeenCalled();
  });
  it.each(["member", "chapter"])("keeps inactive %s inaccessible", async (scope) => {
    (scope === "member" ? profile.member : profile.member.chapter).status = "INACTIVE";
    expect((await GET(request("GET", true), params)).status).toBe(404);
    expect((await POST(request("POST", true), params)).status).toBe(404);
    expect(submitProfileRevision).not.toHaveBeenCalled();
  });
  it("keeps PIN authorization ahead of OTP and data access", async () => {
    expect((await POST(request("POST", true, payload, false), params)).status).toBe(401);
    expect(prisma.profileAccessGrant.findUnique).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
  it("preserves the policy-OFF workflow", async () => {
    profile.member.chapter.settings.requireProfileOtp = false;
    expect((await GET(request("GET"), params)).status).toBe(200);
    expect((await POST(request("POST"), params)).status).toBe(201);
    expect(tx.profileAccessGrant.updateMany).not.toHaveBeenCalled();
  });
});
