import { notFound } from "next/navigation";
import Link from "next/link";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata = { robots: "noindex, nofollow" };

const STATUS_COLORS: Record<string, string> = {
  GREEN: "bg-green-500",
  AMBER: "bg-amber-500",
  RED: "bg-red-500",
  GREY: "bg-gray-400",
};

function formatMonth(month: string): string {
  const [year, m] = month.split("-");
  const date = new Date(Number(year), Number(m) - 1);
  return date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

export default async function PublicScoreBoardPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) notFound();

  // Get the latest month for this chapter
  const latestScore = await prisma.monthlyScore.findFirst({
    where: { chapterId: chapter.id },
    orderBy: { month: "desc" },
    select: { month: true },
  });

  if (!latestScore) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{chapter.name}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground">No scores available yet.</p>
        </CardContent>
      </Card>
    );
  }

  const latestMonth = latestScore.month;

  // Get all scores for that month where member is ACTIVE
  const scores = await prisma.monthlyScore.findMany({
    where: {
      chapterId: chapter.id,
      month: latestMonth,
      member: { status: "ACTIVE" },
    },
    include: {
      member: { select: { id: true, firstName: true, lastName: true } },
    },
    orderBy: { totalScore: "desc" },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-2xl">{chapter.name}</CardTitle>
        <p className="text-muted-foreground">{formatMonth(latestMonth)}</p>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="py-3 pr-4 font-medium text-muted-foreground w-12">Rank</th>
                <th className="py-3 pr-4 font-medium text-muted-foreground">Member</th>
                <th className="py-3 pr-4 font-medium text-muted-foreground text-right w-20">Score</th>
                <th className="py-3 font-medium text-muted-foreground text-center w-16">Status</th>
              </tr>
            </thead>
            <tbody>
              {scores.map((score, index) => (
                <tr key={score.id} className="border-b last:border-0 hover:bg-muted/50 transition-colors">
                  <td className="py-3 pr-4 text-muted-foreground">{index + 1}</td>
                  <td className="py-3 pr-4">
                    <Link
                      href={`/public/${token}/${score.member.id}`}
                      className="text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 hover:underline"
                    >
                      {score.member.firstName} {score.member.lastName}
                    </Link>
                  </td>
                  <td className="py-3 pr-4 text-right font-medium">{score.totalScore}</td>
                  <td className="py-3 flex justify-center">
                    <span
                      className={`inline-block w-3 h-3 rounded-full ${STATUS_COLORS[score.colorStatus] ?? "bg-gray-400"}`}
                      title={score.colorStatus}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
