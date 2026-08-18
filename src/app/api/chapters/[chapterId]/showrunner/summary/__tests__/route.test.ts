import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { mockPrisma, mockAuth } = vi.hoisted(() => {
  const mockAuth = vi.fn();
  const mockPrisma = {
    user: { findUnique: vi.fn() },
    chapter: { findUnique: vi.fn() },
    member: { groupBy: vi.fn() },
    attendanceRecord: { findFirst: vi.fn(), groupBy: vi.fn() },
    profileSubmission: { count: vi.fn() },
    meetingScript: { count: vi.fn() },
    presidentTodo: { groupBy: vi.fn() },
    seatingOrder: { findFirst: vi.fn() },
  } as Record<string, Record<string, ReturnType<typeof vi.fn>>>;
  return { mockPrisma, mockAuth };
});

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));

import { GET } from "../route";

const CHAPTER_ID = "chapter-1";

function makeRequest(): NextRequest {
  return new NextRequest(`http://x/api/chapters/${CHAPTER_ID}/showrunner/summary`);
}

function mockShowrunnerSession() {
  mockAuth.mockResolvedValue({
    user: { id: "u1", role: "LT_MEMBER", chapterId: CHAPTER_ID },
  });
  (mockPrisma.user.findUnique as ReturnType<typeof vi.fn>)
    .mockResolvedValueOnce({
      memberId: "m1",
      member: { designations: [{ roleDefinition: { slug: "showrunner" } }] },
    })
    .mockResolvedValueOnce({
      memberId: "m1",
      member: { designations: [{ roleDefinition: { slug: "showrunner" } }] },
    });
}

describe("showrunner summary route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockShowrunnerSession();
    (mockPrisma.chapter.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      meetingDay: "WEDNESDAY",
      lastDeckNumbering: null,
    });
    (mockPrisma.member.groupBy as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    (mockPrisma.attendanceRecord.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    (mockPrisma.profileSubmission.count as ReturnType<typeof vi.fn>).mockResolvedValue(0);
    (mockPrisma.meetingScript.count as ReturnType<typeof vi.fn>).mockResolvedValue(0);
    (mockPrisma.presidentTodo.groupBy as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    (mockPrisma.seatingOrder.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(null);
  });

  it("returns the aggregated summary with access flags", async () => {
    const res = await GET(makeRequest(), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.members).toEqual({ active: 0, onLeave: 0, inactive: 0, total: 0 });
    expect(json.canManage).toBe(true);
    expect(json.isPresident).toBe(false);
  });

  it("returns 401 without a session", async () => {
    mockAuth.mockResolvedValue(null);
    const res = await GET(makeRequest(), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    expect(res.status).toBe(401);
  });

  it("returns 403 for users of other chapters", async () => {
    mockAuth.mockResolvedValue({
      user: { id: "u2", role: "CHAPTER_ADMIN", chapterId: "other-chapter" },
    });
    const res = await GET(makeRequest(), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    expect(res.status).toBe(403);
  });
});