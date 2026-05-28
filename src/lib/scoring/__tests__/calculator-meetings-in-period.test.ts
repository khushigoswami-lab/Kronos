import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: { findUnique: vi.fn() },
    scoringRule: { findMany: vi.fn() },
    rawActivityData: { findMany: vi.fn(), findFirst: vi.fn() },
  },
}));

import { prisma } from "@/lib/prisma";
import { calculateMemberScore } from "../calculator";

const MEMBER_ID = "11111111-1111-4111-8111-111111111111";
const CHAPTER_ID = "22222222-2222-4222-8222-222222222222";
const TARGET_MONTH = "2026-04";

function chapterFixture() {
  return {
    id: CHAPTER_ID,
    name: "Test Chapter",
    meetingDay: "WEDNESDAY",
    membershipFee: 0,
    timezone: "Asia/Kolkata",
    slipCutoffTimeOfDay: null,
  };
}

function setupMocks(rawRows: Array<Record<string, unknown>>) {
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue(
    chapterFixture() as never,
  );
  // Empty scoringRule list -> calculator falls back to DEFAULT_SCORING_RULES
  vi.mocked(prisma.scoringRule.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.rawActivityData.findMany).mockResolvedValue(
    rawRows as never,
  );
}

describe("calculateMemberScore() returns meetingsInPeriod", () => {
  beforeEach(() => {
    vi.mocked(prisma.chapter.findUnique).mockReset();
    vi.mocked(prisma.scoringRule.findMany).mockReset();
    vi.mocked(prisma.rawActivityData.findMany).mockReset();
  });

  it("sums totalMeetings across the rolling 6-month window for a tenured member", async () => {
    // 6 months of MONTHLY data ending in 2026-04 (so window = Nov '25 .. Apr '26).
    const rows = [
      { reportMonth: "2025-11", totalMeetings: 5 },
      { reportMonth: "2025-12", totalMeetings: 4 },
      { reportMonth: "2026-01", totalMeetings: 5 },
      { reportMonth: "2026-02", totalMeetings: 4 },
      { reportMonth: "2026-03", totalMeetings: 4 },
      { reportMonth: "2026-04", totalMeetings: 4 },
    ].map((m) => ({
      memberId: MEMBER_ID,
      chapterId: CHAPTER_ID,
      reportType: "MONTHLY",
      reportMonth: m.reportMonth,
      totalMeetings: m.totalMeetings,
      attendanceCount: m.totalMeetings,
      oneToOnes: 0,
      referralsGiven: 0,
      ceus: 0,
      visitorsInvited: 0,
      tyfcbValue: 0,
      sponsorships: 0,
    }));
    setupMocks(rows);

    const result = await calculateMemberScore(MEMBER_ID, TARGET_MONTH, CHAPTER_ID);

    expect(result).not.toBeNull();
    // 5 + 4 + 5 + 4 + 4 + 4 = 26
    expect(result!.meetingsInPeriod).toBe(26);
  });

  it("reflects partial tenure: returns only the months the member has data for", async () => {
    // Newly-inducted member with 3 months of data in the 6-month window.
    const rows = [
      { reportMonth: "2026-02", totalMeetings: 4 },
      { reportMonth: "2026-03", totalMeetings: 4 },
      { reportMonth: "2026-04", totalMeetings: 4 },
    ].map((m) => ({
      memberId: MEMBER_ID,
      chapterId: CHAPTER_ID,
      reportType: "MONTHLY",
      reportMonth: m.reportMonth,
      totalMeetings: m.totalMeetings,
      attendanceCount: m.totalMeetings,
      oneToOnes: 0,
      referralsGiven: 0,
      ceus: 0,
      visitorsInvited: 0,
      tyfcbValue: 0,
      sponsorships: 0,
    }));
    setupMocks(rows);

    const result = await calculateMemberScore(MEMBER_ID, TARGET_MONTH, CHAPTER_ID);

    expect(result).not.toBeNull();
    // Newly inducted: 4 + 4 + 4 = 12 (NO cap at 26 — trust the actual value)
    expect(result!.meetingsInPeriod).toBe(12);
  });

  it("returns 0 meetingsInPeriod when no data exists for the period", async () => {
    setupMocks([]);

    const result = await calculateMemberScore(MEMBER_ID, TARGET_MONTH, CHAPTER_ID);

    // No data -> calculator returns null (existing behaviour).
    expect(result).toBeNull();
  });

  it("does NOT cap at 26 — extra weekday meetings (27+) are legitimate", async () => {
    // A chapter that runs an occasional extra training event can have >26
    // meetings in a 6-month window. R15 Hard Rule #7: trust the value.
    const rows = [
      { reportMonth: "2025-11", totalMeetings: 5 },
      { reportMonth: "2025-12", totalMeetings: 5 },
      { reportMonth: "2026-01", totalMeetings: 5 },
      { reportMonth: "2026-02", totalMeetings: 5 },
      { reportMonth: "2026-03", totalMeetings: 5 },
      { reportMonth: "2026-04", totalMeetings: 5 },
    ].map((m) => ({
      memberId: MEMBER_ID,
      chapterId: CHAPTER_ID,
      reportType: "MONTHLY",
      reportMonth: m.reportMonth,
      totalMeetings: m.totalMeetings,
      attendanceCount: m.totalMeetings,
      oneToOnes: 0,
      referralsGiven: 0,
      ceus: 0,
      visitorsInvited: 0,
      tyfcbValue: 0,
      sponsorships: 0,
    }));
    setupMocks(rows);

    const result = await calculateMemberScore(MEMBER_ID, TARGET_MONTH, CHAPTER_ID);

    expect(result).not.toBeNull();
    expect(result!.meetingsInPeriod).toBe(30);
  });
});
