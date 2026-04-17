import { prisma } from "@/lib/prisma";
import { SlideData, MemberForSlide } from "../types";

/**
 * Build data-driven slides: welcome, VP report, weekly stats.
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

  const now = new Date();
  const meetingDate = body.meetingDate ||
    `${now.getDate()} - ${now.toLocaleDateString("en-GB", { month: "long" })} - ${now.getFullYear()}`;

  // ── Welcome slide ──
  slides["slide_01_welcome"] = { date: meetingDate };

  // ── VP Report and Weekly Stats ──
  await buildStatsSlides(slides, chapterId);
}

async function buildStatsSlides(
  slides: Record<string, SlideData>,
  chapterId: string
): Promise<void> {
  const latestMonth = await prisma.monthlyScore.findFirst({
    orderBy: { month: "desc" },
    select: { month: true },
  });

  if (!latestMonth) return;

  const allScores = await prisma.monthlyScore.findMany({
    where: { month: latestMonth.month },
    include: { member: { select: { firstName: true, lastName: true, status: true } } },
  });
  const activeScores = allScores.filter((s) => s.member.status === "ACTIVE");
  const total = activeScores.length;

  if (total === 0) return;

  const totalRef = activeScores.reduce((sum, s) => sum + Number(s.referralsPerWeek || 0), 0);
  const totalTyfcb = activeScores.reduce((sum, s) => sum + Number(s.tyfcbRatio || 0), 0);
  const totalVis = activeScores.reduce((sum, s) => sum + (s.visitorCount || 0), 0);
  const total121 = activeScores.reduce((sum, s) => sum + Number(s.oneToOnePerWeek || 0), 0);
  const greenCt = activeScores.filter((s) => s.colorStatus === "GREEN").length;
  const totalSp = activeScores.reduce((sum, s) => sum + (s.sponsorCount || 0), 0);

  // VP Report slides
  slides["slide_53_referral_stats"] = {
    stats: [
      { value: totalRef.toFixed(1), label: "Total Referrals/Week" },
      { value: (totalRef / total).toFixed(2), label: "Avg Referrals/Member" },
      { value: String(total), label: "Active Members" },
    ],
  };
  slides["slide_54_tyfcb_stats"] = {
    stats: [
      { value: totalTyfcb.toFixed(1), label: "Total TYFCB Ratio" },
      { value: (totalTyfcb / total).toFixed(2), label: "Avg TYFCB/Member" },
    ],
  };
  slides["slide_57_total_visitors"] = {
    stats: [
      { value: String(totalVis), label: "Total Visitors" },
      { value: (totalVis / total).toFixed(1), label: "Avg Visitors/Member" },
    ],
  };
  slides["slide_58_referral_last_month"] = {
    stats: [
      { value: totalRef.toFixed(0), label: "Referrals Passed" },
      { value: String(total), label: "Active Members" },
    ],
  };

  // Weekly Stats slides
  slides["slide_83_121_this_week"] = {
    stats: [
      { value: total121.toFixed(0), label: "Total 1-2-1s" },
      { value: (total121 / total).toFixed(1), label: "Per Member" },
    ],
  };
  slides["slide_84_referrals_this_week"] = {
    stats: [
      { value: totalRef.toFixed(0), label: "Total Referrals" },
      { value: (totalRef / total).toFixed(1), label: "Per Member" },
    ],
  };
  slides["slide_85_tyfcb_this_week"] = {
    stats: [{ value: totalTyfcb.toFixed(0), label: "Total TYFCB" }],
  };
  slides["slide_86_visitors_this_week"] = {
    stats: [{ value: String(totalVis), label: "Total Visitors" }],
  };
  slides["slide_87_membership_this_week"] = {
    stats: [
      { value: String(total), label: "Active Members" },
      { value: String(greenCt), label: "Green Members" },
      { value: String(totalSp), label: "Sponsors" },
    ],
  };
}
