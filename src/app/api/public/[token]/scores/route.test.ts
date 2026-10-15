import { publicPinTestRequest, withTestPublicPin } from "@/test/public-pin-fixture";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockPrisma = vi.hoisted(() => ({
  monthlyScore: {
    findMany: vi.fn(),
    count: vi.fn(),
    groupBy: vi.fn(),
    aggregate: vi.fn(),
  },
  rawActivityData: { findMany: vi.fn() },
  chapter: { findUnique: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/public-token", () => ({ resolveChapterByToken: vi.fn() }));
vi.mock("@/lib/scoring/calculator", () => ({ getScoringRules: vi.fn() }));
vi.mock("@/lib/scoring/projected-calculator", () => ({ ensureProjectedScores: vi.fn() }));

import { resolveChapterByToken } from "@/lib/public-token";
import { getScoringRules } from "@/lib/scoring/calculator";
import { ensureProjectedScores } from "@/lib/scoring/projected-calculator";
import { GET } from "./route";

const chapter = {
  id: "chapter-a",
  meetingDay: "TUESDAY",
  timezone: "UTC",
  slipCutoffTimeOfDay: "09:00",
};
const params = { params: Promise.resolve({ token: "chapter-a" }) };

const AuthorizedNextRequest = publicPinTestRequest("chapter-a");

function makeRequest(query = "") {
  return new AuthorizedNextRequest(`http://localhost/api/public/chapter-a/scores${query}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-01T12:00:00Z"));
  vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin(chapter as never));
  vi.mocked(getScoringRules).mockResolvedValue({} as never);
  vi.mocked(ensureProjectedScores).mockResolvedValue(undefined);
  mockPrisma.monthlyScore.findMany.mockResolvedValue([]);
  mockPrisma.monthlyScore.count.mockResolvedValue(0);
  mockPrisma.monthlyScore.groupBy.mockResolvedValue([]);
  mockPrisma.monthlyScore.aggregate.mockResolvedValue({ _avg: { totalScore: null } });
  mockPrisma.rawActivityData.findMany.mockResolvedValue([]);
  mockPrisma.chapter.findUnique.mockResolvedValue({ membershipFee: null, currency: "INR" });
});

afterEach(() => vi.useRealTimers());

describe("GET /api/public/:token/scores traffic period", () => {
  it("defaults to the chapter current In Progress window even when no current score exists", async () => {
    const response = await GET(makeRequest(), params);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.reportPeriod).toEqual({
      startMonth: "2026-05",
      endMonth: "2026-10",
      monthsCount: 6,
      periodReset: false,
    });
    expect(body.data.members).toEqual([]);
    expect(mockPrisma.monthlyScore.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ chapterId: "chapter-a", month: "2026-10" }),
    }));
  });

  it("preserves a valid explicit historical window", async () => {
    const response = await GET(makeRequest("?startMonth=2026-04&endMonth=2026-09"), params);
    const body = await response.json();

    expect(body.data.reportPeriod).toMatchObject({
      startMonth: "2026-04",
      endMonth: "2026-09",
      periodReset: false,
    });
  });

  it("resets malformed or incomplete input to the current window honestly", async () => {
    const response = await GET(makeRequest("?period=not-a-month"), params);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.reportPeriod).toMatchObject({
      startMonth: "2026-05",
      endMonth: "2026-10",
      periodReset: true,
    });
  });

  it("resets a partial explicit range rather than treating it as an older report", async () => {
    const response = await GET(makeRequest("?startMonth=2026-04"), params);
    const body = await response.json();

    expect(body.data.reportPeriod).toMatchObject({
      startMonth: "2026-05",
      endMonth: "2026-10",
      periodReset: true,
    });
  });
});
