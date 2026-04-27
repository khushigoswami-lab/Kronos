// Unit test for the side effect that submission wipes any in-progress draft.
//
// This is the only behavior of the profile POST that Task 2 owns; the rest of
// POST / GET continues to be exercised end-to-end. We mock Prisma + libs and
// assert profileDraft.deleteMany is called after a successful submission.

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    member: { findFirst: vi.fn() },
    memberProfile: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    profileSubmission: {
      create: vi.fn(),
    },
    profileDraft: {
      deleteMany: vi.fn(),
    },
  },
}));

vi.mock("@/lib/public-token", () => ({
  resolveChapterByToken: vi.fn(),
}));

vi.mock("@/lib/otp", () => ({
  verifyOtp: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { resolveChapterByToken } from "@/lib/public-token";
import { verifyOtp } from "@/lib/otp";
import { POST } from "./route";

const TOKEN = "valid-token-1234567890";
const CHAPTER_ID = "chapter-aaaaa";
const MEMBER_ID = "member-bbbbb";
const PROFILE_ID = "profile-ccccc";

const params = { params: Promise.resolve({ token: TOKEN, memberId: MEMBER_ID }) };

const mockChapter = { id: CHAPTER_ID, name: "Kronos" } as never;
const mockMember = { id: MEMBER_ID, chapterId: CHAPTER_ID, status: "ACTIVE" } as never;

// Minimal payload that satisfies profileSubmissionSchema (only required string fields).
const minimalValidPayload = {
  displayFirstName: "Sasha",
  displayLastName: "Patel",
  companyName: "TechnoDoc Solutions",
  presentingCategory: "Software development",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(resolveChapterByToken).mockResolvedValue(mockChapter);
  vi.mocked(prisma.member.findFirst).mockResolvedValue(mockMember);
  vi.mocked(verifyOtp).mockResolvedValue(true);
  vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue({
    id: PROFILE_ID,
    memberId: MEMBER_ID,
  } as never);
  vi.mocked(prisma.profileSubmission.create).mockResolvedValue({
    id: "submission-1",
    memberProfileId: PROFILE_ID,
    memberId: MEMBER_ID,
    submittedData: minimalValidPayload,
    status: "PENDING",
    submittedAt: new Date("2026-04-27T11:00:00Z"),
  } as never);
  vi.mocked(prisma.profileDraft.deleteMany).mockResolvedValue({ count: 1 } as never);
});

function makeRequest(body: unknown): NextRequest {
  return new NextRequest(
    `http://localhost/api/public/${TOKEN}/members/${MEMBER_ID}/profile`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }
  );
}

describe("POST /api/public/:token/members/:memberId/profile — draft cleanup side effect", () => {
  it("calls profileDraft.deleteMany after a successful submission", async () => {
    const res = await POST(makeRequest({ otpCode: "123456", ...minimalValidPayload }), params);

    expect(res.status).toBe(200);
    expect(prisma.profileSubmission.create).toHaveBeenCalledTimes(1);
    expect(prisma.profileDraft.deleteMany).toHaveBeenCalledWith({
      where: { memberId: MEMBER_ID },
    });
  });

  it("does NOT delete the draft when OTP is invalid (submission never created)", async () => {
    vi.mocked(verifyOtp).mockResolvedValue(false);

    const res = await POST(makeRequest({ otpCode: "wrong", ...minimalValidPayload }), params);

    expect(res.status).toBe(401);
    expect(prisma.profileSubmission.create).not.toHaveBeenCalled();
    expect(prisma.profileDraft.deleteMany).not.toHaveBeenCalled();
  });

  it("still returns 200 when draft cleanup throws (submission already committed)", async () => {
    vi.mocked(prisma.profileDraft.deleteMany).mockRejectedValueOnce(
      new Error("transient db error"),
    );
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await POST(makeRequest({ otpCode: "123456", ...minimalValidPayload }), params);

    expect(res.status).toBe(200);
    expect(prisma.profileSubmission.create).toHaveBeenCalledTimes(1);
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();
  });
});
