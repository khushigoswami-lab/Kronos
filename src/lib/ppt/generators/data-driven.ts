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
  // total121 removed with slide_83 relocation to rules-based.ts.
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

  // NOTE: slide_58 + slide_83-86 relocated to rules-based.ts (pure SUM aggregations).
  // slide_87 stays here (future VP-input composition of active/green/sponsors).

  slides["slide_87_membership_this_week"] = {
    stats: [
      { value: String(total), label: "Active Members" },
      { value: String(greenCt), label: "Green Members" },
      { value: String(totalSp), label: "Sponsors" },
    ],
  };
}
