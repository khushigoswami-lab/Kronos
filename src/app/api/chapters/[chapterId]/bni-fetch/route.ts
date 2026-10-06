/**
 * BNI Fetch Trigger API Endpoint
 * POST /api/chapters/:chapterId/bni-fetch - Trigger manual fetch
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { z } from "zod";
import { BniReportType } from "@prisma/client";
import {
  failStaleChapterFetchJobs,
  BNI_FETCH_STALE_MS,
} from "@/lib/bni-fetch-job-cleanup";
import { getRtLockGateForChapter, planFetchNow } from "@/lib/bni-automation/rt-lock-guard";
import { rtLockMeetingDateOf } from "@/lib/bni-automation/rt-lock";
import { formatMeetingDay } from "@/lib/bni-automation/rt-lock-time";
import { RT_LOCK_TRIGGER_TYPE } from "@/lib/bni-automation/supersede-fetch-jobs";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const fetchRequestSchema = z.object({
  reportTypes: z
    .array(
      z.enum([
        "PALMS",
        "SPONSOR",
        "SLIPS_AUDIT",
        "VISITOR",
        "CHAPTER_ROSTER",
        "MEMBER_TRAINING",
      ])
    )
    .min(1, "At least one report type is required"),
  reportMonth: z
    .string()
    .regex(/^\d{4}-\d{2}$/, "Invalid month format (YYYY-MM)")
    .optional(),
});

// POST /api/chapters/:chapterId/bni-fetch
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const session = await auth();

    const authorization = await authorizeChapterAction(session, chapterId, "chapter.manage");
    if (!authorization.ok) return authorization.response;

    // Verify chapter exists
    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      include: {
        bniCredential: true,
      },
    });

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    // Check if credentials are configured
    if (!chapter.bniCredential) {
      return NextResponse.json(
        { error: "BNI credentials not configured. Please set up credentials first." },
        { status: 400 }
      );
    }

    // Parse request body
    const body = await request.json();
    const result = fetchRequestSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid input", details: result.error.flatten() },
        { status: 400 }
      );
    }

    const { reportTypes, reportMonth } = result.data;

    // R&T lock: once the lock for the upcoming meeting is effective, PALMS and Slips Audit cannot be
    // fetched again until the meeting day ends. A request made only of them is refused; a mixed one
    // queues the rest and says what was skipped. While the lock is still on its way the request is
    // queued unchanged, with a note.
    const now = new Date();
    const gate = await getRtLockGateForChapter(prisma, chapter, now);
    const plan = planFetchNow(gate, reportTypes as BniReportType[], chapter.timezone, now);
    if (plan.kind === "REJECT") {
      return NextResponse.json({ error: plan.message, code: plan.code }, { status: 409 });
    }

    // Clean up any stale or exhausted jobs for this chapter so they don't block manual triggers
    await failStaleChapterFetchJobs(chapterId).catch(() => {});

    // Check for actively executing or fresh pending job for same chapter
    const activeLockCutoff = new Date(Date.now() - BNI_FETCH_STALE_MS);
    const existingJob = await prisma.bniFetchJob.findFirst({
      where: {
        chapterId,
        OR: [
          {
            status: "PROCESSING",
            lockedAt: { gte: activeLockCutoff },
          },
          {
            status: "PENDING",
            scheduledFor: { lte: new Date() },
            attempts: { lt: 3 },
            createdAt: { gte: activeLockCutoff },
          },
        ],
      },
    });

    if (existingJob) {
      const lockMeeting =
        existingJob.triggerType === RT_LOCK_TRIGGER_TYPE
          ? rtLockMeetingDateOf(existingJob.resultData) ?? gate.meetingDate
          : null;
      return NextResponse.json(
        {
          error: lockMeeting
            ? `The R&T lock fetch for ${formatMeetingDay(lockMeeting)} is running now. Try again after it finishes.`
            : "A fetch job is already in progress for this chapter",
          jobId: existingJob.id,
        },
        { status: 409 }
      );
    }

    // Create fetch job with highest priority for manual triggers
    const job = await prisma.bniFetchJob.create({
      data: {
        chapterId,
        reportTypes: plan.reportTypes,
        reportMonth: reportMonth || null,
        priority: 100, // Highest priority for manual triggers
        status: "PENDING",
        triggeredBy: authorization.actor.userId,
        triggerType: "MANUAL",
        ...(plan.resultData ? { resultData: plan.resultData } : {}),
      },
    });

    return NextResponse.json({
      success: true,
      jobId: job.id,
      message: plan.message ?? "Fetch job created successfully",
      reportTypes: plan.reportTypes,
      reportMonth: reportMonth || "current",
      ...(plan.droppedReportTypes.length > 0 ? { droppedReportTypes: plan.droppedReportTypes } : {}),
      ...(plan.rtLock ? { rtLock: plan.rtLock } : {}),
    });
  } catch (error) {
    console.error("Error creating fetch job:", error);
    return NextResponse.json(
      { error: "Failed to create fetch job" },
      { status: 500 }
    );
  }
}
