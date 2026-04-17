import { prisma } from "@/lib/prisma";
import { filterConsecutiveGreenMembers } from "./rules/consecutive-green-members";

/**
 * Counts that drive the three rules-based slides. Used by the slide-health
 * diagnostic endpoint to report why a slide renders blank.
 *
 * Query semantics match `./generators/rules-based.ts` exactly:
 * - `latestMonth` is picked across ALL chapters (no chapter filter).
 * - `champions` counts MonthlyScore rows for that latest month (no chapter
 *   filter — matches the generator).
 * - `greenSmiley` requires the member to be GREEN in 3 consecutive months
 *   EXCLUDING the current (latest) month, scoped to `chapterId`.
 * - `fiveConsecutiveGreen` requires the member to be GREEN in 5 consecutive
 *   months EXCLUDING the current (latest) month, scoped to `chapterId`.
 * - `clubTierMembers` counts members in `RawActivityData` (MONTHLY, latest
 *   month, chapter-scoped) whose `rawRowData.lifetimeSponsorships >= 4`.
 */
export type RulesBasedCounts = {
  latestMonth: string | null;
  champions: number; // slide_37_champions
  greenSmiley: number; // slide_21_green_smiley
  fiveConsecutiveGreen: number; // slide_21b_5_consecutive_months
  clubTierMembers: number; // slide_18_club_recognition (members with >=4 lifetime)
  clubTierNote: string; // human reason when zero (e.g., "lifetimeSponsorships absent in raw data")
};

async function countConsecutiveGreen(
  chapterId: string,
  currentMonth: string,
  requiredMonths: number
): Promise<number> {
  const previousMonths = await prisma.monthlyScore.findMany({
    where: { chapterId, month: { lt: currentMonth } },
    select: { month: true },
    distinct: ["month"],
    orderBy: { month: "desc" },
    take: requiredMonths,
  });
  if (previousMonths.length !== requiredMonths) return 0;
  const greenRows = await prisma.monthlyScore.findMany({
    where: {
      chapterId,
      colorStatus: "GREEN",
      month: { in: previousMonths.map((m) => m.month) },
    },
    select: { memberId: true, totalScore: true },
  });
  return filterConsecutiveGreenMembers(
    greenRows.map((r) => ({ memberId: r.memberId, totalScore: r.totalScore, member: {} })),
    requiredMonths
  ).length;
}

export async function loadRulesBasedCounts(chapterId: string): Promise<RulesBasedCounts> {
  const latestMonth = await prisma.monthlyScore.findFirst({
    orderBy: { month: "desc" },
    select: { month: true },
  });
  if (!latestMonth) {
    return {
      latestMonth: null,
      champions: 0,
      greenSmiley: 0,
      fiveConsecutiveGreen: 0,
      clubTierMembers: 0,
      clubTierNote: "No monthly score data yet",
    };
  }

  const champions = await prisma.monthlyScore.count({ where: { month: latestMonth.month } });

  const greenSmiley = await countConsecutiveGreen(chapterId, latestMonth.month, 3);
  const fiveConsecutiveGreen = await countConsecutiveGreen(chapterId, latestMonth.month, 5);

  // Club tier: members with lifetimeSponsorships >= 4
  const rawRows = await prisma.rawActivityData.findMany({
    where: { chapterId, reportMonth: latestMonth.month, reportType: "MONTHLY" },
    select: { rawRowData: true },
  });
  let clubTierMembers = 0;
  let rowsWithKey = 0;
  for (const row of rawRows) {
    const rd = row.rawRowData as Record<string, unknown> | null;
    if (rd && "lifetimeSponsorships" in rd) rowsWithKey++;
    const v = Number(rd?.lifetimeSponsorships ?? 0);
    if (v >= 4) clubTierMembers++;
  }
  let clubTierNote = "";
  if (clubTierMembers === 0) {
    if (rawRows.length === 0) clubTierNote = `No MONTHLY raw data for ${latestMonth.month}`;
    else if (rowsWithKey === 0)
      clubTierNote = "lifetimeSponsorships key absent in raw data — re-run worker fetch";
    else clubTierNote = `No members with ≥4 lifetime sponsorships in ${latestMonth.month}`;
  }

  return {
    latestMonth: latestMonth.month,
    champions,
    greenSmiley,
    fiveConsecutiveGreen,
    clubTierMembers,
    clubTierNote,
  };
}
