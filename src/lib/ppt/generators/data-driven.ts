import { prisma } from "@/lib/prisma";
import { SlideData, MemberForSlide, resolvePhotoPath, fullName, normalizeName } from "../types";
import { resolveCategorySubtitle } from "../resolve-category-subtitle";

/**
 * Build data-driven slides: welcome, weekly presentation, referrals & testimonials,
 * VP report, weekly stats.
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
  const now = new Date();
  const meetingDate = body.meetingDate ||
    `${now.getDate()} - ${now.toLocaleDateString("en-GB", { month: "long" })} - ${now.getFullYear()}`;

  // ── Welcome slide ──
  slides["slide_01_welcome"] = { date: meetingDate };

  // ── Weekly Presentation slides ──
  const seatingOrder = await loadSeatingOrder();
  let weeklyMemberNames: string[];

  if (body.weeklyMembers && body.weeklyMembers.length > 0) {
    weeklyMemberNames = body.weeklyMembers;
  } else if (seatingOrder) {
    const membersByNorm = new Map(members.map((m) => [normalizeName(fullName(m)), fullName(m)]));
    const ordered: string[] = [];
    const matched = new Set<string>();
    for (const seatName of seatingOrder) {
      const dbName = membersByNorm.get(normalizeName(seatName));
      if (dbName && !matched.has(dbName)) {
        ordered.push(dbName);
        matched.add(dbName);
      }
    }
    for (const m of members) {
      const fn = fullName(m);
      if (!matched.has(fn)) ordered.push(fn);
    }
    weeklyMemberNames = ordered;
  } else {
    weeklyMemberNames = members.map((m) => fullName(m));
  }

  if (weeklyMemberNames.length > 0) {
    // Weekly presentation cards (30s timer)
    const weeklyCards: Record<string, string>[] = [];
    for (let i = 0; i < weeklyMemberNames.length; i++) {
      const memberName = weeklyMemberNames[i];
      const member = members.find((m) => fullName(m) === memberName);
      const profile = member?.profile;
      const nextMemberName = weeklyMemberNames[i + 1] || weeklyMemberNames[0];

      weeklyCards.push({
        name: memberName,
        company: profile?.companyName || member?.company || "",
        business_type: resolveCategorySubtitle({
          presentingCategory: profile?.presentingCategory,
          bniCategory: profile?.bniCategory,
          memberCategory: member?.category,
        }),
        photo: resolvePhotoPath(profile?.memberPhotoUrl),
        company_logo: resolvePhotoPath(profile?.companyLogoUrl),
        video_path: profile?.productServiceVideo || "",
        timer: "30",
        next_presenter: nextMemberName,
      });
    }
    slides["slide_46_weekly_presentation"] = { _cards: weeklyCards };

    // ── Referrals & Testimonials (15s timer + slips data) ──
    const latestRaw = await prisma.rawActivityData.findFirst({
      where: { reportType: "MONTHLY" },
      orderBy: { reportMonth: "desc" },
      select: { reportMonth: true },
    });

    const slipsMap = new Map<string, { referralsGiven: number; oneToOnes: number; ceus: number }>();
    if (latestRaw) {
      const rows = await prisma.rawActivityData.findMany({
        where: { reportType: "MONTHLY", reportMonth: latestRaw.reportMonth },
        select: {
          rawRowData: true,
          member: { select: { firstName: true, lastName: true } },
        },
      });
      for (const row of rows) {
        const rawData = row.rawRowData as Record<string, unknown> | null;
        const slipsDraft = rawData?.slipsDraft as Record<string, number> | undefined;
        if (slipsDraft) {
          const name = `${row.member.firstName} ${row.member.lastName}`;
          slipsMap.set(normalizeName(name), {
            referralsGiven: slipsDraft.referralsGiven ?? 0,
            oneToOnes: slipsDraft.oneToOnes ?? 0,
            ceus: slipsDraft.ceus ?? 0,
          });
        }
      }
    }

    const rtCards: Record<string, string>[] = [];
    for (let i = 0; i < weeklyMemberNames.length; i++) {
      const memberName = weeklyMemberNames[i];
      const member = members.find((m) => fullName(m) === memberName);
      const profile = member?.profile;
      const slips = slipsMap.get(normalizeName(memberName));
      const nextMemberName = weeklyMemberNames[i + 1] || weeklyMemberNames[0];

      rtCards.push({
        name: memberName,
        company: profile?.companyName || member?.company || "",
        business_type: resolveCategorySubtitle({
          presentingCategory: profile?.presentingCategory,
          bniCategory: profile?.bniCategory,
          memberCategory: member?.category,
        }),
        photo: resolvePhotoPath(profile?.memberPhotoUrl),
        company_logo: resolvePhotoPath(profile?.companyLogoUrl),
        video_path: profile?.productServiceVideo || "",
        timer: "15",
        next_presenter: nextMemberName,
        referrals: slips ? String(slips.referralsGiven) : "\u2014",
        one_to_ones: slips ? String(slips.oneToOnes) : "\u2014",
        ceus: slips ? String(slips.ceus) : "\u2014",
      });
    }
    slides["slide_66_referrals_testimonials"] = { _cards: rtCards };
  }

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

/** Load seating order from DB if available */
async function loadSeatingOrder(): Promise<string[] | null> {
  try {
    const rows = await prisma.seatingArrangement.findMany({
      orderBy: { seat: "asc" },
      select: { memberName: true },
    });
    if (rows.length > 0) {
      return rows.map((r) => r.memberName);
    }
  } catch {
    // No seating data — fall back to alphabetical
  }
  return null;
}
