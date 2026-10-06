import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    rawActivityData: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
    member: { findMany: vi.fn() },
  },
}));

import { prisma } from "@/lib/prisma";
import { calculateScoresForMonths, getRolling6MonthActivityData } from "../calculator";

const MEMBER_ID = "11111111-1111-4111-8111-111111111111";

const ROWS = [
  {
    memberId: MEMBER_ID,
    chapterId: "c",
    reportMonth: "2026-04",
    reportType: "MONTHLY",
    attendanceCount: 4,
    totalMeetings: 5,
    oneToOnes: 5,
    referralsGiven: 10,
    ceus: 0,
    visitorsInvited: 1,
    tyfcbValue: 100,
    sponsorships: 0,
  },
  {
    memberId: MEMBER_ID,
    chapterId: "c",
    reportMonth: "2026-04",
    reportType: "SLIPS_AUDIT",
    attendanceCount: 99,
    totalMeetings: 99,
    oneToOnes: 99,
    referralsGiven: 99,
    ceus: 99,
    visitorsInvited: 99,
    tyfcbValue: 99,
    sponsorships: 99,
  },
];

describe("getRolling6MonthActivityData()", () => {
  beforeEach(() => {
    vi.mocked(prisma.rawActivityData.findMany).mockReset();
    // Smart mock: simulate Prisma's where filter so the test only passes
    // when the function's `where` clause includes `reportType: 'MONTHLY'`.
    vi.mocked(prisma.rawActivityData.findMany).mockImplementation(
      ((args: { where?: { reportType?: string } } | undefined) => {
        const where = args?.where;
        return Promise.resolve(
          ROWS.filter(
            (r) => !where?.reportType || r.reportType === where.reportType
          )
        );
      }) as never
    );
  });

  it("passes reportType=MONTHLY in the Prisma where clause", async () => {
    await getRolling6MonthActivityData(MEMBER_ID, "2026-04", "WEDNESDAY");

    const callArgs = vi.mocked(prisma.rawActivityData.findMany).mock.calls[0][0];
    expect(callArgs).toBeDefined();
    expect(callArgs!.where).toMatchObject({ reportType: "MONTHLY" });
  });

  it("does not pollute scoring inputs with SLIPS_AUDIT rows for the same (memberId, reportMonth)", async () => {
    const result = await getRolling6MonthActivityData(
      MEMBER_ID,
      "2026-04",
      "WEDNESDAY"
    );

    // April should reflect MONTHLY row only — not summed with SLIPS_AUDIT.
    const aprilEntry = result.monthlyActivityData.find(
      (m) => m.month === "2026-04"
    );
    expect(aprilEntry).toBeDefined();
    expect(aprilEntry!.oneToOnes).toBe(5);
    expect(aprilEntry!.referralsGiven).toBe(10);
    expect(aprilEntry!.attendanceCount).toBe(4);
    // Cumulative rolling totals also use MONTHLY only.
    expect(result.visitorsInvited).toBe(1);
    expect(result.tyfcbValue).toBe(100);
  });
});

describe("calculateScoresForMonths()", () => {
  it("calculates exactly the requested historical months and never projections", async () => {
    vi.mocked(prisma.member.findMany).mockResolvedValue([] as never);

    const result = await calculateScoresForMonths("chapter-1", ["2026-02", "2026-03", "2026-04"]);

    expect(result).toEqual({ monthsProcessed: 3, membersProcessed: 0 });
    expect(prisma.member.findMany).toHaveBeenCalledTimes(3);
  });
});
