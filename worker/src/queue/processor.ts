import { prisma } from "../db/prisma";
import { config } from "../config";
import { logger } from "../utils/logger";
import { ClaimedJob, completeJob, rescheduleJob } from "./poller";
import { BrowserManager } from "../browser/manager";
import { loginToBniConnect, LoginResult } from "../browser/bni-login";
import { downloadReport, DownloadResult } from "../browser/report-download";
import { decryptCredentials } from "../crypto/credentials";
import { BniReportType, MeetingDay, Prisma } from "@prisma/client";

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

    // Get browser page
    const page = await browserManager.getPage();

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

    // If this is a validation-only job, complete immediately
    if (job.triggerType === "VALIDATION") {
      logger.info("Validation-only job completed successfully", { jobId: job.id });
      return {
        success: true,
        results,
      };
    }

    // Sort report types in optimal order: SPONSOR (fastest) → SLIPS_AUDIT → PALMS (slowest)
    const reportTypeOrder: Record<BniReportType, number> = {
      SPONSOR: 1,
      SLIPS_AUDIT: 2,
      PALMS: 3,
    };
    const sortedReportTypes = [...job.reportTypes].sort(
      (a, b) => reportTypeOrder[a] - reportTypeOrder[b]
    );

    logger.info("Fetching reports in optimized order", {
      jobId: job.id,
      order: sortedReportTypes,
    });

    // Download each report type
    for (const reportType of sortedReportTypes) {
      const startTime = Date.now();

      logger.info("Downloading report", {
        jobId: job.id,
        reportType,
        chapterId: job.chapterId,
      });

      try {
        // Pass chapter's meetingDay for Slips Audit report
        const chapterMeetingDay = job.chapter.meetingDay as MeetingDay;
        const downloadResult = await downloadReport(
          page,
          reportType,
          job.reportMonth,
          null, // meetingDate - let the function calculate from meetingDay
          chapterMeetingDay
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
          if (downloadResult.htmlContent) {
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

    return {
      success: overallSuccess,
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
  } else {
    // Check if we should retry
    if (job.attempts < job.maxAttempts) {
      // Calculate backoff delay
      const delayMs = Math.min(
        config.retry.baseDelayMs * Math.pow(config.retry.backoffMultiplier, job.attempts - 1),
        config.retry.maxDelayMs
      );

      await rescheduleJob(job.id, delayMs);
    } else {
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
