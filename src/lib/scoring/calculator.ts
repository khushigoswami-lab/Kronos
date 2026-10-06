import { prisma } from "@/lib/prisma";
import { ColorStatus, Prisma } from "@prisma/client";
import {
  ScoringRule,
  ScoringRulesConfig,
  MonthlyScoreResult,
  RawActivityInput,
  RollingData,
  RollingMetricInput,
  MonthActivityData,
  Threshold,
  TotalScoreThreshold,
} from "./types";
import {
  DEFAULT_SCORING_RULES,
  DEFAULT_TOTAL_SCORE_THRESHOLDS,
} from "@/lib/validations/scoring-rules";
import { determineColorStatus, getTotalScoreColor } from "./thresholds";
import {
  calculateTYFCBScore,
  calculateVisitorScore,
  calculateSponsorScore,
  calculateRollingMetricScore,
} from "./metrics";
import {
  MeetingDay,
  getRolling6MonthMeetingData,
} from "./meeting-days";

/**
 * Get the applicable scoring rules for a chapter.
 * Falls back to global rules, then to defaults.
 */
export async function getScoringRules(
  chapterId: string
): Promise<ScoringRulesConfig> {
  // Try chapter-specific rules first
  let rules = await prisma.scoringRule.findMany({
    where: { chapterId },
  });

  // If no chapter-specific rules, try global
  if (rules.length === 0) {
    rules = await prisma.scoringRule.findMany({
      where: { chapterId: null },
    });
  }

  // Convert to config format
  const config: Partial<ScoringRulesConfig> = {};

  for (const rule of rules) {
    const key = rule.metricName as keyof Omit<ScoringRulesConfig, "totalScore">;
    config[key] = {
      metricName: rule.metricName,
      thresholds: rule.thresholds as unknown as Threshold[],
      maxScore: rule.maxScore,
      measurementPeriod: rule.measurementPeriod as "weekly" | "rolling_6_months",
      isActive: rule.isActive,
    };
  }

  // Fill in any missing metrics with defaults
  const metricNames = [
    "attendance",
    "one_to_one",
    "ceu",
    "referral",
    "tyfcb",
    "visitor",
    "sponsor",
  ] as const;

  for (const metricName of metricNames) {
    if (!config[metricName]) {
      const defaultRule = DEFAULT_SCORING_RULES[metricName];
      config[metricName] = {
        metricName,
        thresholds: defaultRule.thresholds,
        maxScore: defaultRule.maxScore,
        measurementPeriod: defaultRule.measurementPeriod,
        isActive: defaultRule.isActive,
      };
    }
  }

  // Add total score thresholds
  config.totalScore = {
    thresholds: DEFAULT_TOTAL_SCORE_THRESHOLDS,
  };

  return config as ScoringRulesConfig;
}

/**
 * Get the months for a 6-month rolling period ending at targetMonth.
 */
export function getRolling6Months(targetMonth: string): string[] {
  const [year, month] = targetMonth.split("-").map(Number);
  const months: string[] = [];

  for (let i = 0; i < 6; i++) {
    let m = month - i;
    let y = year;

    while (m <= 0) {
      m += 12;
      y -= 1;
    }

    months.push(`${y}-${m.toString().padStart(2, "0")}`);
  }

  return months;
}

/**
 * Get raw activity data for a member in a specific month.
 */
export async function getRawActivityData(
  memberId: string,
  reportMonth: string
): Promise<RawActivityInput | null> {
  const data = await prisma.rawActivityData.findFirst({
    where: {
      memberId,
      reportMonth,
      reportType: "MONTHLY",
    },
  });

  if (!data) {
    return null;
  }

  return {
    attendanceRate: Number(data.attendanceRate),
    attendanceCount: data.attendanceCount,
    totalMeetings: data.totalMeetings,
    referralsGiven: data.referralsGiven,
    oneToOnes: data.oneToOnes,
    weeksInPeriod: data.weeksInPeriod,
    ceus: Number(data.ceus),
    visitorsInvited: data.visitorsInvited,
    tyfcbValue: Number(data.tyfcbValue),
    sponsorships: data.sponsorships,
  };
}

