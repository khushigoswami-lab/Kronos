import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { HISTORICAL_PALMS_BACKFILL_MONTHS } from "@/lib/historical-palms-backfill";

interface RouteParams { params: Promise<{ chapterId: string }> }
const months = [...HISTORICAL_PALMS_BACKFILL_MONTHS];

/** Full read-only invariant receipt for the narrowly-scoped historical import. */
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "credentials.read");
    if (!authorization.ok) return authorization.response;
    const [members, rawActivityData, monthlyScores, importBatches, jobs, history] = await Promise.all([
      prisma.member.findMany({ where: { chapterId }, orderBy: { id: "asc" } }),
      prisma.rawActivityData.findMany({ where: { chapterId, reportMonth: { in: months } }, orderBy: [{ reportMonth: "asc" }, { memberId: "asc" }] }),
      prisma.monthlyScore.findMany({ where: { chapterId, month: { in: months } }, orderBy: [{ month: "asc" }, { memberId: "asc" }] }),
      prisma.importBatch.findMany({ where: { chapterId, reportMonth: { in: months } }, orderBy: { importedAt: "asc" } }),
      prisma.bniFetchJob.findMany({ where: { chapterId }, orderBy: { createdAt: "asc" } }),
      prisma.bniFetchHistory.findMany({ where: { chapterId, reportMonth: { in: months } }, orderBy: { createdAt: "asc" } }),
    ]);
    const queuedOrProcessingJobs = jobs.filter((job) => job.status === "PENDING" || job.status === "PROCESSING");
    // Projected scores are stored in MonthlyScore (scoringRulesVersion='projected').
    const projectedScores = await prisma.monthlyScore.findMany({ where: { chapterId, scoringRulesVersion: "projected" }, orderBy: [{ month: "asc" }, { memberId: "asc" }] });
    return NextResponse.json({ capturedAt: new Date().toISOString(), chapterId, months, members, rawActivityData, monthlyScores, projectedScores, importBatches, jobs, history, queuedOrProcessing: { count: queuedOrProcessingJobs.length, jobs: queuedOrProcessingJobs } });
  } catch (error) {
    console.error("Error reading historical PALMS audit:", error);
    return NextResponse.json({ error: "Failed to read historical PALMS audit" }, { status: 500 });
  }
}
