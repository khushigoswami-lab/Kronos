import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { mockPrisma, mockAuth } = vi.hoisted(() => ({
  mockPrisma: {
    profileSubmission: {
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    memberProfile: {
      update: vi.fn(),
    },
    chapterDesignation: {
      count: vi.fn(),
    },
    $transaction: vi.fn(),
  },
  mockAuth: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/profile-snapshot", () => ({
  snapshotMemberProfile: vi.fn().mockResolvedValue(undefined),
}));

import { PUT as updateSubmission } from "../[id]/route";

const CHAPTER_ID = "chapter-1";
const SUBMISSION_ID = "sub-123";

function makeParams() {
  return { params: Promise.resolve({ chapterId: CHAPTER_ID, id: SUBMISSION_ID }) };
}

describe("PUT /api/chapters/[chapterId]/profile-submissions/[id] - VP Authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 403 when user is an LT_MEMBER without VP designation (e.g. Secretary or Showrunner)", async () => {
    mockAuth.mockResolvedValue({
      user: {
        id: "u-sec",
        role: "LT_MEMBER",
        chapterId: CHAPTER_ID,
        memberId: "m-sec",
        designations: ["secretary-treasurer"],
      },
    });

    const req = new NextRequest(
      `http://localhost/api/chapters/chapter-1/profile-submissions/${SUBMISSION_ID}`,
      {
        method: "PUT",
        body: JSON.stringify({ action: "approve" }),
      },
    );

    const res = await updateSubmission(req, makeParams());
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain("Vice President or Chapter Admin access required");
  });

  it("allows a user with vice-president designation to approve submissions", async () => {
    mockAuth.mockResolvedValue({
      user: {
        id: "u-vp",
        role: "LT_MEMBER",
        chapterId: CHAPTER_ID,
        memberId: "m-vp",
        designations: ["vice-president"],
      },
    });

    mockPrisma.profileSubmission.findFirst.mockResolvedValue({
      id: SUBMISSION_ID,
      status: "PENDING",
      submittedData: { displayFirstName: "John", displayLastName: "Doe" },
      memberProfile: { memberId: "m-target" },
    });

    mockPrisma.$transaction.mockImplementation(async (callback) => {
      return callback({
        memberProfile: { update: vi.fn() },
        profileSubmission: { update: vi.fn(), updateMany: vi.fn() },
      });
    });

    const req = new NextRequest(
      `http://localhost/api/chapters/chapter-1/profile-submissions/${SUBMISSION_ID}`,
      {
        method: "PUT",
        body: JSON.stringify({ action: "approve" }),
      },
    );

    const res = await updateSubmission(req, makeParams());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.status).toBe("APPROVED");
  });

  it("allows Chapter Admin operator to approve submissions", async () => {
    mockAuth.mockResolvedValue({
      user: {
        id: "u-admin",
        role: "CHAPTER_ADMIN",
        chapterId: CHAPTER_ID,
        memberId: null,
      },
    });

    mockPrisma.profileSubmission.findFirst.mockResolvedValue({
      id: SUBMISSION_ID,
      status: "PENDING",
      submittedData: { displayFirstName: "John" },
      memberProfile: { memberId: "m-target" },
    });

    mockPrisma.$transaction.mockImplementation(async (callback) => {
      return callback({
        memberProfile: { update: vi.fn() },
        profileSubmission: { update: vi.fn(), updateMany: vi.fn() },
      });
    });

    const req = new NextRequest(
      `http://localhost/api/chapters/chapter-1/profile-submissions/${SUBMISSION_ID}`,
      {
        method: "PUT",
        body: JSON.stringify({ action: "approve" }),
      },
    );

    const res = await updateSubmission(req, makeParams());
    expect(res.status).toBe(200);
  });
});
