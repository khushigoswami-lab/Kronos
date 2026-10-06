import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { HISTORICAL_PALMS_BACKFILL_TRIGGER, isHistoricalPalmsBackfillMonth } from "@/lib/historical-palms-backfill";

interface RouteParams { params: Promise<{ chapterId: string }> }
const requestSchema = z.object({ month: z.string().regex(/^\d{4}-\d{2}$/) }).strict();

/** Queue one immutable, roster-safe historical PALMS report. */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "chapter.manage");
    if (!authorization.ok) return authorization.response;
    const parsed = requestSchema.safeParse(await request.json());
    if (!parsed.success || !isHistoricalPalmsBackfillMonth(parsed.data.month)) {
      return NextResponse.json({ error: "Only 2026-02, 2026-03, and 2026-04 are permitted" }, { status: 400 });
    }
    const chapter = await prisma.chapter.findUnique({ where: { id: chapterId }, select: { id: true, bniCredential: { select: { id: true } } } });
    if (!chapter) return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    if (!chapter.bniCredential) return NextResponse.json({ error: "BNI credentials not configured" }, { status: 400 });
    const active = await prisma.bniFetchJob.findFirst({ where: { chapterId, status: { in: ["PENDING", "PROCESSING"] } }, select: { id: true } });
    if (active) return NextResponse.json({ error: "A fetch job is queued or processing", jobId: active.id }, { status: 409 });
    const job = await prisma.bniFetchJob.create({ data: { chapterId, reportTypes: ["PALMS"], reportMonth: parsed.data.month, priority: 100, triggeredBy: authorization.actor.userId, triggerType: HISTORICAL_PALMS_BACKFILL_TRIGGER } });
    return NextResponse.json({ success: true, jobId: job.id, reportMonth: parsed.data.month }, { status: 201 });
  } catch (error) {
    console.error("Error queueing historical PALMS backfill:", error);
    return NextResponse.json({ error: "Failed to queue historical PALMS backfill" }, { status: 500 });
  }
}