/**
 * Get rolling 6-month aggregated data for cumulative metrics.
 */
export async function getRolling6MonthData(
  memberId: string,
  targetMonth: string
): Promise<RollingData> {
  const months = getRolling6Months(targetMonth);

  const data = await prisma.rawActivityData.findMany({
    where: {
      memberId,
      reportMonth: { in: months },
      reportType: "MONTHLY",
    },
  });

  return {
    visitorsInvited: data.reduce((sum, d) => sum + d.visitorsInvited, 0),
    tyfcbValue: data.reduce((sum, d) => sum + Number(d.tyfcbValue), 0),
    sponsorships: data.reduce((sum, d) => sum + d.sponsorships, 0),
    monthsWithData: data.length,
  };
}

/**
 * Enhanced rolling data that includes TLR metrics for 6-month calculation.
 */
export interface EnhancedRollingData extends RollingData {
  monthlyActivityData: MonthActivityData[];
}

/**
 * Get rolling 6-month activity data for all metrics.
 * Used for the unified rolling metric calculator.
 */
export async function getRolling6MonthActivityData(
  memberId: string,
  targetMonth: string,
  meetingDay: MeetingDay
): Promise<EnhancedRollingData> {
  const months = getRolling6Months(targetMonth);

  // Fetch all raw data for the 6-month period
  const data = await prisma.rawActivityData.findMany({
    where: {
      memberId,
      reportMonth: { in: months },
      reportType: "MONTHLY",
    },
  });

  // Get meeting data for each month
  const meetingData = getRolling6MonthMeetingData(months, meetingDay);

  // Build per-month activity data
  // Past months: use totalMeetings from PALMS data (actual meetings held)
  // Current month: use calendar Wednesdays (optimistic projection)
  // Months with no data: totalMeetings = 0, naturally skipped in denominator
  const monthlyActivityData: MonthActivityData[] = months.map((month) => {
    const rawData = data.find((d) => d.reportMonth === month);
    const meetingInfo = meetingData.perMonthData.find((m) => m.month === month);
    const isCurrentMonth = meetingInfo?.isCurrentMonth ?? false;

    return {
      month,
      isCurrentMonth,
      attendanceCount: rawData?.attendanceCount ?? 0,
      totalMeetingsFromData: rawData?.totalMeetings ?? 0,
      meetingsHeld: meetingInfo?.meetingsHeldSoFar ?? 0,
      // Past months: PALMS totalMeetings is the source of truth (handles holidays, late joiners)
      // Current month: calendar Wednesdays for optimistic projection
      meetingsInMonth: isCurrentMonth
        ? (meetingInfo?.optimisticMeetings ?? 0)
        : (rawData?.totalMeetings ?? 0),
      oneToOnes: rawData?.oneToOnes ?? 0,
      ceus: Number(rawData?.ceus ?? 0),
      referralsGiven: rawData?.referralsGiven ?? 0,
    };
  });

  return {
    // Existing rolling data fields
    visitorsInvited: data.reduce((sum, d) => sum + d.visitorsInvited, 0),
    tyfcbValue: data.reduce((sum, d) => sum + Number(d.tyfcbValue), 0),
    sponsorships: data.reduce((sum, d) => sum + d.sponsorships, 0),
    monthsWithData: data.length,
    // New TLR rolling data
    monthlyActivityData,
  };
}

/**
 * Calculate scores for a single member for a specific month.
 *
 * All 4 TLR metrics (Attendance, OneToOne, CEU, Referrals) now use:
 * - Same denominator: Total meetings in 6-month rolling period (optimistic)
 * - Different numerator logic:
 *   - Attendance: Optimistic (past 5 months actual + current month with remaining assumed)
 *   - Others: Pessimistic (sum of actual activities across all 6 months)
 */
