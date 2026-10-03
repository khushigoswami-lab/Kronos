import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { mockPrisma, mockAuth, mockAuthorizeChapterAction } = vi.hoisted(() => {
  const mockAuth = vi.fn();
  const mockAuthorizeChapterAction = vi.fn();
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
  return { mockPrisma, mockAuth, mockAuthorizeChapterAction };
});

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorizeChapterAction,
}));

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
  mockSummaryAuthorization();
}

function mockSummaryAuthorization(overrides: Record<string, unknown> = {}) {
  mockAuthorizeChapterAction.mockResolvedValue({
    ok: true,
    actor: {
      userId: "live-showrunner",
      role: "LT_MEMBER",
      chapterId: CHAPTER_ID,
      memberId: "m1",
      capabilities: ["meeting.build.read", "meeting.build.edit"],
      permissionRevision: "live-revision",
      isPresident: false,
      ...overrides,
    },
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
    expect(mockAuthorizeChapterAction).toHaveBeenCalledWith(
      expect.anything(),
      CHAPTER_ID,
      "meeting.build.read",
    );
  });

  it("returns 401 without a session", async () => {
    mockAuth.mockResolvedValue(null);
    mockAuthorizeChapterAction.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    });
    const res = await GET(makeRequest(), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    expect(res.status).toBe(401);
  });

  it("returns 403 for users of other chapters", async () => {
    mockAuth.mockResolvedValue({
      user: { id: "u2", role: "CHAPTER_ADMIN", chapterId: "other-chapter" },
    });
    mockAuthorizeChapterAction.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });
    const res = await GET(makeRequest(), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    expect(res.status).toBe(403);
  });

  it("returns the central denial before loading aggregate chapter data", async () => {
    mockAuthorizeChapterAction.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const res = await GET(makeRequest(), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });

    expect(res.status).toBe(403);
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.member.groupBy).not.toHaveBeenCalled();
    expect(mockPrisma.attendanceRecord.findFirst).not.toHaveBeenCalled();
  });

  it("keeps a live plain member summary read-only", async () => {
    mockSummaryAuthorization({
      userId: "live-plain",
      memberId: "m-plain",
      capabilities: ["meeting.build.read"],
      isPresident: false,
    });

    const res = await GET(makeRequest(), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.canManage).toBe(false);
    expect(json.isPresident).toBe(false);
  });
});
