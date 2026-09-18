import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: {
      findUnique: vi.fn(),
    },
    scoringRule: {
      findMany: vi.fn(),
    },
    rawActivityData: {
      findMany: vi.fn(),
    },
    monthlyScore: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      upsert: vi.fn(),
    },
    member: {
      findMany: vi.fn(),
    },
  },
}));

import { prisma } from "@/lib/prisma";
import {
  calculateProjectedMemberScore,
  calculateAndStoreProjectedScores,
} from "../projected-calculator";

const CHAPTER_ID = "chapter-1";
const MEMBER_ID = "member-1";

describe("projected-calculator", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
      id: CHAPTER_ID,
      name: "Kronos",
      meetingDay: "WEDNESDAY",
      membershipFee: "1000",
    } as any);

    vi.mocked(prisma.scoringRule.findMany).mockResolvedValue([]);
  });

  it("calculates projected score dropping oldest month and projecting at current pace", async () => {
    // Current period is 2026-09, projected is 2026-10
    // Window for 2026-10 is [2026-05, 2026-06, 2026-07, 2026-08, 2026-09, 2026-10]
    vi.mocked(prisma.rawActivityData.findMany).mockResolvedValue([
      {
        memberId: MEMBER_ID,
        chapterId: CHAPTER_ID,
        reportMonth: "2026-05",
        reportType: "MONTHLY",
        attendanceCount: 4,
        totalMeetings: 4,
        oneToOnes: 4,
        referralsGiven: 4,
        ceus: 4,
        visitorsInvited: 1,
        tyfcbValue: 500,
        sponsorships: 0,
      },
      {
        memberId: MEMBER_ID,
        chapterId: CHAPTER_ID,
        reportMonth: "2026-06",
        reportType: "MONTHLY",
        attendanceCount: 4,
        totalMeetings: 4,
        oneToOnes: 4,
        referralsGiven: 4,
        ceus: 4,
        visitorsInvited: 1,
        tyfcbValue: 500,
        sponsorships: 0,
      },
    ] as any);

    const result = await calculateProjectedMemberScore(
      MEMBER_ID,
      "2026-09",
      "2026-10",
      CHAPTER_ID,
    );

    expect(result).not.toBeNull();
    expect(result?.totalScore).toBeGreaterThan(0);
    expect(result?.meetingsInPeriod).toBeGreaterThan(0);
    expect(["GREEN", "AMBER", "RED", "GREY"]).toContain(result?.colorStatus);
  });

  it("calculates and stores projected scores for all active members", async () => {
    vi.mocked(prisma.member.findMany).mockResolvedValue([
      { id: MEMBER_ID, chapterId: CHAPTER_ID, status: "ACTIVE" },
    ] as any);

    vi.mocked(prisma.rawActivityData.findMany).mockResolvedValue([
      {
        memberId: MEMBER_ID,
        chapterId: CHAPTER_ID,
        reportMonth: "2026-08",
        reportType: "MONTHLY",
        attendanceCount: 4,
        totalMeetings: 4,
        oneToOnes: 4,
        referralsGiven: 4,
        ceus: 4,
        visitorsInvited: 1,
        tyfcbValue: 500,
        sponsorships: 0,
      },
    ] as any);

    const summary = await calculateAndStoreProjectedScores(CHAPTER_ID, "2026-09");
    expect(summary.success).toBe(1);
    expect(prisma.monthlyScore.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          memberId_month: { memberId: MEMBER_ID, month: "2026-10" },
        },
        update: expect.objectContaining({
          scoringRulesVersion: "projected",
        }),
      }),
    );
  });
});
