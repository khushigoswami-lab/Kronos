/**
 * BNI Fetch Status API Endpoint
 * GET /api/chapters/:chapterId/bni-fetch/status - Get current fetch status
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { BniReportType } from "@prisma/client";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

// GET /api/chapters/:chapterId/bni-fetch/status
export async function GET(request: NextRequest, { params }: RouteParams) {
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

    // Get current active job (if any)
    const activeJob = await prisma.bniFetchJob.findFirst({
      where: {
        chapterId,
        status: { in: ["PENDING", "PROCESSING"] },
      },
      orderBy: { createdAt: "desc" },
    });

    // Get last successful fetch for each report type
    const reportTypes: BniReportType[] = ["PALMS", "SPONSOR", "SLIPS_AUDIT", "VISITOR"];
    const lastFetchByType: Record<
      string,
      {
        success: boolean;
        completedAt: Date | null;
        reportMonth: string;
        errorMessage: string | null;
      } | null
    > = {};

    for (const reportType of reportTypes) {
      const lastFetch = await prisma.bniFetchHistory.findFirst({
        where: {
          chapterId,
          reportType,
          completedAt: { not: null }, // Filter out records with NULL completedAt
        },
        orderBy: { completedAt: "desc" },
        select: {
          success: true,
          completedAt: true,
          reportMonth: true,
          errorMessage: true,
        },
      });

      lastFetchByType[reportType] = lastFetch;
    }

    // Fallback: If no automated fetch for SLIPS_AUDIT, check manual importBatch or rawActivityData
    if (!lastFetchByType["SLIPS_AUDIT"]) {
      const lastManualImport = await prisma.importBatch.findFirst({
        where: {
          chapterId,
          OR: [{ reportType: "SLIPS_AUDIT" }, { reportType: "CURRENT_MONTH" }],
        },
        orderBy: { importedAt: "desc" },
        select: {
          importedAt: true,
          reportMonth: true,
        },
      });

      if (lastManualImport) {
        lastFetchByType["SLIPS_AUDIT"] = {
          success: true,
          completedAt: lastManualImport.importedAt,
          reportMonth: lastManualImport.reportMonth || "",
          errorMessage: null,
        };
      } else {
        const rawSlips = await prisma.rawActivityData.findFirst({
          where: { chapterId, reportType: "SLIPS_AUDIT" },
          orderBy: { importedAt: "desc" },
          select: { importedAt: true, reportMonth: true },
        });
        if (rawSlips) {
          lastFetchByType["SLIPS_AUDIT"] = {
            success: true,
            completedAt: rawSlips.importedAt,
            reportMonth: rawSlips.reportMonth || "",
            errorMessage: null,
          };
        }
      }
    }

    // Get next scheduled fetch time
    const schedule = await prisma.bniFetchSchedule.findUnique({
      where: { chapterId },
      select: {
        isEnabled: true,
        nextScheduledAt: true,
        autoFetchPalms: true,
        autoFetchSponsor: true,
        autoFetchSlipsAudit: true,
      },
    });

    // Get credential status
    const credential = await prisma.bniCredential.findUnique({
      where: { chapterId },
      select: {
        isValidated: true,
        lastValidatedAt: true,
        validationError: true,
      },
    });

    return NextResponse.json({
      activeJob: activeJob
        ? {
            id: activeJob.id,
            status: activeJob.status,
            reportTypes: activeJob.reportTypes,
            createdAt: activeJob.createdAt,
            startedAt: activeJob.startedAt,
            attempts: activeJob.attempts,
          }
        : null,
      lastFetchByType,
      schedule: schedule
        ? {
            isEnabled: schedule.isEnabled,
            nextScheduledAt: schedule.nextScheduledAt,
            autoFetchPalms: schedule.autoFetchPalms,
            autoFetchSponsor: schedule.autoFetchSponsor,
            autoFetchSlipsAudit: schedule.autoFetchSlipsAudit,
          }
        : null,
      credential: credential
        ? {
            isValidated: credential.isValidated,
            lastValidatedAt: credential.lastValidatedAt,
            validationError: credential.validationError,
          }
        : null,
    });
  } catch (error) {
    console.error("Error fetching status:", error);
    return NextResponse.json(
      { error: "Failed to fetch status" },
      { status: 500 }
    );
  }
}
