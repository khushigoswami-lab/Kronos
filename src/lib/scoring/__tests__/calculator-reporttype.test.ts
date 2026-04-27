import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock the prisma module before importing calculator
vi.mock("@/lib/prisma", () => ({
  prisma: {
    rawActivityData: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
    chapter: {
      findUnique: vi.fn(),
    },
    scoringRule: {
      findMany: vi.fn(),
    },
  },
}));

import { prisma } from "@/lib/prisma";
import {
  getRolling6MonthActivityData,
  getRolling6MonthData,
  getRawActivityData,
} from "@/lib/scoring/calculator";

const findManyMock = vi.mocked(prisma.rawActivityData.findMany);
const findFirstMock = vi.mocked(prisma.rawActivityData.findFirst);

describe("calculator queries reportType=MONTHLY only", () => {
  beforeEach(() => {
    findManyMock.mockReset();
    findFirstMock.mockReset();
    findManyMock.mockResolvedValue([]);
    findFirstMock.mockResolvedValue(null);
  });

  it("getRolling6MonthActivityData filters by reportType=MONTHLY", async () => {
    await getRolling6MonthActivityData("member-1", "2026-04", "WEDNESDAY");

    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          memberId: "member-1",
          reportMonth: { in: expect.any(Array) },
          reportType: "MONTHLY",
        }),
      })
    );
  });

  it("getRolling6MonthData filters by reportType=MONTHLY", async () => {
    await getRolling6MonthData("member-1", "2026-04");

    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          memberId: "member-1",
          reportType: "MONTHLY",
        }),
      })
    );
  });

  it("getRawActivityData filters by reportType=MONTHLY", async () => {
    await getRawActivityData("member-1", "2026-04");

    expect(findFirstMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          memberId: "member-1",
          reportMonth: "2026-04",
          reportType: "MONTHLY",
        }),
      })
    );
  });
});

import { recalculateAllScores } from "@/lib/scoring/calculator";

describe("recalculateAllScores reportType filter", () => {
  beforeEach(() => {
    findManyMock.mockReset();
    findManyMock.mockResolvedValue([]);
  });

  it("activityMonths query filters by reportType=MONTHLY", async () => {
    await recalculateAllScores("chapter-1");

    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          chapterId: "chapter-1",
          reportType: "MONTHLY",
        }),
      })
    );
  });
});
