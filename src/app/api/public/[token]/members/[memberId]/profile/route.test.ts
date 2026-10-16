import { publicPinTestRequest, withTestPublicPin } from "@/test/public-pin-fixture";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

vi.mock("@/lib/prisma", () => ({ prisma: { member: { findFirst: vi.fn() }, $transaction: vi.fn() } }));
vi.mock("@/lib/public-token", () => ({ resolveChapterByToken: vi.fn() }));
vi.mock("@/lib/profile-access", () => ({ requireProfileAccess: vi.fn() }));
vi.mock("@/lib/profile-access-grant-service", () => ({ consumeProfileAccessGrantForSubmission: vi.fn() }));
vi.mock("@/lib/email", () => ({
  sendProfileSubmissionConfirmationEmail: vi.fn(), sendProfileSubmissionAdminNotificationEmail: vi.fn(),
}));
vi.mock("@/lib/profile-preservation", () => ({
  appendProfileRevision: vi.fn(), canonicalJsonSha256: vi.fn(() => "legacy-hash"), submitProfileRevision: vi.fn(),
}));
vi.mock("@/lib/profile-consolidation-route-adapter", () => ({
  resolvePublicProfileAliasForScopedMember: vi.fn(),
  preparePublicProfileAliasMutationConflictWithPrisma: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { resolveChapterByToken } from "@/lib/public-token";
import { requireProfileAccess } from "@/lib/profile-access";
import { consumeProfileAccessGrantForSubmission } from "@/lib/profile-access-grant-service";
import {
  sendProfileSubmissionAdminNotificationEmail,
  sendProfileSubmissionConfirmationEmail,
} from "@/lib/email";
import { appendProfileRevision, submitProfileRevision } from "@/lib/profile-preservation";
import {
  preparePublicProfileAliasMutationConflictWithPrisma,
  resolvePublicProfileAliasForScopedMember,
} from "@/lib/profile-consolidation-route-adapter";
import { GET, POST } from "./route";

const params = { params: Promise.resolve({ token: "token", memberId: "member-1" }) };
const payload = {
  // An older page can still post this legacy field while existing chapters are OFF.
  otpCode: "123456", requestId: "submit-1", draftId: "draft-1", expectedDraftRevision: 2,
  displayFirstName: "Sasha", displayLastName: "Patel", companyName: "Example", presentingCategory: "Software",
};
const AuthorizedNextRequest = publicPinTestRequest("chapter-1");

function request(body: unknown) {
  return new AuthorizedNextRequest("http://localhost/profile", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
}
const write = { ok: true as const, created: true, replayed: false, submission: { id: "sub-1", revision: 1 } };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin({ id: "chapter-1", name: "Kronos", status: "ACTIVE", settings: {} } as never));
  vi.mocked(prisma.member.findFirst).mockResolvedValue({
  id: "member-1", chapterId: "chapter-1", firstName: "Sasha", lastName: "Patel", email: "sasha@example.com",
  status: "ACTIVE",
  } as never);
  vi.mocked(requireProfileAccess).mockResolvedValue({ ok: true, required: false } as never);
  vi.mocked(resolvePublicProfileAliasForScopedMember).mockResolvedValue({ kind: "RETAIN_SOURCE" });
  vi.mocked(submitProfileRevision).mockResolvedValue(write);
  vi.mocked(prisma.$transaction).mockImplementation(async (callback: any) => callback({}));
});

describe("profile submission preservation adapter", () => {
  it("redirects a fully mapped source GET before reading profile data", async () => {
    vi.mocked(resolvePublicProfileAliasForScopedMember).mockResolvedValue({
      kind: "CANONICAL_REDIRECT", canonicalUrl: "/profile/canonical/member", sourceProfileId: "source-profile",
    });
    const response = await GET(new AuthorizedNextRequest("http://localhost/profile"), params);
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/profile/canonical/member");
  });

  it("keeps an OFF existing chapter compatible while stripping the legacy OTP body", async () => {
    const response = await POST(request(payload), params);

    expect(response.status).toBe(200);
    expect(requireProfileAccess).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      chapterId: "chapter-1", memberId: "member-1", allowConsumed: true,
    }));
    expect(submitProfileRevision).toHaveBeenCalledWith({}, expect.objectContaining({
      chapterId: "chapter-1", memberId: "member-1", draftId: "draft-1", expectedDraftRevision: 2,
      requestId: "submit-1", legacy: false, profileData: expect.not.objectContaining({ otpCode: expect.anything() }),
    }));
    expect(sendProfileSubmissionConfirmationEmail).toHaveBeenCalledTimes(1);
    expect(sendProfileSubmissionAdminNotificationEmail).toHaveBeenCalledTimes(1);
  });

  it("returns D's recoverable conflict rather than accepting a stale submit", async () => {
    vi.mocked(submitProfileRevision).mockResolvedValue({ ok: false, status: 409, currentRevision: 3, recoverable: true });
    const response = await POST(request(payload), params);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ recoverable: true, currentRevision: 3 });
  });

  it.each([
    ["invalid token", () => vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin(null)), payload, 404],
    ["missing member", () => vi.mocked(prisma.member.findFirst).mockResolvedValue(null), payload, 404],
    ["invalid payload", () => undefined, { displayFirstName: "Sasha" }, 400],
  ])("rejects %s before a submission write", async (_label, prepare, body, status) => {
    prepare();
    const response = await POST(request(body), params);
    expect(response.status).toBe(status);
    expect(submitProfileRevision).not.toHaveBeenCalled();
  });

  it("returns a profile-access denial before it writes or notifies", async () => {
    vi.mocked(requireProfileAccess).mockResolvedValue({
      ok: false, response: NextResponse.json({ error: "Profile verification is required" }, { status: 401 }),
    } as never);
    const response = await POST(request(payload), params);
    expect(response.status).toBe(401);
    expect(submitProfileRevision).not.toHaveBeenCalled();
    expect(sendProfileSubmissionConfirmationEmail).not.toHaveBeenCalled();
  });

  it("consumes an ON-policy grant with the exact request and canonical payload hash", async () => {
    vi.mocked(requireProfileAccess).mockResolvedValue({
      ok: true, required: true, grant: { id: "grant-1" }, nonce: "nonce-1",
    } as never);
    vi.mocked(consumeProfileAccessGrantForSubmission).mockImplementation(async (_tx, input: any) => ({
      ok: true,
      write: await input.submit(),
    }) as never);

    const response = await POST(request(payload), params);

    expect(response.status).toBe(200);
    expect(consumeProfileAccessGrantForSubmission).toHaveBeenCalledWith({}, expect.objectContaining({
      grantId: "grant-1", chapterId: "chapter-1", memberId: "member-1", requestId: "submit-1",
      recipient: "sasha@example.com", payloadHash: expect.any(String),
    }));
    expect(submitProfileRevision).toHaveBeenCalledOnce();
  });

  it("routes valid OTP-off and OTP-on submits through the same canonical submission service", async () => {
    const offResponse = await POST(request(payload), params);
    expect(offResponse.status).toBe(200);
    const offInput = vi.mocked(submitProfileRevision).mock.calls[0]?.[1];

    vi.clearAllMocks();
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin({ id: "chapter-1", name: "Kronos", status: "ACTIVE", settings: {} } as never));
    vi.mocked(prisma.member.findFirst).mockResolvedValue({
      id: "member-1", chapterId: "chapter-1", firstName: "Sasha", lastName: "Patel", email: "sasha@example.com", status: "ACTIVE",
    } as never);
    vi.mocked(requireProfileAccess).mockResolvedValue({
      ok: true, required: true, grant: { id: "grant-1" }, nonce: "nonce-1",
    } as never);
    vi.mocked(resolvePublicProfileAliasForScopedMember).mockResolvedValue({ kind: "RETAIN_SOURCE" });
    vi.mocked(submitProfileRevision).mockResolvedValue(write);
    vi.mocked(prisma.$transaction).mockImplementation(async (callback: any) => callback({}));
    vi.mocked(consumeProfileAccessGrantForSubmission).mockImplementation(async (_tx, input: any) => ({
      ok: true,
      write: await input.submit(),
    }) as never);

    const onResponse = await POST(request(payload), params);
    expect(onResponse.status).toBe(200);
    const onInput = vi.mocked(submitProfileRevision).mock.calls[0]?.[1];

    expect(onInput).toEqual(offInput);
  });

  it("routes an old browser payload through the archived compatibility request", async () => {
    const { requestId: _requestId, draftId: _draftId, expectedDraftRevision: _expected, ...legacy } = payload;
    const response = await POST(request(legacy), params);
    expect(response.status).toBe(200);
    expect(submitProfileRevision).toHaveBeenCalledWith({}, expect.objectContaining({
      requestId: "legacy:submit:legacy-hash", legacy: true,
    }));
    expect(sendProfileSubmissionConfirmationEmail).toHaveBeenCalledOnce();
  });

  it("archives an authorized source submission then requires canonical re-verification without a canonical write", async () => {
    vi.mocked(resolvePublicProfileAliasForScopedMember).mockResolvedValue({
      kind: "CANONICAL_REDIRECT", canonicalUrl: "/profile/canonical/member", sourceProfileId: "source-profile",
    });
    vi.mocked(preparePublicProfileAliasMutationConflictWithPrisma).mockResolvedValue({
      kind: "ALIAS_MUTATION_CONFLICT", status: 409, canonicalUrl: "/profile/canonical/member",
      requiresCanonicalOtpReverification: true,
      sourceArchive: { chapterId: "chapter-1", memberId: "member-1", sourceEvent: "profile_consolidation.alias_mutation_conflict", envelope: {} as never },
    });

    const response = await POST(request(payload), params);

    expect(response.status).toBe(409);
    expect(preparePublicProfileAliasMutationConflictWithPrisma).toHaveBeenCalledWith(expect.objectContaining({
      sourceChapterId: "chapter-1", sourceMemberId: "member-1", sourceProfileId: "source-profile", mutationKind: "SUBMISSION",
    }), expect.anything());
    expect(appendProfileRevision).toHaveBeenCalledWith({}, expect.objectContaining({
      chapterId: "chapter-1", memberId: "member-1", sourceEvent: "profile_consolidation.alias_mutation_conflict",
    }));
    expect(submitProfileRevision).not.toHaveBeenCalled();
    expect(sendProfileSubmissionConfirmationEmail).not.toHaveBeenCalled();
  });
});
