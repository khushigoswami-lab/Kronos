import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/prisma", () => ({ prisma: { member: { findFirst: vi.fn() }, $transaction: vi.fn() } }));
vi.mock("@/lib/public-token", () => ({ resolveChapterByToken: vi.fn() }));
vi.mock("@/lib/otp", () => ({ verifyOtp: vi.fn() }));
vi.mock("@/lib/email", () => ({
  sendProfileSubmissionConfirmationEmail: vi.fn(), sendProfileSubmissionAdminNotificationEmail: vi.fn(),
}));
vi.mock("@/lib/profile-preservation", () => ({
  canonicalJsonSha256: vi.fn(() => "legacy-hash"), submitProfileRevision: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { resolveChapterByToken } from "@/lib/public-token";
import { verifyOtp } from "@/lib/otp";
import {
  sendProfileSubmissionAdminNotificationEmail,
  sendProfileSubmissionConfirmationEmail,
} from "@/lib/email";
import { submitProfileRevision } from "@/lib/profile-preservation";
import { POST } from "./route";

const params = { params: Promise.resolve({ token: "token", memberId: "member-1" }) };
const payload = { otpCode: "123456", requestId: "submit-1", draftId: "draft-1", expectedDraftRevision: 2,
  displayFirstName: "Sasha", displayLastName: "Patel", companyName: "Example", presentingCategory: "Software" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(resolveChapterByToken).mockResolvedValue({ id: "chapter-1", name: "Kronos" } as never);
  vi.mocked(prisma.member.findFirst).mockResolvedValue({
    id: "member-1", chapterId: "chapter-1", firstName: "Sasha", lastName: "Patel", email: "sasha@example.com",
  } as never);
  vi.mocked(verifyOtp).mockResolvedValue(true);
  vi.mocked(prisma.$transaction).mockImplementation(async (callback) => callback({} as never));
});

describe("profile submission preservation adapter", () => {
  it("seals through the transaction service instead of deleting the draft", async () => {
    vi.mocked(submitProfileRevision).mockResolvedValue({ ok: true, created: true, replayed: false, submission: { id: "sub-1", revision: 1 } });
    const response = await POST(new NextRequest("http://localhost/profile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }), params);

    expect(response.status).toBe(200);
    expect(submitProfileRevision).toHaveBeenCalledWith({}, expect.objectContaining({
      chapterId: "chapter-1", memberId: "member-1", draftId: "draft-1", expectedDraftRevision: 2,
      requestId: "submit-1", legacy: false,
    }));
    expect(sendProfileSubmissionConfirmationEmail).toHaveBeenCalledTimes(1);
    expect(sendProfileSubmissionAdminNotificationEmail).toHaveBeenCalledTimes(1);
  });

  it("returns a recoverable conflict rather than accepting a stale submit", async () => {
    vi.mocked(submitProfileRevision).mockResolvedValue({ ok: false, status: 409, currentRevision: 3, recoverable: true });
    const response = await POST(new NextRequest("http://localhost/profile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }), params);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ recoverable: true, currentRevision: 3 });
  });

  it.each([
    ["invalid token", () => vi.mocked(resolveChapterByToken).mockResolvedValue(null), payload, 404],
    ["missing member", () => vi.mocked(prisma.member.findFirst).mockResolvedValue(null), payload, 404],
    ["missing OTP", () => undefined, { ...payload, otpCode: undefined }, 400],
    ["invalid payload", () => undefined, { otpCode: "123456", displayFirstName: "Sasha" }, 400],
  ])("rejects %s before a submission write", async (_label, prepare, body, status) => {
    prepare();
    const response = await POST(new NextRequest("http://localhost/profile", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    }), params);
    expect(response.status).toBe(status);
    expect(submitProfileRevision).not.toHaveBeenCalled();
  });

  it("does not write or notify when OTP verification fails", async () => {
    vi.mocked(verifyOtp).mockResolvedValue(false);
    const response = await POST(new NextRequest("http://localhost/profile", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
    }), params);
    expect(response.status).toBe(401);
    expect(submitProfileRevision).not.toHaveBeenCalled();
    expect(sendProfileSubmissionConfirmationEmail).not.toHaveBeenCalled();
  });

  it("routes an old browser payload through the archived compatibility request", async () => {
    vi.mocked(submitProfileRevision).mockResolvedValue({
      ok: true, created: false, replayed: false, submission: { id: "sub-1", revision: 2 },
    });
    const { requestId: _requestId, draftId: _draftId, expectedDraftRevision: _expected, ...legacy } = payload;
    const response = await POST(new NextRequest("http://localhost/profile", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(legacy),
    }), params);
    expect(response.status).toBe(200);
    expect(submitProfileRevision).toHaveBeenCalledWith({}, expect.objectContaining({
      requestId: "legacy:submit:legacy-hash", legacy: true,
    }));
    expect(sendProfileSubmissionConfirmationEmail).not.toHaveBeenCalled();
  });
});
