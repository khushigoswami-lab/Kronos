/**
 * BNI Fetch Trigger API Endpoint
 * POST /api/chapters/:chapterId/bni-fetch - Trigger manual fetch
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { BniReportType } from "@prisma/client";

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

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Check authorization
    if (
      session.user.role === "CHAPTER_ADMIN" &&
      session.user.chapterId !== chapterId
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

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

    // Clean up any stale or exhausted jobs for this chapter so they don't block manual triggers
    await prisma.bniFetchJob.updateMany({
      where: {
        chapterId,
        status: { in: ["PENDING", "PROCESSING"] },
        OR: [
          { attempts: { gte: 3 } },
          { createdAt: { lt: new Date(Date.now() - 15 * 60 * 1000) } },
        ],
      },
      data: {
        status: "FAILED",
        lastError: "Replaced by manual fetch or timed out",
        lockedAt: null,
        lockedBy: null,
      },
    });

    // Check for actively executing or fresh pending job for same chapter
    const activeLockCutoff = new Date(Date.now() - 15 * 60 * 1000);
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
      return NextResponse.json(
        {
          error: "A fetch job is already in progress for this chapter",
          jobId: existingJob.id,
        },
        { status: 409 }
      );
    }

    // Create fetch job with highest priority for manual triggers
    const job = await prisma.bniFetchJob.create({
      data: {
        chapterId,
        reportTypes: reportTypes as BniReportType[],
        reportMonth: reportMonth || null,
        priority: 100, // Highest priority for manual triggers
        status: "PENDING",
        triggeredBy: session.user.id,
        triggerType: "MANUAL",
      },
    });

    return NextResponse.json({
      success: true,
      jobId: job.id,
      message: "Fetch job created successfully",
      reportTypes,
      reportMonth: reportMonth || "current",
    });
  } catch (error) {
    console.error("Error creating fetch job:", error);
    return NextResponse.json(
      { error: "Failed to create fetch job" },
      { status: 500 }
    );
  }
}
