import { notFound } from "next/navigation";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { PublicScoreBoard } from "./PublicScoreBoard";

export const metadata = { robots: "noindex, nofollow" };

export default async function PublicScoreBoardPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) notFound();

  const latestScore = await prisma.monthlyScore.findFirst({
    where: { chapterId: chapter.id },
    orderBy: { month: "desc" },
    select: { month: true },
  });

  if (!latestScore) {
    return (
      <div className="text-center py-12">
        <h1 className="text-2xl font-bold mb-2">{chapter.name}</h1>
        <p className="text-muted-foreground">No scores available yet.</p>
      </div>
    );
  }

  const earliestScore = await prisma.monthlyScore.findFirst({
    where: { chapterId: chapter.id },
    orderBy: { month: "asc" },
    select: { month: true },
  });

  const previousMonth = await prisma.monthlyScore.findFirst({
    where: { chapterId: chapter.id, month: { lt: latestScore.month } },
    orderBy: { month: "desc" },
    select: { month: true },
  });

  let previousScoreMap: Record<string, number> = {};
  if (previousMonth) {
    const prevScores = await prisma.monthlyScore.findMany({
      where: { chapterId: chapter.id, month: previousMonth.month },
      select: { memberId: true, totalScore: true },
    });
    previousScoreMap = Object.fromEntries(
      prevScores.map((s) => [s.memberId, s.totalScore])
    );
  }

  const scores = await prisma.monthlyScore.findMany({
    where: {
      chapterId: chapter.id,
      month: latestScore.month,
      member: { status: "ACTIVE" },
    },
    include: {
      member: { select: { id: true, firstName: true, lastName: true } },
    },
    orderBy: { totalScore: "desc" },
  });

  const members = scores.map((score, index) => ({
    rank: index + 1,
    memberId: score.member.id,
    name: `${score.member.firstName} ${score.member.lastName}`.trim(),
    totalScore: score.totalScore,
    colorStatus: score.colorStatus,
    previousScore: previousScoreMap[score.member.id] ?? null,
  }));

  return (
    <PublicScoreBoard
      chapterName={chapter.name}
      month={latestScore.month}
      earliestMonth={earliestScore?.month || latestScore.month}
      members={members}
      token={token}
    />
  );
}
