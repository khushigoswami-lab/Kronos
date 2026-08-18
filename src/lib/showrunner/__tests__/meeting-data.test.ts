import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    chapter: { findUnique: vi.fn() },
    member: { groupBy: vi.fn() },
    attendanceRecord: {
      findFirst: vi.fn(),
      groupBy: vi.fn(),
    },
    profileSubmission: { count: vi.fn() },
    meetingScript: { count: vi.fn() },
    presidentTodo: { groupBy: vi.fn() },
    seatingOrder: { findFirst: vi.fn() },
  },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { buildShowrunnerSummary } from "../meeting-data";

const CHAPTER_ID = "chapter-1";

describe("buildShowrunnerSummary", () => {
  beforeEach(() => vi.clearAllMocks());

  it("aggregates members, pending reviews, scripts, todos, seating, and deck", async () => {
    mockPrisma.chapter.findUnique.mockResolvedValue({
      meetingDay: "WEDNESDAY",
      lastDeckNumbering: { slidesCount: 42, generatedAt: "2026-08-01T10:00:00.000Z" },
    });
    mockPrisma.member.groupBy.mockResolvedValue([
      { status: "ACTIVE", _count: { _all: 8 } },
      { status: "ON_LEAVE", _count: { _all: 1 } },
      { status: "INACTIVE", _count: { _all: 3 } },
    ]);
    mockPrisma.attendanceRecord.findFirst.mockResolvedValue({
      meetingDate: new Date("2026-08-12T00:00:00.000Z"),
      status: "ABSENT",
    });
    mockPrisma.attendanceRecord.groupBy.mockResolvedValue([
      { status: "ABSENT", _count: { _all: 2 } },
      { status: "SUB", _count: { _all: 1 } },
    ]);
    mockPrisma.profileSubmission.count.mockResolvedValue(4);
    mockPrisma.meetingScript.count.mockResolvedValue(3);
    mockPrisma.presidentTodo.groupBy.mockResolvedValue([
      { isCompleted: false, _count: { _all: 5 } },
      { isCompleted: true, _count: { _all: 2 } },
    ]);
    mockPrisma.seatingOrder.findFirst.mockResolvedValue({ id: "s1" });

    const summary = await buildShowrunnerSummary(CHAPTER_ID);

    expect(summary.members).toEqual({ active: 8, onLeave: 1, inactive: 3, total: 12 });
    expect(summary.attendance).toEqual({
      latestMeetingDate: "2026-08-12",
      absences: 2,
      subs: 1,
      recordsCount: 3,
    });
    expect(summary.profileSubmissions.pending).toBe(4);
    expect(summary.scripts.count).toBe(3);
    expect(summary.todos).toEqual({ open: 5, total: 7 });
    expect(summary.seating.published).toBe(true);
    expect(summary.lastDeck).toEqual({
      slidesCount: 42,
      generatedAt: "2026-08-01T10:00:00.000Z",
    });
    expect(summary.nextMeetingDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("handles chapters with no data yet", async () => {
    mockPrisma.chapter.findUnique.mockResolvedValue({
      meetingDay: "WEDNESDAY",
      lastDeckNumbering: null,
    });
    mockPrisma.member.groupBy.mockResolvedValue([]);
    mockPrisma.attendanceRecord.findFirst.mockResolvedValue(null);
    mockPrisma.profileSubmission.count.mockResolvedValue(0);
    mockPrisma.meetingScript.count.mockResolvedValue(0);
    mockPrisma.presidentTodo.groupBy.mockResolvedValue([]);
    mockPrisma.seatingOrder.findFirst.mockResolvedValue(null);

    const summary = await buildShowrunnerSummary(CHAPTER_ID);

    expect(summary.members).toEqual({ active: 0, onLeave: 0, inactive: 0, total: 0 });
    expect(summary.attendance).toEqual({
      latestMeetingDate: null,
      absences: 0,
      subs: 0,
      recordsCount: 0,
    });
    expect(summary.todos).toEqual({ open: 0, total: 0 });
    expect(summary.seating.published).toBe(false);
    expect(summary.lastDeck).toBeNull();
  });
});