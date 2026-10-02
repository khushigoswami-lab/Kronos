import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/prisma", () => ({
  prisma: { member: { findFirst: vi.fn() }, profileDraft: { findFirst: vi.fn() }, $transaction: vi.fn() },
}));
vi.mock("@/lib/public-token", () => ({ resolveChapterByToken: vi.fn() }));
vi.mock("@/lib/otp", () => ({ checkOtp: vi.fn() }));
vi.mock("@/lib/profile-preservation", () => ({
  canonicalJsonSha256: vi.fn(() => "legacy-hash"), saveProfileDraftRevision: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { resolveChapterByToken } from "@/lib/public-token";
import { checkOtp } from "@/lib/otp";
import { saveProfileDraftRevision } from "@/lib/profile-preservation";
import { GET, PUT } from "./route";

const params = { params: Promise.resolve({ token: "token", memberId: "member-1" }) };
const request = (body?: unknown) => new NextRequest("http://localhost/draft", {
  method: body === undefined ? "GET" : "PUT",
  headers: { "content-type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(resolveChapterByToken).mockResolvedValue({ id: "chapter-1" } as never);
  vi.mocked(prisma.member.findFirst).mockResolvedValue({ id: "member-1" } as never);
  vi.mocked(prisma.$transaction).mockImplementation(async (callback) => callback({} as never));
});

describe("profile draft preservation adapter", () => {
  it("exposes only an EDITING draft and reports a sealed head separately", async () => {
    vi.mocked(prisma.profileDraft.findFirst)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "sealed", revision: 5, state: "SUBMITTED" } as never);

    const response = await GET(request(), params);

    expect(await response.json()).toEqual({
      data: null, updatedAt: null, draftId: null, revision: null,
      closedDraft: { id: "sealed", revision: 5, state: "SUBMITTED" },
    });
  });

  it("returns recoverable 409 for a delayed sealed-draft autosave", async () => {
    vi.mocked(checkOtp).mockResolvedValue(true);
    vi.mocked(saveProfileDraftRevision).mockResolvedValue({
      ok: false, status: 409, currentRevision: 5, recoverable: true,
    });

    const response = await PUT(request({
      otpCode: "123456", draftData: { late: true }, draftId: "sealed", expectedRevision: 5, requestId: "late-1",
    }), params);

    expect(response.status).toBe(409);
    expect(saveProfileDraftRevision).toHaveBeenCalledWith({}, expect.objectContaining({
      chapterId: "chapter-1", memberId: "member-1", draftId: "sealed", requestId: "late-1",
    }));
  });
});
