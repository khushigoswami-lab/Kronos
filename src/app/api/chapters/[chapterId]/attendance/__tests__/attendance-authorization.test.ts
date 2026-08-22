import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { mockPrisma, mockAuth } = vi.hoisted(() => ({
  mockPrisma: {
    member: { count: vi.fn() },
    attendanceRecord: {
      deleteMany: vi.fn(),
      upsert: vi.fn(),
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

import { PUT as updateAttendance } from "../route";

const CHAPTER_ID = "chapter-1";
const MEMBER_ID = "11111111-1111-4111-a111-111111111111";

function makeParams() {
  return { params: Promise.resolve({ chapterId: CHAPTER_ID }) };
}

describe("PUT /api/chapters/[chapterId]/attendance - Authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 403 when user is an LT_MEMBER without attendance role (e.g. Showrunner or Education)", async () => {
    mockAuth.mockResolvedValue({
      user: {
        id: "u-showrunner",
        role: "LT_MEMBER",
        chapterId: CHAPTER_ID,
        memberId: "m-showrunner",
        designations: ["showrunner"],
      },
    });

    const req = new NextRequest(
      "http://localhost/api/chapters/chapter-1/attendance",
      {
        method: "PUT",
        body: JSON.stringify({
          meetingDate: "2026-08-20",
          updates: [{ memberId: MEMBER_ID, status: "PRESENT" }],
        }),
      },
    );

    const res = await updateAttendance(req, makeParams());
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain("Attendance Coordinator, VP, or Chapter Admin access required");
  });

  it("allows Attendance Coordinator to bulk update attendance", async () => {
    mockAuth.mockResolvedValue({
      user: {
        id: "u-att",
        role: "LT_MEMBER",
        chapterId: CHAPTER_ID,
        memberId: "m-att",
        designations: ["attendance-coordinator"],
      },
    });

    mockPrisma.member.count.mockResolvedValue(1);
    mockPrisma.$transaction.mockImplementation(async (callback) => {
      return callback({
        attendanceRecord: {
          deleteMany: vi.fn(),
          upsert: vi.fn(),
        },
      });
    });

    const req = new NextRequest(
      "http://localhost/api/chapters/chapter-1/attendance",
      {
        method: "PUT",
        body: JSON.stringify({
          meetingDate: "2026-08-20",
          updates: [{ memberId: MEMBER_ID, status: "PRESENT" }],
        }),
      },
    );

    const res = await updateAttendance(req, makeParams());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
  });

  it("allows Vice President to bulk update attendance", async () => {
    mockAuth.mockResolvedValue({
      user: {
        id: "u-vp",
        role: "LT_MEMBER",
        chapterId: CHAPTER_ID,
        memberId: "m-vp",
        designations: ["vice-president"],
      },
    });

    mockPrisma.member.count.mockResolvedValue(1);
    mockPrisma.$transaction.mockImplementation(async (callback) => {
      return callback({
        attendanceRecord: {
          deleteMany: vi.fn(),
          upsert: vi.fn(),
        },
      });
    });

    const req = new NextRequest(
      "http://localhost/api/chapters/chapter-1/attendance",
      {
        method: "PUT",
        body: JSON.stringify({
          meetingDate: "2026-08-20",
          updates: [{ memberId: MEMBER_ID, status: "SUB" }],
        }),
      },
    );

    const res = await updateAttendance(req, makeParams());
    expect(res.status).toBe(200);
  });
});