export async function calculateMemberScore(
  memberId: string,
  targetMonth: string,
  chapterId: string
): Promise<MonthlyScoreResult | null> {
  // Get chapter for membership fee and meeting day
  const chapter = await prisma.chapter.findUnique({
    where: { id: chapterId },
  });

  if (!chapter) {
    throw new Error(`Chapter not found: ${chapterId}`);
  }

  const membershipFee = Number(chapter.membershipFee);
  const meetingDay = chapter.meetingDay;

  // Get scoring rules
  const rules = await getScoringRules(chapterId);

  // Get rolling 6-month activity data for all metrics
  const months = getRolling6Months(targetMonth);
  const rollingActivityData = await getRolling6MonthActivityData(
    memberId,
    targetMonth,
    meetingDay
  );

  // If no data for any month, return null (will result in GREY status)
  if (rollingActivityData.monthsWithData === 0) {
    return null;
  }

  // Derive meeting totals from the (joinDate-adjusted) monthly activity data
  const activityData = rollingActivityData.monthlyActivityData;
  const totalMeetingsInPeriod = activityData.reduce(
    (sum, m) => sum + m.meetingsInMonth,
    0
  );
  const currentMonthActivity = activityData.find((m) => m.isCurrentMonth);

  // Build unified input for all 4 TLR metrics
  const rollingMetricInput: RollingMetricInput = {
    monthlyData: activityData,
    totalMeetingsInPeriod,
    currentMonthMeetingsHeld: currentMonthActivity?.meetingsHeld ?? 0,
    currentMonthTotalMeetings: currentMonthActivity?.meetingsInMonth ?? 0,
  };

  // Calculate TLR metrics using unified function
  const attendanceResult = calculateRollingMetricScore(
    rollingMetricInput,
    "attendance",
    rules.attendance
  );
  const oneToOneResult = calculateRollingMetricScore(
    rollingMetricInput,
    "oneToOne",
    rules.one_to_one
  );
  const ceuResult = calculateRollingMetricScore(
    rollingMetricInput,
    "ceu",
    rules.ceu
  );
  const referralResult = calculateRollingMetricScore(
    rollingMetricInput,
    "referral",
    rules.referral
  );

  // Other metrics remain unchanged (use rolling data)
  const tyfcb = calculateTYFCBScore(
    {
      tyfcbValue: rollingActivityData.tyfcbValue,
      membershipFee,
    },
    rules.tyfcb
  );

  const visitor = calculateVisitorScore(
    { visitorsInvited: rollingActivityData.visitorsInvited },
    rules.visitor
  );

  const sponsor = calculateSponsorScore(
    { sponsorships: rollingActivityData.sponsorships },
    rules.sponsor
  );

  // Map rolling metric results to the expected output format
  const attendance = {
    ...attendanceResult,
    rate: attendanceResult.rate,
  };

  const oneToOne = {
    ...oneToOneResult,
    perWeek: oneToOneResult.rate,
  };

  const ceu = {
    ...ceuResult,
    perWeek: ceuResult.rate,
  };

  const referral = {
    ...referralResult,
    perWeek: referralResult.rate,
  };

  // Calculate total score
  const totalScore =
    attendance.score +
    oneToOne.score +
    ceu.score +
    referral.score +
    tyfcb.score +
    visitor.score +
    sponsor.score;

  // Determine color status
  const colorStatus = determineColorStatus(
    totalScore,
    rules.totalScore.thresholds
  );
  const totalScoreColor = getTotalScoreColor(
    totalScore,
    rules.totalScore.thresholds
  );

  return {
    attendance,
    oneToOne,
    ceu,
    referral,
    tyfcb,
    visitor,
    sponsor,
    totalScore,
    meetingsInPeriod: totalMeetingsInPeriod,
    colorStatus,
    totalScoreColor,
  };
}

/**
 * Store calculated scores in the database.
 *
 * Skips writes when the existing row has scoringRulesVersion='csv-import' —
 * those rows are admin-managed manual data (see scripts/import-evolution-csv.ts)
 * and should not be clobbered by the auto-calculator running off PALMS data.
 */
