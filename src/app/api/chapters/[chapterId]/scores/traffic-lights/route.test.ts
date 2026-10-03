import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockPrisma = vi.hoisted(() => ({
  chapter: { findUnique: vi.fn() },
  monthlyScore: {
    findMany: vi.fn(),
    count: vi.fn(),
    groupBy: vi.fn(),
    aggregate: vi.fn(),
  },
  rawActivityData: { findMany: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: vi.fn().mockResolvedValue({ ok: true, actor: { userId: "period-fixture", role: "SUPER_ADMIN", chapterId: "chapter-a" } }) }));
vi.mock("@/lib/scoring/calculator", () => ({ getScoringRules: vi.fn() }));
vi.mock("@/lib/scoring/projected-calculator", () => ({ ensureProjectedScores: vi.fn() }));

import { auth } from "@/lib/auth";
import { getScoringRules } from "@/lib/scoring/calculator";
import { GET } from "./route";

const CHAPTER_ID = "chapter-a";
const params = { params: Promise.resolve({ chapterId: CHAPTER_ID }) };

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-01T12:00:00Z"));
  vi.mocked(auth).mockResolvedValue({ user: { role: "SYSTEM_ADMIN" } } as never);
  mockPrisma.chapter.findUnique.mockResolvedValue({
    id: CHAPTER_ID,
    meetingDay: "TUESDAY",
    timezone: "UTC",
    slipCutoffTimeOfDay: "09:00",
    membershipFee: null,
    currency: "INR",
  });
  vi.mocked(getScoringRules).mockResolvedValue({} as never);
  mockPrisma.monthlyScore.findMany.mockResolvedValue([]);
  mockPrisma.monthlyScore.count.mockResolvedValue(0);
  mockPrisma.monthlyScore.groupBy.mockResolvedValue([]);
  mockPrisma.monthlyScore.aggregate.mockResolvedValue({ _avg: { totalScore: null } });
  mockPrisma.rawActivityData.findMany.mockResolvedValue([]);
});

afterEach(() => vi.useRealTimers());

describe("GET /api/chapters/:chapterId/scores/traffic-lights traffic period", () => {
  it("uses the chapter current In Progress window rather than imported score recency", async () => {
    const response = await GET(
      new NextRequest("http://localhost/api/chapters/chapter-a/scores/traffic-lights"),
      params,
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.reportPeriod).toEqual({
      startMonth: "2026-05",
      endMonth: "2026-10",
      monthsCount: 6,
      periodReset: false,
    });
    expect(mockPrisma.monthlyScore.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ chapterId: CHAPTER_ID, month: "2026-10" }),
    }));
  });

  it("keeps an explicit valid range and resets a stale range", async () => {
    const historical = await GET(
      new NextRequest("http://localhost/api/chapters/chapter-a/scores/traffic-lights?startMonth=2026-04&endMonth=2026-09"),
      params,
    );
    expect((await historical.json()).data.reportPeriod).toMatchObject({
      startMonth: "2026-04",
      endMonth: "2026-09",
      periodReset: false,
    });

    const stale = await GET(
      new NextRequest("http://localhost/api/chapters/chapter-a/scores/traffic-lights?period=2024-01"),
      params,
    );
    expect((await stale.json()).data.reportPeriod).toMatchObject({
      startMonth: "2026-05",
      endMonth: "2026-10",
      periodReset: true,
    });
  });
});
