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
      // Pending-replaces-pending lookup (added 2026-05-01).
      findFirst: vi.fn(),
      update: vi.fn(),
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

vi.mock("@/lib/email", () => ({
  sendProfileSubmissionConfirmationEmail: vi.fn(),
  sendProfileSubmissionAdminNotificationEmail: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { resolveChapterByToken } from "@/lib/public-token";
import { verifyOtp } from "@/lib/otp";
import {
  sendProfileSubmissionConfirmationEmail,
  sendProfileSubmissionAdminNotificationEmail,
} from "@/lib/email";
import { POST } from "./route";

const TOKEN = "valid-token-1234567890";
const CHAPTER_ID = "chapter-aaaaa";
const MEMBER_ID = "member-bbbbb";
const PROFILE_ID = "profile-ccccc";

const params = { params: Promise.resolve({ token: TOKEN, memberId: MEMBER_ID }) };

const mockChapter = { id: CHAPTER_ID, name: "Kronos" } as never;
const mockMember = {
  id: MEMBER_ID,
  chapterId: CHAPTER_ID,
  status: "ACTIVE",
  firstName: "Sasha",
  lastName: "Patel",
  email: "sasha@example.com",
} as never;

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
  // No existing pending by default — tests exercise the create branch.
  // Tests that want to exercise the update branch override this mock.
  vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue(null);
  vi.mocked(prisma.profileSubmission.update).mockResolvedValue({
    id: "submission-1-updated",
    memberProfileId: PROFILE_ID,
    memberId: MEMBER_ID,
    submittedData: minimalValidPayload,
    status: "PENDING",
    submittedAt: new Date("2026-05-01T11:00:00Z"),
  } as never);
  vi.mocked(prisma.profileDraft.deleteMany).mockResolvedValue({ count: 1 } as never);
  vi.mocked(sendProfileSubmissionConfirmationEmail).mockResolvedValue(undefined);
  vi.mocked(sendProfileSubmissionAdminNotificationEmail).mockResolvedValue(undefined);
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

describe("POST /api/public/:token/members/:memberId/profile — pending-replaces-pending", () => {
  // The member-facing rule: at most ONE PENDING submission per member.
  // Submitting again while a PENDING exists must update that row, not
  // create a second one (which is what created Viral Shah's two-pending
  // mess on 2026-05-01 before this guard).

  it("CREATES a new submission when no PENDING exists", async () => {
    vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue(null);

    const res = await POST(makeRequest({ otpCode: "123456", ...minimalValidPayload }), params);

    expect(res.status).toBe(200);
    expect(prisma.profileSubmission.findFirst).toHaveBeenCalledWith({
      where: { memberId: MEMBER_ID, status: "PENDING" },
      orderBy: { submittedAt: "desc" },
    });
    expect(prisma.profileSubmission.create).toHaveBeenCalledTimes(1);
    expect(prisma.profileSubmission.update).not.toHaveBeenCalled();
  });

  it("UPDATES the existing PENDING submission instead of creating a second one", async () => {
    const existingId = "submission-existing-pending";
    vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue({
      id: existingId,
      memberProfileId: PROFILE_ID,
      memberId: MEMBER_ID,
      status: "PENDING",
      submittedAt: new Date("2026-05-01T06:32:00Z"),
    } as never);

    const res = await POST(makeRequest({ otpCode: "123456", ...minimalValidPayload }), params);

    expect(res.status).toBe(200);
    expect(prisma.profileSubmission.create).not.toHaveBeenCalled();
    expect(prisma.profileSubmission.update).toHaveBeenCalledTimes(1);
    expect(prisma.profileSubmission.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: existingId },
        data: expect.objectContaining({
          memberProfileId: PROFILE_ID,
        }),
      }),
    );
  });
});

describe("POST /api/public/:token/members/:memberId/profile — BNI Asks & Gives persistence", () => {
  // Three new one-line networking fields. Verify they survive the full POST
  // path: schema validation → submittedData on the new ProfileSubmission row.

  it("persists specificAsk, generalAsk, specificGive to submittedData", async () => {
    const asks = {
      specificAsk: "Intro to a CFO at a Series-B SaaS company in Ahmedabad",
      generalAsk: "More referrals from healthcare professionals",
      specificGive: "Free 30-min ops review for any chapter member this week",
    };

    const res = await POST(
      makeRequest({ otpCode: "123456", ...minimalValidPayload, ...asks }),
      params,
    );

    expect(res.status).toBe(200);
    expect(prisma.profileSubmission.create).toHaveBeenCalledTimes(1);
    const createCall = vi.mocked(prisma.profileSubmission.create).mock.calls[0][0];
    expect(createCall.data.submittedData).toMatchObject(asks);
  });

  it("rejects 201-char value (zod max(200) guard)", async () => {
    const tooLong = "x".repeat(201);
    const res = await POST(
      makeRequest({
        otpCode: "123456",
        ...minimalValidPayload,
        specificAsk: tooLong,
      }),
      params,
    );

    expect(res.status).toBe(400);
    expect(prisma.profileSubmission.create).not.toHaveBeenCalled();
  });
});

describe("POST /api/public/:token/members/:memberId/profile — submission emails", () => {
  it("sends both emails with the correct arguments on a successful submission", async () => {
    const res = await POST(makeRequest({ otpCode: "123456", ...minimalValidPayload }), params);

    expect(res.status).toBe(200);
    expect(sendProfileSubmissionConfirmationEmail).toHaveBeenCalledWith(
      "sasha@example.com",
      "Sasha Patel",
      "Kronos",
      expect.objectContaining(minimalValidPayload),
    );
    expect(sendProfileSubmissionAdminNotificationEmail).toHaveBeenCalledWith(
      "Kronos",
      "Sasha Patel",
      "sasha@example.com",
      expect.objectContaining(minimalValidPayload),
    );
  });

  it("still returns 200 when both email functions throw", async () => {
    vi.mocked(sendProfileSubmissionConfirmationEmail).mockRejectedValue(
      new Error("SMTP down"),
    );
    vi.mocked(sendProfileSubmissionAdminNotificationEmail).mockRejectedValue(
      new Error("SMTP down"),
    );
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await POST(makeRequest({ otpCode: "123456", ...minimalValidPayload }), params);

    expect(res.status).toBe(200);
    expect(prisma.profileSubmission.create).toHaveBeenCalledTimes(1);
    expect(errSpy).toHaveBeenCalledTimes(2);
    errSpy.mockRestore();
  });

  it("does not send emails again on a resubmission (existing PENDING row updated — only triggers when created)", async () => {
    vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue({
      id: "submission-existing-pending",
      memberProfileId: PROFILE_ID,
      memberId: MEMBER_ID,
      status: "PENDING",
      submittedAt: new Date("2026-05-01T06:32:00Z"),
    } as never);

    const res = await POST(makeRequest({ otpCode: "123456", ...minimalValidPayload }), params);

    expect(res.status).toBe(200);
    expect(prisma.profileSubmission.update).toHaveBeenCalledTimes(1);
    expect(sendProfileSubmissionConfirmationEmail).not.toHaveBeenCalled();
    expect(sendProfileSubmissionAdminNotificationEmail).not.toHaveBeenCalled();
  });
});
