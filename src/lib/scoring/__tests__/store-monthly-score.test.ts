import { describe, it, expect, vi, beforeEach } from "vitest";
import { Prisma } from "@prisma/client";

// Mock the prisma module before importing calculator
vi.mock("@/lib/prisma", () => ({
  prisma: {
    monthlyScore: {
      upsert: vi.fn(),
      findUnique: vi.fn(),
    },
  },
}));

import { prisma } from "@/lib/prisma";
import { storeMonthlyScore, storeNoDataScore } from "@/lib/scoring/calculator";
import type { MonthlyScoreResult } from "@/lib/scoring/types";

const upsertMock = vi.mocked(prisma.monthlyScore.upsert);
const findUniqueMock = vi.mocked(prisma.monthlyScore.findUnique);

function makeResult(): MonthlyScoreResult {
  return {
    attendance: { score: 5, rate: 0.9 },
    oneToOne: { score: 4, perWeek: 1 },
    ceu: { score: 3, perWeek: 0.5 },
    referral: { score: 6, perWeek: 1.2 },
    tyfcb: { score: 5, ratio: 1.5 },
    visitor: { score: 4, count: 2 },
    sponsor: { score: 3, count: 1 },
    totalScore: 30,
    colorStatus: "GREEN",
    totalScoreColor: "GREEN",
  } as unknown as MonthlyScoreResult;
}

describe("storeMonthlyScore CSV-import preservation", () => {
  beforeEach(() => {
    upsertMock.mockReset();
    findUniqueMock.mockReset();
    upsertMock.mockResolvedValue({} as never);
  });

  it("does NOT overwrite an existing csv-import row", async () => {
    findUniqueMock.mockResolvedValue({
      scoringRulesVersion: "csv-import",
    } as never);

    await storeMonthlyScore("member-1", "chapter-1", "2026-04", makeResult());

    expect(findUniqueMock).toHaveBeenCalledWith({
      where: { memberId_month: { memberId: "member-1", month: "2026-04" } },
      select: { scoringRulesVersion: true },
    });
    expect(upsertMock).not.toHaveBeenCalled();
  });

  it("upserts when no existing row", async () => {
    findUniqueMock.mockResolvedValue(null);

    await storeMonthlyScore("member-1", "chapter-1", "2026-04", makeResult());

    expect(upsertMock).toHaveBeenCalledTimes(1);
    const args = upsertMock.mock.calls[0][0] as Prisma.MonthlyScoreUpsertArgs;
    expect(args.where).toEqual({
      memberId_month: { memberId: "member-1", month: "2026-04" },
    });
    expect((args.update as { scoringRulesVersion: string }).scoringRulesVersion).toBe("1.0");
  });

  it("upserts when existing row has version=1.0 (auto-calculated)", async () => {
    findUniqueMock.mockResolvedValue({
      scoringRulesVersion: "1.0",
    } as never);

    await storeMonthlyScore("member-1", "chapter-1", "2026-04", makeResult());

    expect(upsertMock).toHaveBeenCalledTimes(1);
  });
});

describe("storeNoDataScore CSV-import preservation", () => {
  beforeEach(() => {
    upsertMock.mockReset();
    findUniqueMock.mockReset();
    upsertMock.mockResolvedValue({} as never);
  });

  it("does NOT overwrite an existing csv-import row", async () => {
    findUniqueMock.mockResolvedValue({
      scoringRulesVersion: "csv-import",
    } as never);

    await storeNoDataScore("member-1", "chapter-1", "2026-04");

    expect(upsertMock).not.toHaveBeenCalled();
  });

  it("upserts a no-data score when no existing row", async () => {
    findUniqueMock.mockResolvedValue(null);

    await storeNoDataScore("member-1", "chapter-1", "2026-04");

    expect(upsertMock).toHaveBeenCalledTimes(1);
  });
});