export async function storeMonthlyScore(
  memberId: string,
  chapterId: string,
  month: string,
  result: MonthlyScoreResult
): Promise<void> {
  const existing = await prisma.monthlyScore.findUnique({
    where: { memberId_month: { memberId, month } },
    select: { scoringRulesVersion: true },
  });
  if (existing?.scoringRulesVersion === "csv-import") {
    // Manual override exists; preserve it.
    return;
  }
  await prisma.monthlyScore.upsert({
    where: {
      memberId_month: { memberId, month },
    },
    update: {
      attendanceScore: result.attendance.score,
      attendanceRate: new Prisma.Decimal(result.attendance.rate),
      oneToOneScore: result.oneToOne.score,
      oneToOnePerWeek: new Prisma.Decimal(result.oneToOne.perWeek),
      ceuScore: result.ceu.score,
      ceuPerWeek: new Prisma.Decimal(result.ceu.perWeek),
      referralScore: result.referral.score,
      referralsPerWeek: new Prisma.Decimal(result.referral.perWeek),
      tyfcbScore: result.tyfcb.score,
      tyfcbRatio: new Prisma.Decimal(result.tyfcb.ratio),
      visitorScore: result.visitor.score,
      visitorCount: result.visitor.count,
      sponsorScore: result.sponsor.score,
      sponsorCount: result.sponsor.count,
      totalScore: result.totalScore,
      meetingsInPeriod: result.meetingsInPeriod,
      colorStatus: result.colorStatus,
      calculatedAt: new Date(),
      scoringRulesVersion: "1.0",
    },
    create: {
      memberId,
      chapterId,
      month,
      attendanceScore: result.attendance.score,
      attendanceRate: new Prisma.Decimal(result.attendance.rate),
      oneToOneScore: result.oneToOne.score,
      oneToOnePerWeek: new Prisma.Decimal(result.oneToOne.perWeek),
      ceuScore: result.ceu.score,
      ceuPerWeek: new Prisma.Decimal(result.ceu.perWeek),
      referralScore: result.referral.score,
      referralsPerWeek: new Prisma.Decimal(result.referral.perWeek),
      tyfcbScore: result.tyfcb.score,
      tyfcbRatio: new Prisma.Decimal(result.tyfcb.ratio),
      visitorScore: result.visitor.score,
      visitorCount: result.visitor.count,
      sponsorScore: result.sponsor.score,
      sponsorCount: result.sponsor.count,
      totalScore: result.totalScore,
      meetingsInPeriod: result.meetingsInPeriod,
      colorStatus: result.colorStatus,
      scoringRulesVersion: "1.0",
    },
  });
}

/**
 * Store a grey/no-data score for a member.
 *
 * Skips writes when the existing row has scoringRulesVersion='csv-import' —
 * those rows are admin-managed manual data and must not be clobbered by the
 * auto-calculator.
 */
export async function storeNoDataScore(
  memberId: string,
  chapterId: string,
  month: string
): Promise<void> {
  const existing = await prisma.monthlyScore.findUnique({
    where: { memberId_month: { memberId, month } },
    select: { scoringRulesVersion: true },
  });
  if (existing?.scoringRulesVersion === "csv-import") {
    return;
  }
  await prisma.monthlyScore.upsert({
    where: {
      memberId_month: { memberId, month },
    },
    update: {
      attendanceScore: 0,
      attendanceRate: new Prisma.Decimal(0),
      oneToOneScore: 0,
      oneToOnePerWeek: new Prisma.Decimal(0),
      ceuScore: 0,
      ceuPerWeek: new Prisma.Decimal(0),
      referralScore: 0,
      referralsPerWeek: new Prisma.Decimal(0),
      tyfcbScore: 0,
      tyfcbRatio: new Prisma.Decimal(0),
      visitorScore: 0,
      visitorCount: 0,
      sponsorScore: 0,
      sponsorCount: 0,
      totalScore: 0,
      colorStatus: "GREY",
      calculatedAt: new Date(),
      scoringRulesVersion: "1.0",
    },
    create: {
      memberId,
      chapterId,
      month,
      attendanceScore: 0,
      attendanceRate: new Prisma.Decimal(0),
      oneToOneScore: 0,
      oneToOnePerWeek: new Prisma.Decimal(0),
      ceuScore: 0,
      ceuPerWeek: new Prisma.Decimal(0),
      referralScore: 0,
      referralsPerWeek: new Prisma.Decimal(0),
      tyfcbScore: 0,
      tyfcbRatio: new Prisma.Decimal(0),
      visitorScore: 0,
      visitorCount: 0,
      sponsorScore: 0,
      sponsorCount: 0,
      totalScore: 0,
      colorStatus: "GREY",
      scoringRulesVersion: "1.0",
    },
  });
}

