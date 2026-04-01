import { notFound } from "next/navigation";
import Link from "next/link";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { LiveImprovementDashboard } from "@/components/members/LiveImprovementDashboard";
import { ArrowLeft } from "lucide-react";

export const metadata = { robots: "noindex, nofollow" };

const STATUS_BADGE_VARIANT: Record<string, "green" | "yellow" | "red" | "grey"> = {
  GREEN: "green",
  AMBER: "yellow",
  RED: "red",
  GREY: "grey",
};

export default async function PublicMemberScorePage({
  params,
}: {
  params: Promise<{ token: string; memberId: string }>;
}) {
  const { token, memberId } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) notFound();

  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id },
    select: { id: true, firstName: true, lastName: true },
  });
  if (!member) notFound();

  const monthlyScore = await prisma.monthlyScore.findFirst({
    where: { memberId: member.id },
    orderBy: { month: "desc" },
  });

  if (!monthlyScore) {
    return (
      <div className="space-y-4">
        <Link
          href={`/public/${token}`}
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Score Board
        </Link>
        <h1 className="text-2xl font-bold">
          {member.firstName} {member.lastName}
        </h1>
        <p className="text-muted-foreground">No scores available yet.</p>
      </div>
    );
  }

  // Enrich monthlyScore with chapter financial data for the dashboard
  const enrichedScore = {
    ...monthlyScore,
    tyfcbValue: Number(monthlyScore.tyfcbRatio),
    membershipFee: chapter.membershipFee ? Number(chapter.membershipFee) : 0,
    currency: chapter.currency ?? "GBP",
  };

  return (
    <div className="space-y-6">
      <Link
        href={`/public/${token}`}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Score Board
      </Link>

      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-bold">
          {member.firstName} {member.lastName}
        </h1>
        <Badge variant={STATUS_BADGE_VARIANT[monthlyScore.colorStatus] ?? "grey"}>
          {monthlyScore.colorStatus}
        </Badge>
      </div>

      <LiveImprovementDashboard monthlyScore={enrichedScore} />
    </div>
  );
}
