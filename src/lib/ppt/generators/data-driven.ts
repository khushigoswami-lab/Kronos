import { prisma } from "@/lib/prisma";
import { SlideData, MemberForSlide } from "../types";
import { nextMeetingNumber } from "../next-meeting-number";
import { TRAFFIC_LIGHT_SLIDE_KEY } from "@/lib/ppt-slides";
import { getCurrentPeriodMonth } from "@/lib/utils/current-period";
import {
  formatWelcomeSlideDate,
  formatWelcomeSlideDateFromDate,
} from "../welcome-date";

/**
 * Build data-driven slides: welcome, VP report, weekly stats, traffic lights.
 */
export async function buildDataDrivenSlides(
  slides: Record<string, SlideData>,
  members: MemberForSlide[],
  body: {
    meetingDate?: string;
    weeklyMembers?: string[];
  },
  chapterId: string
): Promise<void> {
  // members & body.weeklyMembers are accepted for signature stability with the
  // route.ts call site; weekly-presentation ordering now lives in rules-based.ts.
  void members;
  void body.weeklyMembers;

  const meetingDate = body.meetingDate?.trim()
    ? formatWelcomeSlideDate(body.meetingDate)
    : formatWelcomeSlideDateFromDate(new Date());

  const chapter = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: {
      name: true,
      tagline: true,
      meetingDay: true,
      timezone: true,
      slipCutoffTimeOfDay: true,
    },
  });
  const meetingNumber = await nextMeetingNumber(prisma, chapterId);

  slides["slide_01_welcome"] = {
    date: meetingDate,
    chapter_name: chapter?.name ?? "",
    tagline: chapter?.tagline ?? "",
    meeting_number: meetingNumber,
  };

  if (chapter) {
    await buildStatsSlides(
      slides,
      chapterId,
      getCurrentPeriodMonth(
        new Date(),
        chapter.meetingDay,
        chapter.timezone,
        chapter.slipCutoffTimeOfDay,
      ),
    );
  }
}

async function buildStatsSlides(
  slides: Record<string, SlideData>,
  chapterId: string,
  currentTrafficMonth: string,
): Promise<void> {
  const allScores = await prisma.monthlyScore.findMany({
    where: { chapterId, month: currentTrafficMonth },
    include: { member: { select: { firstName: true, lastName: true, status: true } } },
  });
  const activeScores = allScores.filter((s) => s.member.status === "ACTIVE");
  const total = activeScores.length;

  if (total === 0) return;

  const totalRef = activeScores.reduce((sum, s) => sum + Number(s.referralsPerWeek || 0), 0);
  const totalTyfcb = activeScores.reduce((sum, s) => sum + Number(s.tyfcbRatio || 0), 0);
  const totalVis = activeScores.reduce((sum, s) => sum + (s.visitorCount || 0), 0);
  const greenCt = activeScores.filter((s) => s.colorStatus === "GREEN").length;
  const yellowCt = activeScores.filter((s) => s.colorStatus === "AMBER").length;
  const redCt = activeScores.filter((s) => s.colorStatus === "RED").length;
  const totalSp = activeScores.reduce((sum, s) => sum + (s.sponsorCount || 0), 0);

  slides["slide_53_referral_stats"] = {
    title: "Total Referral Passed Till Date",
    value: totalRef.toFixed(0),
    label: "Referrals/Week",
  };
  slides["slide_54_tyfcb_stats"] = {
    title: "Total Business Done",
    value: totalTyfcb.toFixed(1),
    label: "TYFCB Ratio",
  };
  slides["slide_57_total_visitors"] = {
    title: "Total Visitors Till Date",
    value: String(totalVis),
    label: "Visitors",
  };

  slides["slide_87_membership_this_week"] = {
    title: "Membership Added This Week",
    value: String(total),
    label: `${greenCt} Green • ${totalSp} Sponsors`,
  };

  slides[TRAFFIC_LIGHT_SLIDE_KEY] = {
    title: "Traffic Lights",
    green: greenCt,
    yellow: yellowCt,
    red: redCt,
    members: activeScores.map((s) => ({
      name: `${s.member.firstName} ${s.member.lastName}`,
      color: s.colorStatus,
      score: s.totalScore,
    })),
  };
}
