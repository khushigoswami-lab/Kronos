import { prisma } from "@/lib/prisma";
import { SlideData } from "../types";

/**
 * Build rules-based slides: champions, green smiley, club members.
 * These are calculated from scoring thresholds.
 */
export async function buildRulesBasedSlides(
  slides: Record<string, SlideData>,
  chapterId: string
): Promise<void> {
  const latestMonth = await prisma.monthlyScore.findFirst({
    orderBy: { month: "desc" },
    select: { month: true },
  });

  if (!latestMonth) return;

  // ── Champions ──
  const scores = await prisma.monthlyScore.findMany({
    where: { month: latestMonth.month },
    include: { member: { select: { firstName: true, lastName: true } } },
    orderBy: { totalScore: "desc" },
  });

  if (scores.length > 0) {
    const championCards: Record<string, string>[] = [];

    const top = scores[0];
    championCards.push({
      name: `${top.member.firstName} ${top.member.lastName}`,
      achievement: "Highest Score",
      value: `${top.totalScore} pts`,
      photo: "",
    });

    const topRef = [...scores].sort((a, b) => Number(b.referralsPerWeek) - Number(a.referralsPerWeek))[0];
    if (topRef && Number(topRef.referralsPerWeek) > 0) {
      championCards.push({
        name: `${topRef.member.firstName} ${topRef.member.lastName}`,
        achievement: "Most Referrals",
        value: `${Number(topRef.referralsPerWeek).toFixed(1)}/week`,
        photo: "",
      });
    }

    if (championCards.length > 0) {
      slides["slide_37_champions"] = { _cards: championCards };
    }
  }

  // ── Green Smiley Members ──
  const prev3Months = await prisma.monthlyScore.findMany({
    where: { chapterId },
    select: { month: true },
    distinct: ["month"],
    orderBy: { month: "desc" },
    take: 3,
  });

  if (prev3Months.length === 3) {
    const monthList = prev3Months.map((m) => m.month);
    const greenAll = await prisma.monthlyScore.findMany({
      where: { month: { in: monthList }, colorStatus: "GREEN", chapterId },
      select: {
        memberId: true, totalScore: true,
        member: { select: { firstName: true, lastName: true } },
      },
    });
    const countMap = new Map<string, { count: number; score: number; member: { firstName: string; lastName: string } }>();
    for (const s of greenAll) {
      const e = countMap.get(s.memberId) || { count: 0, score: 0, member: s.member };
      e.count++;
      e.score = Math.max(e.score, s.totalScore);
      countMap.set(s.memberId, e);
    }
    const greenMembers = [...countMap.entries()]
      .filter(([, v]) => v.count === 3)
      .sort((a, b) => b[1].score - a[1].score);

    if (greenMembers.length > 0) {
      slides["slide_21_green_smiley"] = {
        people: greenMembers.map(([, v]) => ({
          name: `${v.member.firstName} ${v.member.lastName}`,
          role: `Score: ${v.score}`,
          photo: "",
        })),
      };
    }
  }
}
