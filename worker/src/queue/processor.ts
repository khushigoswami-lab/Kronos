import { prisma } from "../db/prisma";
import { config } from "../config";
import { logger } from "../utils/logger";
import { ClaimedJob, completeJob, rescheduleJob } from "./poller";
import { BrowserManager } from "../browser/manager";
import { loginToBniConnect, isSessionValid, LoginResult } from "../browser/bni-login";
import { downloadReport, DownloadResult } from "../browser/report-download";
import { ensureBniConnectChapterSelected } from "../browser/chapter-select";
import { decryptCredentials } from "../crypto/credentials";
import { BniReportType, MeetingDay, Prisma } from "@prisma/client";
import { subMonths, format } from "date-fns";

const BACKFILL_MONTHS = 5;

interface ProcessResult {
  success: boolean;
  results: Map<BniReportType, DownloadResult>;
  error?: string;
}

export async function processJob(
  job: ClaimedJob,
  browserManager: BrowserManager
): Promise<ProcessResult> {
  const results = new Map<BniReportType, DownloadResult>();
  let overallSuccess = true;

  try {
    // Get credentials
    const credential = await prisma.bniCredential.findUnique({
      where: { chapterId: job.chapterId },
    });

    if (!credential) {
      return {
        success: false,
        results,
        error: "No credentials configured for this chapter",
      };
    }

    // Decrypt credentials
    const { username, password } = decryptCredentials({
      encryptedUsername: credential.encryptedUsername,
      encryptedPassword: credential.encryptedPassword,
      iv: credential.iv,
    });

    // Update status: Initializing browser automation
    if (job.triggerType === "VALIDATION") {
      await prisma.bniCredential.update({
        where: { id: credential.id },
        data: { validationStatus: "INITIALIZING" },
      }).catch((error) => {
        logger.warn("Failed to update validation status", { error: error.message });
      });
    }

    // Get browser page
    const page = await browserManager.getPage();

    // Update status: Logging in
    if (job.triggerType === "VALIDATION") {
      await prisma.bniCredential.update({
        where: { id: credential.id },
        data: { validationStatus: "LOGGING_IN" },
      }).catch((error) => {
        logger.warn("Failed to update validation status", { error: error.message });
      });
    }

    // Login to BNI Connect
    logger.info("Logging in to BNI Connect", { chapterId: job.chapterId });
    const loginResult: LoginResult = await loginToBniConnect(page, username, password);

    if (!loginResult.success) {
      // Update credential validation status
      await prisma.bniCredential.update({
        where: { id: credential.id },
        data: {
          isValidated: false,
          validationError: loginResult.error || "Login failed",
        },
      });

      return {
        success: false,
        results,
        error: `Login failed: ${loginResult.error}`,
      };
    }

    // Update credential as validated
    await prisma.bniCredential.update({
      where: { id: credential.id },
      data: {
        isValidated: true,
        lastValidatedAt: new Date(),
        validationError: null,
      },
    });

    // Shared BNI logins must switch the Connect chapter dropdown before any fetch.
    try {
      await ensureBniConnectChapterSelected(page, job.chapter.name);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error("Failed to select BNI Connect chapter after login", {
        jobId: job.id,
        chapterId: job.chapterId,
        chapterName: job.chapter.name,
        error: message,
      });
      return {
        success: false,
        results,
        error: message,
      };
    }

    // Log validation job behavior change: now fetches reports for trial
    if (job.triggerType === "VALIDATION") {
      logger.info("Validation job - will fetch test report for immediate onboarding", {
        jobId: job.id,
        reportTypes: job.reportTypes,
      });

      // Update status: Verifying access
      await prisma.bniCredential.update({
        where: { id: credential.id },
        data: { validationStatus: "VERIFYING_ACCESS" },
      }).catch((error) => {
        logger.warn("Failed to update validation status", { error: error.message });
      });
    }

    // Sort report types: PALMS (authoritative member roster + base scores) → SPONSOR → SLIPS_AUDIT
    // Profile reports go last since they're independent
    const reportTypeOrder: Record<BniReportType, number> = {
      PALMS: 1,
      SPONSOR: 2,
      SLIPS_AUDIT: 3,
      CHAPTER_ROSTER: 4,
      MEMBER_TRAINING: 5,
      VISITOR: 6,
    };
    const sortedReportTypes = [...job.reportTypes].sort(
      (a, b) => (reportTypeOrder[a] || 99) - (reportTypeOrder[b] || 99)
    );

    logger.info("Fetching reports in optimized order", {
      jobId: job.id,
      order: sortedReportTypes,
    });

    // Check for already-completed reports (for retry optimization)
    const completedReports = await prisma.bniFetchHistory.findMany({
      where: {
        jobId: job.id,
        success: true,
      },
      select: { reportType: true },
    });

    const completedReportTypes = new Set(
      completedReports.map((r) => r.reportType as BniReportType)
    );

    // Filter out already-completed reports from sorted list
    const remainingReportTypes = sortedReportTypes.filter(
      (rt) => !completedReportTypes.has(rt)
    );

    if (completedReportTypes.size > 0) {
      logger.info("Skipping already-completed reports on retry", {
        jobId: job.id,
        completed: Array.from(completedReportTypes),
        remaining: remainingReportTypes,
      });

      // Add completed reports to results map
      for (const reportType of completedReportTypes) {
        results.set(reportType, {
          success: true,
          reportType,
          htmlContent: "(already fetched)",
        });
      }
    }

    // Download remaining report types
    for (const reportType of remainingReportTypes) {
      const startTime = Date.now();

      logger.info("Downloading report", {
        jobId: job.id,
        reportType,
        chapterId: job.chapterId,
      });

      try {
        const page = await browserManager.getPage();

        // Check if session is still valid before downloading report
        const sessionValid = await isSessionValid(page);
        if (!sessionValid) {
          logger.warn("Session expired, re-authenticating", {
            jobId: job.id,
            reportType,
          });

          // Re-login
          const reLoginResult = await loginToBniConnect(page, username, password);
          if (!reLoginResult.success) {
            // Re-login failed, fail this report
            logger.error("Re-authentication failed", {
              jobId: job.id,
              reportType,
              error: reLoginResult.error,
            });

            results.set(reportType, {
              success: false,
              reportType,
              error: `Session expired and re-login failed: ${reLoginResult.error}`,
            });

            // Create history record for failed re-login
            await prisma.bniFetchHistory.create({
              data: {
                chapterId: job.chapterId,
                jobId: job.id,
                reportType,
                reportMonth: job.reportMonth || getCurrentMonth(),
                success: false,
                errorMessage: `Session expired and re-login failed: ${reLoginResult.error}`,
                startedAt: new Date(startTime),
                completedAt: new Date(),
                durationMs: Date.now() - startTime,
              },
            });

            overallSuccess = false;
            continue; // Skip to next report
          }

          logger.info("Re-authentication successful", {
            jobId: job.id,
            reportType,
          });

          try {
            await ensureBniConnectChapterSelected(page, job.chapter.name);
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            logger.error("Failed to re-select BNI Connect chapter after re-login", {
              jobId: job.id,
              reportType,
              chapterName: job.chapter.name,
              error: message,
            });

            results.set(reportType, {
              success: false,
              reportType,
              error: message,
            });

            await prisma.bniFetchHistory.create({
              data: {
                chapterId: job.chapterId,
                jobId: job.id,
                reportType,
                reportMonth: job.reportMonth || getCurrentMonth(),
                success: false,
                errorMessage: message,
                startedAt: new Date(startTime),
                completedAt: new Date(),
                durationMs: Date.now() - startTime,
              },
            });

            overallSuccess = false;
            continue;
          }
        }

        // Pass chapter's meetingDay for Slips Audit report
        const chapterMeetingDay = job.chapter.meetingDay as MeetingDay;
        const downloadResult = await downloadReport(
          page,
          reportType,
          job.reportMonth,
          null, // meetingDate - let the function calculate from meetingDay
          chapterMeetingDay,
          job.chapter.name
        );
        results.set(reportType, downloadResult);

        // Create history record
        await prisma.bniFetchHistory.create({
          data: {
            chapterId: job.chapterId,
            jobId: job.id,
            reportType,
            reportMonth: job.reportMonth || getCurrentMonth(),
            success: downloadResult.success,
            errorMessage: downloadResult.error,
            fileSize: downloadResult.fileBuffer?.length,
            startedAt: new Date(startTime),
            completedAt: new Date(),
            durationMs: Date.now() - startTime,
          },
        });

        if (!downloadResult.success) {
          overallSuccess = false;
          logger.error("Report download failed", {
            jobId: job.id,
            reportType,
            error: downloadResult.error,
          });
        } else {
          logger.info("Report scraped successfully", {
            jobId: job.id,
            reportType,
            contentLength: downloadResult.htmlContent?.length || downloadResult.fileBuffer?.length,
          });

          // Submit scraped HTML to main app for processing
          // Profile reports (CHAPTER_ROSTER, MEMBER_TRAINING) are submitted together after the loop
          if (downloadResult.htmlContent && reportType !== "CHAPTER_ROSTER" && reportType !== "MEMBER_TRAINING") {
            const submitResult = await submitToMainApp(
              job.id,
              reportType,
              downloadResult.htmlContent,
              job.reportMonth
            );

            if (!submitResult.success) {
              logger.warn("Failed to submit to main app", {
                jobId: job.id,
                reportType,
                error: submitResult.error,
              });
              // Don't fail the job - the HTML was scraped successfully
              // Main app will process via the submit API
            } else {
              logger.info("Submitted to main app successfully", {
                jobId: job.id,
                reportType,
                membersProcessed: submitResult.membersProcessed,
                membersMatched: submitResult.membersMatched,
              });
            }
          }
        }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        results.set(reportType, {
          success: false,
          reportType,
          error: errorMessage,
        });
        overallSuccess = false;

        await prisma.bniFetchHistory.create({
          data: {
            chapterId: job.chapterId,
            jobId: job.id,
            reportType,
            reportMonth: job.reportMonth || getCurrentMonth(),
            success: false,
            errorMessage,
            startedAt: new Date(startTime),
            completedAt: new Date(),
            durationMs: Date.now() - startTime,
          },
        });
      }
    }

    // Submit profile reports together (CHAPTER_ROSTER + MEMBER_TRAINING)
    const rosterResult = results.get("CHAPTER_ROSTER");
    const trainingResult = results.get("MEMBER_TRAINING");

    if (rosterResult?.success || trainingResult?.success) {
      logger.info("Submitting profile data to main app", {
        jobId: job.id,
        hasRoster: !!rosterResult?.htmlContent,
        hasTraining: !!trainingResult?.htmlContent,
      });

      const profileSubmitResult = await submitProfileData(
        job.id,
        job.chapterId,
        rosterResult?.htmlContent,
        trainingResult?.htmlContent
      );

      if (!profileSubmitResult.success) {
        logger.warn("Failed to submit profile data", {
          jobId: job.id,
          error: profileSubmitResult.error,
        });
      } else {
        logger.info("Profile data submitted successfully", {
          jobId: job.id,
          updated: profileSubmitResult.updated,
          notFound: profileSubmitResult.notFound,
        });
      }
    }

    // For validation jobs, successful login verifies credentials and enables onboarding
    const isValidationJob = job.triggerType === "VALIDATION";
    const finalSuccess = isValidationJob ? true : overallSuccess;

    return {
      success: finalSuccess,
      results,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("Job processing error", {
      jobId: job.id,
      error: errorMessage,
    });

    return {
      success: false,
      results,
      error: errorMessage,
    };
  }
}

export async function handleJobResult(
  job: ClaimedJob,
  result: ProcessResult
): Promise<void> {
  if (result.success) {
    const resultData: Record<string, { success: boolean; fileSize: number | null; error: string | null }> = {};
    result.results.forEach((value, key) => {
      resultData[key] = {
        success: value.success,
        fileSize: value.fileBuffer?.length ?? null,
        error: value.error ?? null,
      };
    });

    await completeJob(job.id, true, resultData as Prisma.InputJsonValue);

    // Auto-enable schedule after successful VALIDATION job
    if (job.triggerType === "VALIDATION") {
      try {
        await prisma.bniFetchSchedule.upsert({
          where: { chapterId: job.chapterId },
          create: {
            chapterId: job.chapterId,
            isEnabled: true,
            useMeetingDayScheduling: true,
            autoFetchPalms: true,
            autoFetchSponsor: true,
            autoFetchSlipsAudit: true,
            autoImportReports: true,
            timezone: "Asia/Kolkata", // Default, can be configured
          },
          update: {
            isEnabled: true,
            // Reset so the scheduler doesn't stay pinned to a stale timestamp
            // from before this reconnect (e.g. a previously-disabled schedule).
            nextScheduledAt: null,
          },
        });

        logger.info("Auto-enabled schedule after successful validation", {
          chapterId: job.chapterId,
          jobId: job.id,
        });

        // Explicitly fetch every report type once, right now, instead of
        // relying on the scheduler's next poll tick to pick this chapter up.
        // Covers both scores/attendance and member roster/profile data, which
        // otherwise only refreshes on a narrow meeting-day-relative window.
        await prisma.bniFetchJob.create({
          data: {
            chapterId: job.chapterId,
            reportTypes: ["CHAPTER_ROSTER", "MEMBER_TRAINING", "PALMS", "SPONSOR", "SLIPS_AUDIT"],
            status: "PENDING",
            priority: 100,
            triggeredBy: "SYSTEM",
            triggerType: "CONNECT_INITIAL_FETCH",
          },
        });

        logger.info("Queued full initial fetch after successful validation", {
          chapterId: job.chapterId,
          jobId: job.id,
        });

        // Backfill PALMS + SPONSOR for the preceding months so the 6-month
        // rolling window isn't mostly empty on a brand-new chapter's first
        // connect. SLIPS_AUDIT is intentionally not backfilled: for any
        // already-closed month, PALMS alone is the authoritative source —
        // SLIPS_AUDIT is only a draft overlay for the current, still-open
        // period (see submit/aggregate.ts).
        const now = new Date();
        for (let i = 1; i <= BACKFILL_MONTHS; i++) {
          await prisma.bniFetchJob.create({
            data: {
              chapterId: job.chapterId,
              reportTypes: ["PALMS", "SPONSOR"],
              reportMonth: format(subMonths(now, i), "yyyy-MM"),
              status: "PENDING",
              priority: 90,
              triggeredBy: "SYSTEM",
              triggerType: "CONNECT_BACKFILL",
            },
          });
        }

        logger.info("Queued historical backfill after successful validation", {
          chapterId: job.chapterId,
          jobId: job.id,
          months: BACKFILL_MONTHS,
        });

        // Update status to COMPLETED
        await prisma.bniCredential.update({
          where: { chapterId: job.chapterId },
          data: { validationStatus: "COMPLETED" },
        });
      } catch (error) {
        logger.error("Failed to auto-enable schedule", {
          chapterId: job.chapterId,
          jobId: job.id,
          error: error instanceof Error ? error.message : String(error),
        });
        // Don't fail the job if schedule enable fails
      }
    }
  } else {
    // Job failed - check if we should retry
    if (job.attempts < job.maxAttempts) {
      // Calculate backoff delay
      const delayMs = Math.min(
        config.retry.baseDelayMs * Math.pow(config.retry.backoffMultiplier, job.attempts - 1),
        config.retry.maxDelayMs
      );

      logger.info("Job failed, scheduling retry", {
        jobId: job.id,
        chapterId: job.chapterId,
        triggerType: job.triggerType,
        attempt: job.attempts,
        maxAttempts: job.maxAttempts,
        delaySeconds: Math.floor(delayMs / 1000),
        error: result.error,
      });

      // For validation jobs, update status to show retry
      if (job.triggerType === "VALIDATION") {
        try {
          await prisma.bniCredential.update({
            where: { chapterId: job.chapterId },
            data: {
              validationStatus: `RETRYING_${job.attempts + 1}`, // e.g., "RETRYING_2"
              validationError: result.error || "Validation failed, retrying...",
            },
          });

          logger.info("Updated credential with retry status", {
            chapterId: job.chapterId,
            attempt: job.attempts + 1,
          });
        } catch (error) {
          logger.warn("Failed to update credential retry status", {
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }

      await rescheduleJob(job.id, delayMs, result.error);
    } else {
      // Max retries exceeded
      logger.error("Job failed after max retries", {
        jobId: job.id,
        chapterId: job.chapterId,
        triggerType: job.triggerType,
        attempts: job.attempts,
        error: result.error,
      });

      // For validation jobs, update status to show final failure
      if (job.triggerType === "VALIDATION") {
        try {
          await prisma.bniCredential.update({
            where: { chapterId: job.chapterId },
            data: {
              validationStatus: "FAILED",
              isValidated: false,
              validationError: result.error || "Validation failed after multiple attempts",
            },
          });
        } catch (error) {
          logger.warn("Failed to update credential failure status", {
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }

      await completeJob(job.id, false, undefined, result.error);
    }
  }
}

function getCurrentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

interface SubmitResult {
  success: boolean;
  membersProcessed?: number;
  membersMatched?: number;
  unmatchedNames?: string[];
  error?: string;
}

/**
 * Submit scraped HTML content to the main app for processing
 */
async function submitToMainApp(
  jobId: string,
  reportType: BniReportType,
  htmlContent: string,
  reportMonth: string | null
): Promise<SubmitResult> {
  if (!config.api.workerApiKey) {
    return {
      success: false,
      error: "WORKER_API_KEY not configured",
    };
  }

  try {
    const response = await fetch(
      `${config.api.baseUrl}/api/internal/bni-fetch/submit`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": config.api.workerApiKey,
        },
        body: JSON.stringify({
          jobId,
          reportType,
          htmlContent,
          reportMonth: reportMonth || getCurrentMonth(),
          workerId: config.workerId,
        }),
      }
    );

    if (!response.ok) {
      const error = await response.text();
      return {
        success: false,
        error: `HTTP ${response.status}: ${error}`,
      };
    }

    const result = await response.json() as {
      success: boolean;
      membersProcessed?: number;
      membersMatched?: number;
      unmatchedNames?: string[];
      errors?: string[];
    };
    return {
      success: result.success,
      membersProcessed: result.membersProcessed,
      membersMatched: result.membersMatched,
      unmatchedNames: result.unmatchedNames,
      error: result.errors?.join("; "),
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return {
      success: false,
      error: `Failed to submit: ${errorMessage}`,
    };
  }
}

interface ProfileSubmitResult {
  success: boolean;
  updated?: number;
  notFound?: number;
  error?: string;
}

/**
 * Submit profile data (Chapter Roster + Member Training) to the main app
 * Both reports are sent together for merged processing
 */
async function submitProfileData(
  jobId: string,
  chapterId: string,
  rosterHtml?: string,
  trainingHtml?: string
): Promise<ProfileSubmitResult> {
  if (!config.api.workerApiKey) {
    return { success: false, error: "WORKER_API_KEY not configured" };
  }

  try {
    const response = await fetch(
      `${config.api.baseUrl}/api/internal/bni-fetch/submit-profile`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": config.api.workerApiKey,
        },
        body: JSON.stringify({
          jobId,
          chapterId,
          rosterHtml,
          trainingHtml,
          workerId: config.workerId,
        }),
      }
    );

    if (!response.ok) {
      const error = await response.text();
      return { success: false, error: `HTTP ${response.status}: ${error}` };
    }

    const result = await response.json() as {
      success: boolean;
      updated?: number;
      notFound?: number;
      notFoundNames?: string[];
    };

    return {
      success: result.success,
      updated: result.updated,
      notFound: result.notFound,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return { success: false, error: `Failed to submit profile data: ${errorMessage}` };
  }
}
