import { prisma } from "@/lib/prisma";
import { filterConsecutiveGreenMembers } from "./rules/consecutive-green-members";
import { previousCalendarMonths } from "./rules/previous-calendar-months.mjs";
import {
  countClubTierValues,
  parseLifetimeSponsorships,
} from "./rules/club-tiers";
import { previousCalendarMonth } from "./rules/previous-calendar-month";
import { topByMetric } from "./rules/top-by-metric";
import { getCurrentPeriodMonth } from "@/lib/utils/current-period";

/**
 * Counts that drive the rules-based slides. Used by the slide-health
 * diagnostic endpoint to report why a slide renders blank.
 *
 * Query semantics match `./generators/rules-based.ts` exactly:
 * - `latestMonth` is the chapter-local current traffic month, independent of
 *   import recency in any chapter.
 * - `greenSmiley` requires the member to be GREEN in 3 consecutive months
 *   EXCLUDING the current (latest) month, scoped to `chapterId`.
 * - `fiveConsecutiveGreen` requires the member to be GREEN in 5 consecutive
 *   months EXCLUDING the current (latest) month, scoped to `chapterId`.
 * - club tiers count RawActivityData rows (MONTHLY, latest month,
 *   chapter-scoped) in the shared exclusive lifetime sponsorship ranges.
 * - `palmsReferralsLastMonth` sums referralsGiven from PALMS rows for the
 *   previous calendar month (ACTIVE members only).
 * - `oneToOnesThisWeek`, `referralsThisWeek`, `tyfcbThisWeek`,
 *   `visitorsThisWeek` sum the respective metric from the latest SLIPS_AUDIT
 *   row per ACTIVE member.
 * - `championMostReferrals`, `championMost121s`, `championMostVisitors`,
 *   `championMostTyfcb` count tied winners for each PALMS champion category
 *   (0 if all zero or no PALMS data).
 */
export type RulesBasedCounts = {
  latestMonth: string | null;
  greenSmiley: number; // slide_21_green_smiley
  fiveConsecutiveGreen: number; // slide_21b_5_consecutive_months
  silverClubMembers: number; // slide_18_silver_club (4-5)
  goldClubMembers: number; // slide_18b_gold_club (6-7)
  vilfredoClubMembers: number; // slide_19_vilfredo_club (8-11 lifetime sponsorships)
  doubleDiamondClubMembers: number; // slide_20_double_diamond_club (12-17)
  tripleDiamondClub: number; // slide_20a_triple_diamond_club (18-23)
  fourDiamondsClub: number; // slide_20b_four_diamonds_club (24+)
  clubTierNote: string; // human reason when ALL club tiers are zero (e.g., "lifetimeSponsorships absent in raw data")
  palmsReferralsLastMonth: number; // slide_58_referral_last_month
  oneToOnesThisWeek: number; // slide_83_121_this_week
  referralsThisWeek: number; // slide_84_referrals_this_week
  tyfcbThisWeek: number; // slide_85_tyfcb_this_week (raw rupee value)
  visitorsThisWeek: number; // slide_86_visitors_this_week
  championMostReferrals: number; // slide_37_champions (Most Referrals tied winners)
  championMost121s: number; // slide_37_champions (Most 1-2-1s tied winners)
  championMostVisitors: number; // slide_37_champions (Most Visitors tied winners)
  championMostTyfcb: number; // slide_37_champions (Most TYFCB tied winners)
  // C20: Birthday Announcement — number of active members with birthday in
  // the upcoming meeting window. 0 = slide hidden; ceil(n/8) = rendered pages.
  // NOTE: This count is computed WITHOUT the window calculation at health-check
  // time because the health check doesn't know the generation date. We use
  // "members with any dateOfBirth set and ACTIVE" as a proxy; the actual
  // filter happens at generation time. This gives a conservative estimate.
  upcomingBirthdayMembers: number; // slide_03a_birthdays
};

