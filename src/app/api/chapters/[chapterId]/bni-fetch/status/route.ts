/**
 * BNI Fetch Status API Endpoint
 * GET /api/chapters/:chapterId/bni-fetch/status - Get current fetch status
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { BniReportType } from "@prisma/client";

import { subMonths, format } from "date-fns";

const BACKFILL_MONTHS = 5;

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

    // Clean up dead jobs stuck in PENDING/PROCESSING with attempts >= 3 or created > 30 min ago
    await prisma.bniFetchJob.updateMany({
      where: {
        chapterId,
        status: { in: ["PENDING", "PROCESSING"] },
        OR: [
          { attempts: { gte: 3 } },
          { createdAt: { lt: new Date(Date.now() - 30 * 60 * 1000) } },
        ],
      },
      data: {
        status: "FAILED",
        lastError: "Timed out or exceeded maximum retry attempts",
        lockedAt: null,
        lockedBy: null,
      },
    }).catch(() => {});

    // Get current active job (if any and still genuinely active)
    let activeJob = await prisma.bniFetchJob.findFirst({
      where: {
        chapterId,
        status: { in: ["PENDING", "PROCESSING"] },
        attempts: { lt: 3 },
        createdAt: { gte: new Date(Date.now() - 30 * 60 * 1000) },
      },
      orderBy: { createdAt: "desc" },
    });

    // Get last fetch for each report type (prefer records with completedAt, fall back to createdAt)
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
      // Prefer last successful fetch so a later failed retry doesn't hide a completed report
      const lastSuccess = await prisma.bniFetchHistory.findFirst({
        where: {
          chapterId,
          reportType,
          success: true,
        },
        orderBy: [{ completedAt: "desc" }, { createdAt: "desc" }],
        select: {
          success: true,
          completedAt: true,
          createdAt: true,
          reportMonth: true,
          errorMessage: true,
        },
      });

      const lastAttempt = lastSuccess
        ? null
        : await prisma.bniFetchHistory.findFirst({
            where: { chapterId, reportType },
            orderBy: [{ completedAt: "desc" }, { createdAt: "desc" }],
            select: {
              success: true,
              completedAt: true,
              createdAt: true,
              reportMonth: true,
              errorMessage: true,
            },
          });

      const lastFetch = lastSuccess || lastAttempt;
      lastFetchByType[reportType] = lastFetch
        ? {
            success: lastFetch.success,
            // Submit path historically omitted completedAt — fall back to createdAt
            completedAt: lastFetch.completedAt ?? lastFetch.createdAt,
            reportMonth: lastFetch.reportMonth,
            errorMessage: lastFetch.errorMessage,
          }
        : null;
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

    // Auto-heal: If credentials exist, ensure schedule is enabled
    if (credential && (!schedule || !schedule.isEnabled)) {
      await prisma.bniFetchSchedule.upsert({
        where: { chapterId },
        create: {
          chapterId,
          isEnabled: true,
          useMeetingDayScheduling: true,
          autoFetchPalms: true,
          autoFetchSponsor: true,
          autoFetchSlipsAudit: true,
          autoImportReports: true,
          timezone: "Asia/Kolkata",
        },
        update: { isEnabled: true },
      }).catch(() => {});
    }

    // Auto-heal: If credentials exist and NO active job is in progress, check if fetch/validation is needed
    if (credential && !activeJob) {
      if (!credential.isValidated) {
        // Clear failed validation jobs
        await prisma.bniFetchJob.deleteMany({
          where: {
            chapterId,
            triggerType: "VALIDATION",
            status: "FAILED",
          },
        }).catch(() => {});

        activeJob = await prisma.bniFetchJob.create({
          data: {
            chapterId,
            reportTypes: ["SPONSOR"],
            status: "PENDING",
            priority: 100,
            triggeredBy: session.user.id || "SYSTEM",
            triggerType: "VALIDATION",
          },
        }).catch(() => null);
      } else if (!lastFetchByType["PALMS"]?.success) {
        // Validated, but PALMS has never succeeded: queue full initial fetch & backfill.
        // Back off if we already queued/failed a connect fetch recently to avoid
        // perpetual PENDING jobs (and a stuck "Last fetch: Fetching" badge).
        const recentConnectAttempt = await prisma.bniFetchJob.findFirst({
          where: {
            chapterId,
            triggerType: { in: ["CONNECT_INITIAL_FETCH", "CONNECT_BACKFILL"] },
            createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) },
          },
          select: { id: true },
        });

        if (!recentConnectAttempt) {
          activeJob = await prisma.bniFetchJob.create({
            data: {
              chapterId,
              reportTypes: ["CHAPTER_ROSTER", "MEMBER_TRAINING", "PALMS", "SPONSOR", "SLIPS_AUDIT"],
              status: "PENDING",
              priority: 100,
              triggeredBy: session.user.id || "SYSTEM",
              triggerType: "CONNECT_INITIAL_FETCH",
            },
          }).catch(() => null);

          const now = new Date();
          for (let i = 1; i <= BACKFILL_MONTHS; i++) {
            await prisma.bniFetchJob.create({
              data: {
                chapterId,
                reportTypes: ["PALMS", "SPONSOR"],
                reportMonth: format(subMonths(now, i), "yyyy-MM"),
                status: "PENDING",
                priority: 90,
                triggeredBy: session.user.id || "SYSTEM",
                triggerType: "CONNECT_BACKFILL",
              },
            }).catch(() => null);
          }
        }
      }
    }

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
