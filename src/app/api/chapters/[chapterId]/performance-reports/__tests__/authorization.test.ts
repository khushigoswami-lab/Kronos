import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAuth, mockAuthorizeChapterAction, mockPrisma, mockAggregateReport } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorizeChapterAction: vi.fn(),
  mockPrisma: {
    chapter: { findUnique: vi.fn() },
    rawActivityData: { findMany: vi.fn() },
  },
  mockAggregateReport: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorizeChapterAction,
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/reports/performance-report", () => ({
  aggregatePerformanceReport: mockAggregateReport,
  orderMembersBySeating: vi.fn(),
}));
vi.mock("@/lib/ppt/seating-members", () => ({ loadPublishedSeatingMembers: vi.fn() }));
vi.mock("@/lib/utils/current-period", () => ({ getCurrentPeriodMonth: vi.fn() }));

import { GET } from "../route";

const CHAPTER_ID = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";
const liveLt = { user: { id: "lt-1", role: "LT_MEMBER" } };

function paramsFor(chapterId = CHAPTER_ID) {
  return { params: Promise.resolve({ chapterId }) };
}

describe("GET /api/chapters/[chapterId]/performance-reports authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue(liveLt);
    mockAuthorizeChapterAction.mockResolvedValue({
      ok: true,
      actor: { userId: "lt-1" },
    });
    mockPrisma.chapter.findUnique.mockResolvedValue({
      id: CHAPTER_ID,
      meetingDay: "WEDNESDAY",
      timezone: "Asia/Kolkata",
      slipCutoffTimeOfDay: null,
    });
    mockPrisma.rawActivityData.findMany.mockResolvedValue([]);
    mockAggregateReport.mockReturnValue({ members: [] });
  });

  it("returns a central foreign/inactive denial before activity or member data is read", async () => {
    const denial = NextResponse.json({ error: "Forbidden" }, { status: 403 });
    mockAuthorizeChapterAction.mockResolvedValue({ ok: false, response: denial });

    const response = await GET(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/performance-reports?month=2026-10`),
      paramsFor(),
    );

    expect(response.status).toBe(403);
    expect(mockAuthorizeChapterAction).toHaveBeenCalledWith(liveLt, CHAPTER_ID, "member.read");
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.rawActivityData.findMany).not.toHaveBeenCalled();
  });

  it("keeps the authorized primary/supporting LT report read workflow", async () => {
    const response = await GET(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/performance-reports?month=2026-10`),
      paramsFor(),
    );

    expect(response.status).toBe(200);
    expect(mockAuthorizeChapterAction).toHaveBeenCalledWith(liveLt, CHAPTER_ID, "member.read");
    expect(mockPrisma.rawActivityData.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ chapterId: CHAPTER_ID }) }),
    );
  });
});
