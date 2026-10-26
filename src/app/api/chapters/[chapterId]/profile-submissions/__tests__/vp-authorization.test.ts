import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockPrisma, mockAuth, mockAuthorize, mockIsChapterOperator } = vi.hoisted(() => ({
  mockPrisma: {
    profileSubmission: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    memberProfile: { update: vi.fn() },
    $transaction: vi.fn(),
  },
  mockAuth: vi.fn(),
  mockAuthorize: vi.fn(),
  mockIsChapterOperator: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/chapter-api-access", () => ({ userMayAccessChapterRoute: vi.fn().mockResolvedValue(true) }));
vi.mock("@/lib/authorization", () => ({
  isChapterOperator: mockIsChapterOperator,
  hasDesignation: vi.fn().mockResolvedValue(false),
  ROLE_SLUGS: { VP: "vp" },
}));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mockAuthorize }));
vi.mock("@/lib/profile-snapshot", () => ({ snapshotMemberProfile: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/profile-preservation", () => ({
  acquireProfileMemberLock: vi.fn().mockResolvedValue(undefined),
  appendProfileRevision: vi.fn().mockResolvedValue({ snapshotId: "preserved" }),
  buildPreservationEnvelope: vi.fn((input) => input),
}));

import { PUT as updateSubmission } from "../[id]/route";

const CHAPTER_ID = "chapter-1";
const SUBMISSION_ID = "sub-123";

function makeParams() {
  return { params: Promise.resolve({ chapterId: CHAPTER_ID, id: SUBMISSION_ID }) };
}

function request() {
  return new NextRequest(
    `http://localhost/api/chapters/${CHAPTER_ID}/profile-submissions/${SUBMISSION_ID}`,
    { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "approve" }) },
  );
}

function allowProfileReview(userId = "live-reviewer") {
  mockAuthorize.mockResolvedValue({
    ok: true,
    actor: { userId, capabilities: ["profile.review.approve"] },
  });
}

function pendingSubmission() {
  return {
    id: SUBMISSION_ID,
    status: "PENDING",
    revision: 4,
    submittedData: { displayFirstName: "John", displayLastName: "Doe" },
    memberProfile: { memberId: "member-target", id: "profile-target" },
  };
}

describe("PUT /api/chapters/[chapterId]/profile-submissions/[id] review authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({
      user: { id: "cached-showrunner", role: "LT_MEMBER", chapterId: CHAPTER_ID, memberId: "member-reviewer" },
    });
    mockIsChapterOperator.mockResolvedValue(true);
    mockPrisma.$transaction.mockImplementation(async (callback: (tx: unknown) => unknown) => callback({
      memberProfile: {
        findUnique: vi.fn().mockResolvedValue({ id: "profile-target", displayFirstName: "Before" }),
        update: vi.fn().mockResolvedValue({ id: "profile-target", displayFirstName: "After" }),
      },
      profileSubmission: {
        // In-transaction re-read of the PENDING submission under the member lock.
        findFirst: vi.fn().mockResolvedValue({
          submittedData: pendingSubmission().submittedData,
          memberProfile: { member: { chapterId: CHAPTER_ID } },
        }),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
    }));
  });

  it("rejects a Showrunner whose current policy grant has been revoked before it reads a submission", async () => {
    mockIsChapterOperator.mockResolvedValue(false);
    mockAuthorize.mockResolvedValue({
      ok: false,
      response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }),
    });

    const response = await updateSubmission(request(), makeParams());

    expect(response.status).toBe(403);
    expect(mockPrisma.profileSubmission.findFirst).not.toHaveBeenCalled();
    expect(mockAuthorize).toHaveBeenCalledWith(
      expect.objectContaining({ user: expect.objectContaining({ id: "cached-showrunner" }) }),
      CHAPTER_ID,
      "profile.review.approve",
    );
  });

  it("accepts the current role-policy grant regardless of cached allowed pages", async () => {
    allowProfileReview("live-showrunner");
    mockPrisma.profileSubmission.findFirst.mockResolvedValue(pendingSubmission());

    const response = await updateSubmission(request(), makeParams());

    expect(response.status).toBe(200);
    expect(mockAuthorize).toHaveBeenCalledWith(expect.anything(), CHAPTER_ID, "profile.review.approve");
  });

  it("scopes the pending submission lookup to the requested chapter", async () => {
    allowProfileReview();
    mockPrisma.profileSubmission.findFirst.mockResolvedValue(null);

    const response = await updateSubmission(request(), makeParams());

    expect(response.status).toBe(404);
    expect(mockPrisma.profileSubmission.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        id: SUBMISSION_ID,
        status: "PENDING",
        memberProfile: { is: { member: { is: { chapterId: CHAPTER_ID } } } },
      }),
    }));
  });
});
