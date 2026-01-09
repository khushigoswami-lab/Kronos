/**
 * BNI Schedule Configuration API Endpoint
 * GET /api/chapters/:chapterId/bni-schedule - Get schedule config
 * PUT /api/chapters/:chapterId/bni-schedule - Update schedule config
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

// Simple cron validation (basic format check)
const cronRegex = /^(\*|[0-9,\-\/]+)\s+(\*|[0-9,\-\/]+)\s+(\*|[0-9,\-\/]+)\s+(\*|[0-9,\-\/]+)\s+(\*|[0-9,\-\/]+)$/;

const scheduleSchema = z.object({
  isEnabled: z.boolean(),
  earlyMonthCron: z.string().regex(cronRegex, "Invalid cron expression"),
  midMonthCron: z.string().regex(cronRegex, "Invalid cron expression"),
  lateMonthCron: z.string().regex(cronRegex, "Invalid cron expression"),
  autoFetchPalms: z.boolean(),
  autoFetchSponsor: z.boolean(),
  autoFetchSlipsAudit: z.boolean(),
  autoImportReports: z.boolean(),
  timezone: z.string().min(1, "Timezone is required"),
});

// GET /api/chapters/:chapterId/bni-schedule
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Only Super Admins can view schedule configuration
    if (session.user.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const schedule = await prisma.bniFetchSchedule.findUnique({
      where: { chapterId },
    });

    if (!schedule) {
      // Return default configuration
      return NextResponse.json({
        exists: false,
        config: {
          isEnabled: false,
          earlyMonthCron: "0 6 1-7 * *",
          midMonthCron: "0 6 8-24 * *",
          lateMonthCron: "0 6,18 25-31 * *",
          autoFetchPalms: true,
          autoFetchSponsor: true,
          autoFetchSlipsAudit: true,
          autoImportReports: true,
          timezone: "UTC",
        },
      });
    }

    return NextResponse.json({
      exists: true,
      config: {
        isEnabled: schedule.isEnabled,
        earlyMonthCron: schedule.earlyMonthCron,
        midMonthCron: schedule.midMonthCron,
        lateMonthCron: schedule.lateMonthCron,
        autoFetchPalms: schedule.autoFetchPalms,
        autoFetchSponsor: schedule.autoFetchSponsor,
        autoFetchSlipsAudit: schedule.autoFetchSlipsAudit,
        autoImportReports: schedule.autoImportReports,
        timezone: schedule.timezone,
        lastScheduledAt: schedule.lastScheduledAt,
        nextScheduledAt: schedule.nextScheduledAt,
      },
    });
  } catch (error) {
    console.error("Error fetching schedule:", error);
    return NextResponse.json(
      { error: "Failed to fetch schedule configuration" },
      { status: 500 }
    );
  }
}

// PUT /api/chapters/:chapterId/bni-schedule
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Only Super Admins can configure schedules
    if (session.user.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Verify chapter exists
    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
    });

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    // Parse and validate request body
    const body = await request.json();
    const result = scheduleSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid input", details: result.error.flatten() },
        { status: 400 }
      );
    }

    const config = result.data;

    // Check if credentials exist before enabling schedule
    if (config.isEnabled) {
      const credential = await prisma.bniCredential.findUnique({
        where: { chapterId },
      });

      if (!credential) {
        return NextResponse.json(
          { error: "Cannot enable schedule without BNI credentials configured" },
          { status: 400 }
        );
      }
    }

    // Upsert schedule configuration
    const schedule = await prisma.bniFetchSchedule.upsert({
      where: { chapterId },
      create: {
        chapterId,
        ...config,
      },
      update: {
        ...config,
        // Reset next scheduled time when config changes
        nextScheduledAt: null,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Schedule configuration updated",
      schedule: {
        isEnabled: schedule.isEnabled,
        nextScheduledAt: schedule.nextScheduledAt,
      },
    });
  } catch (error) {
    console.error("Error updating schedule:", error);
    return NextResponse.json(
      { error: "Failed to update schedule configuration" },
      { status: 500 }
    );
  }
}
