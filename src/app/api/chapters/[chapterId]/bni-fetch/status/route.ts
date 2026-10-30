/**
 * BNI Fetch Status API Endpoint
 * GET /api/chapters/:chapterId/bni-fetch/status - Get current fetch status
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { BniReportType } from "@prisma/client";

import { activeFetchJobWhere } from "@/lib/bni-fetch-job-cleanup";
import {
  activeFetchJobError,
  credentialValidationError,
  fetchAttemptError,
  type BniOperatorError,
} from "@/lib/bni-automation/operator-error";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

// GET /api/chapters/:chapterId/bni-fetch/status
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const session = await auth();

    const authorization = await authorizeChapterAction(session, chapterId, "credentials.read");
    if (!authorization.ok) return authorization.response;

    // Get current active job (if any and still genuinely active)
    const activeJob = await prisma.bniFetchJob.findFirst({
      where: activeFetchJobWhere(chapterId),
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
        error: BniOperatorError;
      } | null
    > = {};

    for (const reportType of reportTypes) {
      const lastSuccess = await prisma.bniFetchHistory.findFirst({
        where: {
          chapterId,
          reportType,
          success: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: {
          jobId: true,
          success: true,
          completedAt: true,
          createdAt: true,
          reportMonth: true,
          errorMessage: true,
        },
      });

      const lastAttempt = await prisma.bniFetchHistory.findFirst({
        where: { chapterId, reportType },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: {
          jobId: true,
          success: true,
          completedAt: true,
          createdAt: true,
          reportMonth: true,
          errorMessage: true,
        },
      });

      const isActiveAttemptInProgress =
        Boolean(activeJob && lastAttempt?.jobId === activeJob.id &&
          !lastAttempt.success &&
          lastAttempt.errorMessage ===
            "Report downloaded; awaiting processing completion");

      const settledAttempt = isActiveAttemptInProgress
        ? await prisma.bniFetchHistory.findFirst({
            where: {
              chapterId,
              reportType,
              OR: [
                { jobId: null },
                { jobId: { not: activeJob!.id } },
                { success: true },
                { errorMessage: null },
                { errorMessage: { not: "Report downloaded; awaiting processing completion" } },
              ],
            },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            select: {
              jobId: true,
              success: true,
              completedAt: true,
              createdAt: true,
              reportMonth: true,
              errorMessage: true,
            },
          })
        : lastAttempt;

      const lastSuccessTime = lastSuccess
        ? lastSuccess.createdAt.getTime()
        : -1;
      const lastAttemptTime = settledAttempt
        ? settledAttempt.createdAt.getTime()
        : -1;
      const hasNewerSettledFailure =
        Boolean(settledAttempt && !settledAttempt.success) &&
        lastAttemptTime >= lastSuccessTime;

      const lastFetch = hasNewerSettledFailure ? settledAttempt : lastSuccess || settledAttempt;
      lastFetchByType[reportType] = lastFetch
        ? {
            success: lastFetch.success,
            // Submit path historically omitted completedAt — fall back to createdAt
            completedAt: lastFetch.completedAt ?? lastFetch.createdAt,
            reportMonth: lastFetch.reportMonth,
            error: fetchAttemptError(lastFetch.success, lastFetch.errorMessage),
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
          error: fetchAttemptError(true, null),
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
            error: fetchAttemptError(true, null),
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

    const scheduleState = !schedule
      ? "NEVER_CONFIGURED"
      : schedule.isEnabled
        ? "ENABLED"
        : "DISABLED";
    const credentialState = !credential
      ? "MISSING"
      : credential.isValidated
        ? "VALIDATED"
        : credential.validationError
          ? "INVALID"
          : "PENDING";

    return NextResponse.json({
      automation: { scheduleState, credentialState },
      activeJob: activeJob
        ? {
            id: activeJob.id,
            status: activeJob.status,
            reportTypes: activeJob.reportTypes,
            createdAt: activeJob.createdAt,
            startedAt: activeJob.startedAt,
            attempts: activeJob.attempts,
            error: activeFetchJobError(activeJob.lastError),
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
            error: credentialValidationError(credential.validationError),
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