async function countConsecutiveGreen(
  chapterId: string,
  currentMonth: string,
  requiredMonths: number
): Promise<number> {
  const expectedMonths = previousCalendarMonths(currentMonth, requiredMonths);
  const previousMonths = await prisma.monthlyScore.findMany({
    where: { chapterId, month: { in: expectedMonths } },
    select: { month: true },
    distinct: ["month"],
    orderBy: { month: "desc" },
  });
  const availableMonths = new Set(previousMonths.map((row) => row.month));
  if (expectedMonths.some((month) => !availableMonths.has(month))) return 0;
  const greenRows = await prisma.monthlyScore.findMany({
    where: {
      chapterId,
      colorStatus: "GREEN",
      month: { in: expectedMonths },
      member: { status: "ACTIVE" },
    },
    select: { memberId: true, totalScore: true },
  });
  return filterConsecutiveGreenMembers(
    greenRows.map((r) => ({ memberId: r.memberId, totalScore: r.totalScore, member: {} })),
    requiredMonths
  ).length;
}

export async function loadRulesBasedCounts(
  chapterId: string,
  cutoff?: Date,
): Promise<RulesBasedCounts> {
  // R14: when a cutoff is supplied, every RawActivityData read is constrained
  // to rows imported strictly before the cutoff. Non-deck callers
  // (slide-health, slide-numbering) pass no cutoff, preserving the legacy
  // "show all available data" semantic.
  const importedAtFilter = cutoff ? { importedAt: { lt: cutoff } } : {};

  const trafficChapter = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: {
      meetingDay: true,
      timezone: true,
      slipCutoffTimeOfDay: true,
    },
  });
  const latestMonth = trafficChapter
    ? {
        month: getCurrentPeriodMonth(
          new Date(),
          trafficChapter.meetingDay,
          trafficChapter.timezone,
          trafficChapter.slipCutoffTimeOfDay,
        ),
      }
    : null;
  if (!latestMonth) {
    return {
      latestMonth: null,
      greenSmiley: 0,
      fiveConsecutiveGreen: 0,
      silverClubMembers: 0,
      goldClubMembers: 0,
      vilfredoClubMembers: 0,
      doubleDiamondClubMembers: 0,
      tripleDiamondClub: 0,
      fourDiamondsClub: 0,
      clubTierNote: "No monthly score data yet",
      palmsReferralsLastMonth: 0,
      oneToOnesThisWeek: 0,
      referralsThisWeek: 0,
      tyfcbThisWeek: 0,
      visitorsThisWeek: 0,
      championMostReferrals: 0,
      championMost121s: 0,
      championMostVisitors: 0,
      championMostTyfcb: 0,
      upcomingBirthdayMembers: 0,
    };
  }

  const greenSmiley = await countConsecutiveGreen(chapterId, latestMonth.month, 3);
  const fiveConsecutiveGreen = await countConsecutiveGreen(chapterId, latestMonth.month, 5);

  // Club tiers: raw-row membership scope with no Member.status filter.
  const rawRows = await prisma.rawActivityData.findMany({
    where: {
      chapterId,
      reportMonth: latestMonth.month,
      reportType: "MONTHLY",
      ...importedAtFilter,
    },
    select: { rawRowData: true },
  });
  let rowsWithKey = 0;
  let rowsWithUsableLifetime = 0;
  const lifetimeValues: unknown[] = [];
  for (const row of rawRows) {
    const rawData = row.rawRowData as Record<string, unknown> | null;
    if (rawData && "lifetimeSponsorships" in rawData) {
      rowsWithKey += 1;
      const lifetime = parseLifetimeSponsorships(rawData.lifetimeSponsorships);
      if (lifetime !== null) {
        rowsWithUsableLifetime += 1;
        lifetimeValues.push(lifetime);
      }
    }
  }
  const {
    silverClubMembers,
    goldClubMembers,
    vilfredoClubMembers,
    doubleDiamondClubMembers,
    tripleDiamondClub,
    fourDiamondsClub,
  } = countClubTierValues(lifetimeValues);

  let clubTierNote = "";
  if (rawRows.length === 0) {
    clubTierNote = `No MONTHLY raw data for ${latestMonth.month}`;
  } else if (rowsWithKey === 0) {
    clubTierNote = "lifetimeSponsorships key absent in raw data — re-run worker fetch";
  } else if (rowsWithUsableLifetime === 0) {
    clubTierNote = "lifetimeSponsorships values blank or non-numeric — re-run worker fetch";
  }

  // ── slide_58: previous-calendar-month PALMS referralsGiven sum (ACTIVE members) ──
  const prevMonth = previousCalendarMonth();
  const palmsRows = await prisma.rawActivityData.findMany({
    where: {
      chapterId,
      reportType: "MONTHLY",
      reportMonth: prevMonth,
      member: { status: "ACTIVE" },
      ...importedAtFilter,
    },
    select: { referralsGiven: true },
  });
  const palmsReferralsLastMonth = palmsRows.reduce((sum, r) => sum + r.referralsGiven, 0);

  // ── Weekly stat sums (slides 83-86) — latest SLIPS_AUDIT snapshot per ACTIVE member ──
  const activeIds = (
    await prisma.member.findMany({
      where: { chapterId, status: "ACTIVE" },
      select: { id: true },
    })
  ).map((m) => m.id);

  // Distinct+orderBy keeps one newest row per member (see rules-based.ts).
  const slipsRows =
    activeIds.length === 0
      ? []
      : await prisma.rawActivityData.findMany({
          where: {
            chapterId,
            reportType: "SLIPS_AUDIT",
            memberId: { in: activeIds },
            ...importedAtFilter,
          },
          orderBy: { importedAt: "desc" },
          distinct: ["memberId"],
          select: {
            memberId: true,
            referralsGiven: true,
            oneToOnes: true,
            visitorsInvited: true,
            tyfcbValue: true,
            importedAt: true,
          },
        });
  const latestSlips = slipsRows;

  const oneToOnesThisWeek = latestSlips.reduce((s, r) => s + r.oneToOnes, 0);
  const referralsThisWeek = latestSlips.reduce((s, r) => s + r.referralsGiven, 0);
  const tyfcbThisWeek = latestSlips.reduce((s, r) => s + Number(r.tyfcbValue), 0);
  const visitorsThisWeek = latestSlips.reduce((s, r) => s + r.visitorsInvited, 0);

  // ── slide_37 champions — 4 PALMS categories, count tied winners each ──
  const champRows = await prisma.rawActivityData.findMany({
    where: {
      chapterId,
      reportType: "MONTHLY",
      reportMonth: prevMonth,
      member: { status: "ACTIVE" },
      ...importedAtFilter,
    },
    select: {
      memberId: true,
      referralsGiven: true,
      oneToOnes: true,
      visitorsInvited: true,
      tyfcbValue: true,
    },
  });

  const championMostReferrals = topByMetric(
    champRows.map((r) => ({ memberId: r.memberId, value: r.referralsGiven, member: {} }))
  ).length;
  const championMost121s = topByMetric(
    champRows.map((r) => ({ memberId: r.memberId, value: r.oneToOnes, member: {} }))
  ).length;
  const championMostVisitors = topByMetric(
    champRows.map((r) => ({ memberId: r.memberId, value: r.visitorsInvited, member: {} }))
  ).length;
  const championMostTyfcb = topByMetric(
    champRows.map((r) => ({ memberId: r.memberId, value: Number(r.tyfcbValue), member: {} }))
  ).length;

  // ── C20: count active members with a dateOfBirth set ──
  // At health-check time we don't know the generation date, so we use the
  // presence of any dateOfBirth as a proxy. The actual window filter runs
  // at generation time — this just tells slide-health "data is plausible".
  const upcomingBirthdayMembers = await prisma.memberProfile.count({
    where: {
      member: { chapterId, status: "ACTIVE" },
      dateOfBirth: { not: null },
    },
  });

  return {
    latestMonth: latestMonth.month,
    greenSmiley,
    fiveConsecutiveGreen,
    silverClubMembers,
    goldClubMembers,
    vilfredoClubMembers,
    doubleDiamondClubMembers,
    tripleDiamondClub,
    fourDiamondsClub,
    clubTierNote,
    palmsReferralsLastMonth,
    oneToOnesThisWeek,
    referralsThisWeek,
    tyfcbThisWeek,
    visitorsThisWeek,
    championMostReferrals,
    championMost121s,
    championMostVisitors,
    championMostTyfcb,
    upcomingBirthdayMembers,
  };
}
