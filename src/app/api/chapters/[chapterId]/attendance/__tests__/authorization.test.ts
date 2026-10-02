import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { mockAuth, mockAuthorize, mockPrisma } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorize: vi.fn(),
  mockPrisma: {
    member: { findMany: vi.fn(), count: vi.fn() },
    attendanceRecord: { findMany: vi.fn(), deleteMany: vi.fn(), upsert: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorize,
}));

import { GET, PUT } from "../route";

const CHAPTER_ID = "11111111-1111-4111-8111-111111111111";
const MEMBER_ID = "22222222-2222-4222-8222-222222222222";
const actor = {
  userId: "actor-a",
  role: "LT_MEMBER",
  chapterId: CHAPTER_ID,
  memberId: null,
  capabilities: ["attendance.read", "attendance.edit"],
  permissionRevision: "test",
};
const params = { params: Promise.resolve({ chapterId: CHAPTER_ID }) };

describe("attendance central authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ user: { id: actor.userId, role: actor.role } });
    mockAuthorize.mockResolvedValue({ ok: true, actor });
    mockPrisma.member.findMany.mockResolvedValue([]);
    mockPrisma.attendanceRecord.findMany.mockResolvedValue([]);
    mockPrisma.member.count.mockResolvedValue(1);
    mockPrisma.$transaction.mockImplementation(async (callback: (tx: unknown) => unknown) =>
      callback({ attendanceRecord: mockPrisma.attendanceRecord }),
    );
  });

  it("uses attendance.read before reading same-chapter attendance", async () => {
    const response = await GET(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/attendance?meetingDate=2026-10-03`),
      params,
    );

    expect(response.status).toBe(200);
    expect(mockAuthorize).toHaveBeenCalledWith(
      expect.anything(),
      CHAPTER_ID,
      "attendance.read",
    );
  });

  it("uses attendance.edit before validating or mutating bulk updates", async () => {
    const response = await PUT(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/attendance`, {
        method: "PUT",
        body: JSON.stringify({
          meetingDate: "2026-10-03",
          updates: [{ memberId: MEMBER_ID, status: "ABSENT" }],
        }),
      }),
      params,
    );

    expect(response.status).toBe(200);
    expect(mockAuthorize).toHaveBeenCalledWith(
      expect.anything(),
      CHAPTER_ID,
      "attendance.edit",
    );
  });

  it("returns the central denial before any attendance read or write", async () => {
    mockAuthorize.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await GET(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/attendance?meetingDate=2026-10-03`),
      params,
    );

    expect(response.status).toBe(403);
    expect(mockPrisma.member.findMany).not.toHaveBeenCalled();
    expect(mockPrisma.attendanceRecord.findMany).not.toHaveBeenCalled();
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it("keeps a foreign member id from opening the attendance transaction", async () => {
    mockPrisma.member.count.mockResolvedValue(0);

    const response = await PUT(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/attendance`, {
        method: "PUT",
        body: JSON.stringify({
          meetingDate: "2026-10-03",
          updates: [{ memberId: MEMBER_ID, status: "ABSENT" }],
        }),
      }),
      params,
    );

    expect(response.status).toBe(400);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });
});
