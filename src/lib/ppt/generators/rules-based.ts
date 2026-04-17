import { prisma } from "@/lib/prisma";
import { SlideData, MemberForSlide, resolvePhotoPath, fullName, normalizeName } from "../types";
import { resolveCategorySubtitle } from "../resolve-category-subtitle";
import { filterConsecutiveGreenMembers } from "../rules/consecutive-green-members";
import { previousCalendarMonth } from "../rules/previous-calendar-month";

// Subtitle for rules-based slides (no role assignment). Shows "{company} - {category}"
// with graceful fallback to Member fields when MemberProfile is blank.
// NOTE: score/count display is intentionally NOT included here — that's a
// pending product decision (see memory/project_rules_based_slide_subtitle.md).
function companySubtitle(member: {
  company: string;
  category: string;
  profile: { companyName?: string | null; presentingCategory?: string | null; bniCategory?: string | null } | null;
}): string {
  const company = member.profile?.companyName || member.company || "";
  const category = resolveCategorySubtitle({
    presentingCategory: member.profile?.presentingCategory,
    bniCategory: member.profile?.bniCategory,
    memberCategory: member.category,
  });
  return [company, category].filter(Boolean).join(" - ");
}

/**
 * Club tier thresholds — members fall into their HIGHEST qualifying tier only.
 * Ordered from highest to lowest so we can break on first match.
 * All tiers are auto-generated under "slide_18_club_recognition" —
 * one slide per populated tier, empty tiers are skipped.
 */
const CLUB_TIERS = [
  { min: 24, label: "4 Diamonds Club" },
  { min: 18, label: "3 Diamonds Club" },
  { min: 12, label: "Double Diamond Club" },
  { min: 8, label: "Vilfredo Club" },
  { min: 6, label: "Gold Club" },
  { min: 4, label: "Silver Club" },
] as const;

/**
 * Build rules-based slides: weekly presentation, champions, green smiley, club tiers.
 */