/**
 * Calculate and store scores for all members in a chapter for a specific month.
 */
export async function calculateChapterScores(
  chapterId: string,
  targetMonth: string
): Promise<{ success: number; noData: number; failed: number }> {
  // Get all active members in the chapter
  const members = await prisma.member.findMany({
    where: {
      chapterId,
      status: "ACTIVE",
    },
  });

  let success = 0;
  let noData = 0;
  let failed = 0;

  for (const member of members) {
    try {
      const result = await calculateMemberScore(
        member.id,
        targetMonth,
        chapterId
      );

      if (result) {
        await storeMonthlyScore(member.id, chapterId, targetMonth, result);
        success++;
      } else {
        await storeNoDataScore(member.id, chapterId, targetMonth);
        noData++;
      }
    } catch (error) {
      console.error(`Error calculating score for member ${member.id}:`, error);
      failed++;
    }
  }

  return { success, noData, failed };
}

/**
 * Recalculate exactly the supplied persisted months.  Unlike the historical
 * all-month helper below, this never updates projected scores.
 */
export async function calculateScoresForMonths(
  chapterId: string,
  months: readonly string[],
): Promise<{ monthsProcessed: number; membersProcessed: number }> {
  let membersProcessed = 0;
  for (const month of months) {
    const result = await calculateChapterScores(chapterId, month);
    membersProcessed += result.success + result.noData;
  }
  return { monthsProcessed: months.length, membersProcessed };
}

/**
 * Recalculate scores for all months that have activity data.
 */
export async function recalculateAllScores(
  chapterId: string
): Promise<{ monthsProcessed: number; membersProcessed: number }> {
  // Get all unique months with activity data for this chapter
  const activityMonths = await prisma.rawActivityData.findMany({
    where: { chapterId, reportType: "MONTHLY" },
    select: { reportMonth: true },
    distinct: ["reportMonth"],
    orderBy: { reportMonth: "desc" },
  });

  const months = activityMonths.map((a) => a.reportMonth);
  const bounded = await calculateScoresForMonths(chapterId, months);

  // Update projected scores for the upcoming period if chapter exists
  if (months.length > 0) {
    try {
      const chapter = await prisma.chapter.findUnique({
        where: { id: chapterId },
        select: { meetingDay: true, timezone: true, slipCutoffTimeOfDay: true },
      });
      if (chapter) {
        const { getCurrentPeriodMonth } = await import("@/lib/utils/current-period");
        const { calculateAndStoreProjectedScores } = await import("./projected-calculator");
        const currentPeriodMonth = getCurrentPeriodMonth(
          new Date(),
          chapter.meetingDay,
          chapter.timezone,
          chapter.slipCutoffTimeOfDay,
        );
        await calculateAndStoreProjectedScores(chapterId, currentPeriodMonth);
      }
    } catch (err) {
      console.warn("Failed to update projected scores during recalculation:", err);
    }
  }

  return {
    monthsProcessed: months.length,
    membersProcessed: bounded.membersProcessed,
  };
}
