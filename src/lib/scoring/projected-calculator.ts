import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import {
  MonthlyScoreResult,
  MonthActivityData,
  RollingMetricInput,
} from "./types";
import {
  getScoringRules,
  getRolling6Months,
  storeMonthlyScore,
  storeNoDataScore,
} from "./calculator";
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
  getOptimisticMeetingCount,
} from "./meeting-days";
import { addMonths } from "@/lib/utils/period-utils";

/**
 * Calculate the projected score for a single member for the upcoming rolling period.
 *
 * Methodology ("at current pace"):
 * 1. Window: 6 months ending in projectedMonth (currentPeriodMonth + 1).
 * 2. Oldest month (currentPeriodMonth - 5) drops off.
 * 3. Future month (projectedMonth):
 *    - Meetings: calendar meeting count for the chapter's meeting day.
 *    - Attendance: 100% optimistic projection (member assumes full attendance).
 *    - TLR metrics (1-to-1s, CEUs, Referrals): Member's average monthly activity pace across
 *      their recorded history in the window is applied to the projected month.
 *    - Cumulative metrics (Visitors, TYFCB, Sponsorships): Dropped month is excluded, and the
 *      member's average monthly pace is added for the projected month.
 */
export async function calculateProjectedMemberScore(
  memberId: string,
  currentPeriodMonth: string,
  projectedMonth: string,
  chapterId: string,
): Promise<MonthlyScoreResult | null> {
  const chapter = await prisma.chapter.findUnique({
    where: { id: chapterId },
  });

  if (!chapter) {
    throw new Error(`Chapter not found: ${chapterId}`);
  }

  const membershipFee = Number(chapter.membershipFee);
  const meetingDay = chapter.meetingDay;

  const rules = await getScoringRules(chapterId);
  const months = getRolling6Months(projectedMonth);

  // Fetch all raw activity data for the member across the new 6-month window
  const rawDataList = await prisma.rawActivityData.findMany({
    where: {
      memberId,
      reportMonth: { in: months },
      reportType: "MONTHLY",
    },
  });

  // If no raw activity in the window, check if member has any data in current period
  if (rawDataList.length === 0) {
    const currentScore = await prisma.monthlyScore.findUnique({
      where: { memberId_month: { memberId, month: currentPeriodMonth } },
    });
    if (!currentScore) return null;
  }

  const meetingData = getRolling6MonthMeetingData(months, meetingDay);

  // Compute historical monthly averages from available data in the window
  const activeMonthsData = rawDataList.filter((d) => d.reportMonth !== projectedMonth);
  const activeCount = Math.max(1, activeMonthsData.length);

  const totalOneToOnes = activeMonthsData.reduce((sum, d) => sum + d.oneToOnes, 0);
  const totalCeus = activeMonthsData.reduce((sum, d) => sum + Number(d.ceus ?? 0), 0);
  const totalReferrals = activeMonthsData.reduce((sum, d) => sum + d.referralsGiven, 0);
  const totalVisitors = activeMonthsData.reduce((sum, d) => sum + d.visitorsInvited, 0);
  const totalTyfcb = activeMonthsData.reduce((sum, d) => sum + Number(d.tyfcbValue ?? 0), 0);
  const totalSponsors = activeMonthsData.reduce((sum, d) => sum + d.sponsorships, 0);

  const avgOneToOnes = activeCount > 0 ? totalOneToOnes / activeCount : 0;
  const avgCeus = activeCount > 0 ? totalCeus / activeCount : 0;
  const avgReferrals = activeCount > 0 ? totalReferrals / activeCount : 0;
  const avgVisitors = activeCount > 0 ? totalVisitors / activeCount : 0;
  const avgTyfcb = activeCount > 0 ? totalTyfcb / activeCount : 0;
  const avgSponsors = activeCount > 0 ? totalSponsors / activeCount : 0;

  const projectedMeetingsCount = getOptimisticMeetingCount(projectedMonth, meetingDay);

  // Build per-month activity data for the 6-month rolling window
  const monthlyActivityData: MonthActivityData[] = months.map((month) => {
    const rawData = rawDataList.find((d) => d.reportMonth === month);
    const meetingInfo = meetingData.perMonthData.find((m) => m.month === month);

    if (month === projectedMonth) {
      // Future projected month: optimistic 100% attendance, average pace for activities
      return {
        month,
        isCurrentMonth: true,
        attendanceCount: projectedMeetingsCount,
        totalMeetingsFromData: projectedMeetingsCount,
        meetingsHeld: projectedMeetingsCount,
        meetingsInMonth: projectedMeetingsCount,
        oneToOnes: Math.round(avgOneToOnes),
        ceus: avgCeus,
        referralsGiven: Math.round(avgReferrals),
      };
    }

    if (month === currentPeriodMonth) {
      // In-progress current month: optimistic calendar meetings
      const optimistic = meetingInfo?.optimisticMeetings ?? (rawData?.totalMeetings ?? 0);
      return {
        month,
        isCurrentMonth: true,
        attendanceCount: rawData?.attendanceCount ?? 0,
        totalMeetingsFromData: rawData?.totalMeetings ?? 0,
        meetingsHeld: meetingInfo?.meetingsHeldSoFar ?? 0,
        meetingsInMonth: optimistic,
        oneToOnes: rawData?.oneToOnes ?? 0,
        ceus: Number(rawData?.ceus ?? 0),
        referralsGiven: rawData?.referralsGiven ?? 0,
      };
    }

    // Past months in the window
    return {
      month,
      isCurrentMonth: false,
      attendanceCount: rawData?.attendanceCount ?? 0,
      totalMeetingsFromData: rawData?.totalMeetings ?? 0,
      meetingsHeld: meetingInfo?.meetingsHeldSoFar ?? 0,
      meetingsInMonth: rawData?.totalMeetings ?? 0,
      oneToOnes: rawData?.oneToOnes ?? 0,
      ceus: Number(rawData?.ceus ?? 0),
      referralsGiven: rawData?.referralsGiven ?? 0,
    };
  });

  const totalMeetingsInPeriod = monthlyActivityData.reduce(
    (sum, m) => sum + m.meetingsInMonth,
    0,
  );

  const rollingMetricInput: RollingMetricInput = {
    monthlyData: monthlyActivityData,
    totalMeetingsInPeriod: Math.max(1, totalMeetingsInPeriod),
    currentMonthMeetingsHeld: projectedMeetingsCount,
    currentMonthTotalMeetings: projectedMeetingsCount,
  };

  const attendanceResult = calculateRollingMetricScore(
    rollingMetricInput,
    "attendance",
    rules.attendance,
  );
  const oneToOneResult = calculateRollingMetricScore(
    rollingMetricInput,
    "oneToOne",
    rules.one_to_one,
  );
  const ceuResult = calculateRollingMetricScore(
    rollingMetricInput,
    "ceu",
    rules.ceu,
  );
  const referralResult = calculateRollingMetricScore(
    rollingMetricInput,
    "referral",
    rules.referral,
  );

  // Cumulative metrics: past remaining months + projected month pace
  const projectedVisitors = Math.round(totalVisitors + avgVisitors);
  const projectedTyfcb = totalTyfcb + avgTyfcb;
  const projectedSponsors = Math.round(totalSponsors + avgSponsors);

  const tyfcb = calculateTYFCBScore(
    {
      tyfcbValue: projectedTyfcb,
      membershipFee,
    },
    rules.tyfcb,
  );

  const visitor = calculateVisitorScore(
    { visitorsInvited: projectedVisitors },
    rules.visitor,
  );

  const sponsor = calculateSponsorScore(
    { sponsorships: projectedSponsors },
    rules.sponsor,
  );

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

  const totalScore =
    attendance.score +
    oneToOne.score +
    ceu.score +
    referral.score +
    tyfcb.score +
    visitor.score +
    sponsor.score;

  const colorStatus = determineColorStatus(totalScore, rules.totalScore.thresholds);
  const totalScoreColor = getTotalScoreColor(totalScore, rules.totalScore.thresholds);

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
 * Calculate and store projected scores for all active members in a chapter.
 */
export async function calculateAndStoreProjectedScores(
  chapterId: string,
  currentPeriodMonth: string,
): Promise<{ success: number; noData: number; failed: number }> {
  const projectedMonth = addMonths(currentPeriodMonth, 1);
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
      const result = await calculateProjectedMemberScore(
        member.id,
        currentPeriodMonth,
        projectedMonth,
        chapterId,
      );

      if (result) {
        // Upsert score with scoringRulesVersion = "projected"
        await prisma.monthlyScore.upsert({
          where: {
            memberId_month: { memberId: member.id, month: projectedMonth },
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
            scoringRulesVersion: "projected",
          },
          create: {
            memberId: member.id,
            chapterId,
            month: projectedMonth,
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
            scoringRulesVersion: "projected",
          },
        });
        success++;
      } else {
        await storeNoDataScore(member.id, chapterId, projectedMonth);
        noData++;
      }
    } catch (error) {
      console.error(`Error projecting score for member ${member.id}:`, error);
      failed++;
    }
  }

  return { success, noData, failed };
}

/**
 * Ensure projected scores exist and are fresh for a chapter.
 * If missing or calculated more than 30 minutes ago, recalculates them.
 */
export async function ensureProjectedScores(
  chapterId: string,
  currentPeriodMonth: string,
): Promise<void> {
  const projectedMonth = addMonths(currentPeriodMonth, 1);

  // Check existing projected scores
  const existingProjected = await prisma.monthlyScore.findFirst({
    where: {
      chapterId,
      month: projectedMonth,
      scoringRulesVersion: "projected",
    },
    orderBy: { calculatedAt: "desc" },
    select: { calculatedAt: true },
  });

  const THIRTY_MINUTES_MS = 30 * 60 * 1000;
  const isStale =
    !existingProjected ||
    Date.now() - existingProjected.calculatedAt.getTime() > THIRTY_MINUTES_MS;

  if (isStale) {
    await calculateAndStoreProjectedScores(chapterId, currentPeriodMonth);
  }
}