export async function buildRulesBasedSlides(
  slides: Record<string, SlideData>,
  chapterId: string,
  members: MemberForSlide[],
  body: { meetingDate?: string; weeklyMembers?: string[] }
): Promise<void> {
  // ── Weekly Presentation slides ──
  const seatingOrder = await loadSeatingOrder();
  const weeklyMemberNames = resolveWeeklyMemberOrder(members, body, seatingOrder ?? undefined);

  if (weeklyMemberNames.length > 0) {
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

  // ── slide_58: previous-calendar-month PALMS referralsGiven sum (ACTIVE members) ──
  const prevMonth = previousCalendarMonth();

  const palmsRows = await prisma.rawActivityData.findMany({
    where: {
      chapterId,
      reportType: "MONTHLY",
      reportMonth: prevMonth,
      member: { status: "ACTIVE" },
    },
    select: { referralsGiven: true },
  });

  if (palmsRows.length > 0) {
    const totalReferrals = palmsRows.reduce((sum, r) => sum + r.referralsGiven, 0);
    slides["slide_58_referral_last_month"] = {
      stats: [
        { value: String(totalReferrals), label: "Referrals Passed" },
        { value: String(palmsRows.length), label: "Active Members" },
      ],
    };
  }

  // ── Weekly stat sums (slides 83-86) — pure SUM aggregations from MonthlyScore ──
  const totals = await loadWeeklyTotals();
  if (totals) {
    const { total, totalRef, totalTyfcb, totalVis, total121 } = totals;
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
  }

  const latestMonth = await prisma.monthlyScore.findFirst({
    orderBy: { month: "desc" },
    select: { month: true },
  });

  if (!latestMonth) return;

  // TODO: When we extract card-building logic, reuse loadRulesBasedCounts from
  // ../rules-based-counts to guarantee health diagnostic matches generator output.

  // ── Champions of the Month ──
  const scores = await prisma.monthlyScore.findMany({
    where: { month: latestMonth.month },
    include: {
      member: {
        select: {
          firstName: true, lastName: true, company: true, category: true,
          profile: { select: { memberPhotoUrl: true, companyName: true, presentingCategory: true, bniCategory: true, displayFirstName: true, displayLastName: true } },
        },
      },
    },
    orderBy: { totalScore: "desc" },
  });

  if (scores.length > 0) {
    const championCards: Record<string, string>[] = [];

    const top = scores[0];
    championCards.push({
      name: `${top.member.firstName} ${top.member.lastName}`,
      achievement: "Highest Score",
      value: `${top.totalScore} pts`,
      photo: resolvePhotoPath(top.member.profile?.memberPhotoUrl),
      company: companySubtitle(top.member),
    });

    const topRef = [...scores].sort((a, b) => Number(b.referralsPerWeek) - Number(a.referralsPerWeek))[0];
    if (topRef && Number(topRef.referralsPerWeek) > 0) {
      championCards.push({
        name: `${topRef.member.firstName} ${topRef.member.lastName}`,
        achievement: "Most Referrals",
        value: `${Number(topRef.referralsPerWeek).toFixed(1)}/week`,
        photo: resolvePhotoPath(topRef.member.profile?.memberPhotoUrl),
        company: companySubtitle(topRef.member),
      });
    }

    if (championCards.length > 0) {
      slides["slide_37_champions"] = { _cards: championCards };
    }
  }

  // ── Green Smiley Members — GREEN in 3 consecutive months EXCLUDING current month ──
  await buildConsecutiveGreenSlide(slides, chapterId, latestMonth.month, {
    slideKey: "slide_21_green_smiley",
    requiredMonths: 3,
  });

  // ── 5 Consecutive Green Months — same rule, threshold=5 ──
  await buildConsecutiveGreenSlide(slides, chapterId, latestMonth.month, {
    slideKey: "slide_21b_5_consecutive_months",
    requiredMonths: 5,
  });

  // ── Club Tiers (Silver/Gold/Vilfredo/Diamond) from lifetime sponsor data ──
  // Read lifetimeSponsorships from rawRowData of the latest RawActivityData per member
  const latestRawData = await prisma.rawActivityData.findMany({
    where: { chapterId, reportMonth: latestMonth.month, reportType: "MONTHLY" },
    select: {
      memberId: true,
      rawRowData: true,
      member: {
        select: {
          firstName: true, lastName: true, company: true, category: true,
          profile: { select: { memberPhotoUrl: true, companyName: true, presentingCategory: true, bniCategory: true, displayFirstName: true, displayLastName: true } },
        },
      },
    },
  });

  type ClubMember = { memberId: string; name: string; subtitle: string; count: number; photo: string };

  // Build lifetime count per member
  const memberLifetimeCounts: ClubMember[] = [];

  for (const row of latestRawData) {
    const rawData = row.rawRowData as Record<string, unknown> | null;
    const lifetime = (rawData?.lifetimeSponsorships as number) || 0;
    if (lifetime >= 4) { // Minimum for any tier
      memberLifetimeCounts.push({
        memberId: row.memberId,
        name: `${row.member.firstName} ${row.member.lastName}`,
        subtitle: companySubtitle(row.member),
        count: lifetime,
        photo: resolvePhotoPath(row.member.profile?.memberPhotoUrl),
      });
    }
  }

  // Assign each member to their HIGHEST tier only
  const tierMembers = new Map<string, ClubMember[]>();

  for (const member of memberLifetimeCounts) {
    for (const tier of CLUB_TIERS) {
      if (member.count >= tier.min) {
        if (!tierMembers.has(tier.label)) {
          tierMembers.set(tier.label, []);
        }
        tierMembers.get(tier.label)!.push(member);
        break; // Highest tier only
      }
    }
  }

  // Generate one card per populated tier under the single club recognition slide
  // Empty tiers are skipped — only tiers with qualifying members get a slide
  const clubCards: Record<string, unknown>[] = [];

  for (const tier of CLUB_TIERS) {
    const tierMembersList = tierMembers.get(tier.label);
    if (tierMembersList && tierMembersList.length > 0) {
      clubCards.push({
        title: tier.label,
        people: tierMembersList
          .sort((a, b) => b.count - a.count)
          .map((m) => ({
            name: m.name,
            role: m.subtitle,
            photo: m.photo,
          })),
      });
    }
  }

  if (clubCards.length > 0) {
    slides["slide_18_club_recognition"] = { _cards: clubCards };
  }
}

async function buildConsecutiveGreenSlide(
  slides: Record<string, SlideData>,
  chapterId: string,
  currentMonth: string,
  opts: { slideKey: string; requiredMonths: number }
): Promise<void> {
  const previousMonths = await prisma.monthlyScore.findMany({
    where: { chapterId, month: { lt: currentMonth } },
    select: { month: true },
    distinct: ["month"],
    orderBy: { month: "desc" },
    take: opts.requiredMonths,
  });
  if (previousMonths.length !== opts.requiredMonths) return;

  const monthList = previousMonths.map((m) => m.month);
  const greenRows = await prisma.monthlyScore.findMany({
    where: { chapterId, month: { in: monthList }, colorStatus: "GREEN" },
    select: {
      memberId: true,
      totalScore: true,
      member: {
        select: {
          firstName: true, lastName: true, company: true, category: true,
          profile: {
            select: {
              memberPhotoUrl: true, companyName: true, presentingCategory: true,
              bniCategory: true, displayFirstName: true, displayLastName: true,
            },
          },
        },
      },
    },
  });

  const qualifying = filterConsecutiveGreenMembers(
    greenRows.map((r) => ({
      memberId: r.memberId,
      totalScore: r.totalScore,
      member: r.member,
    })),
    opts.requiredMonths
  );
  if (qualifying.length === 0) return;

  slides[opts.slideKey] = {
    people: qualifying.map((q) => ({
      name: `${q.member.firstName} ${q.member.lastName}`,
      role: companySubtitle(q.member),
      photo: resolvePhotoPath(q.member.profile?.memberPhotoUrl),
    })),
  };
}

/**
 * Resolve the ordered sequence of member names for the weekly presentation.
 * Priority: explicit `body.weeklyMembers` → seating order (matched by normalized name,
 * with unmatched members appended) → alphabetical members list.
 * Shared by slide_46 and slide_66.
 */
function resolveWeeklyMemberOrder(
  members: MemberForSlide[],
  body: { weeklyMembers?: string[] },
  seatingOrder: string[] | undefined
): string[] {
  if (body.weeklyMembers && body.weeklyMembers.length > 0) {
    return body.weeklyMembers;
  }
  if (seatingOrder) {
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
    return ordered;
  }
  return members.map((m) => fullName(m));
}

/**
 * Load weekly stat totals (active members + sums) from the latest MonthlyScore month.
 * Used by slide_58 + slide_83-86. DRY violation vs. data-driven.ts is accepted per plan
 * (Tasks 11/12 will swap this source to PALMS/SLIPS_AUDIT).
 */
async function loadWeeklyTotals(): Promise<null | {
  total: number;
  totalRef: number;
  totalTyfcb: number;
  totalVis: number;
  total121: number;
}> {
  const latestMonth = await prisma.monthlyScore.findFirst({
    orderBy: { month: "desc" },
    select: { month: true },
  });
  if (!latestMonth) return null;
  const allScores = await prisma.monthlyScore.findMany({
    where: { month: latestMonth.month },
    include: { member: { select: { status: true } } },
  });
  const active = allScores.filter((s) => s.member.status === "ACTIVE");
  if (active.length === 0) return null;
  return {
    total: active.length,
    totalRef: active.reduce((sum, s) => sum + Number(s.referralsPerWeek || 0), 0),
    totalTyfcb: active.reduce((sum, s) => sum + Number(s.tyfcbRatio || 0), 0),
    totalVis: active.reduce((sum, s) => sum + (s.visitorCount || 0), 0),
    total121: active.reduce((sum, s) => sum + Number(s.oneToOnePerWeek || 0), 0),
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
