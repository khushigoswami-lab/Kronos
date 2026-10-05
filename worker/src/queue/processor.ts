import { prisma } from "../db/prisma";
import { config } from "../config";
import { logger } from "../utils/logger";
import { ClaimedJob, completeJob, rescheduleJob } from "./poller";
import { BrowserManager } from "../browser/manager";
import { loginToBniConnect, isSessionValid, LoginResult } from "../browser/bni-login";
import { downloadReport, DownloadResult } from "../browser/report-download";
import { decryptCredentials } from "../crypto/credentials";
import { resolveBniConnectChapterName } from "../bni-connect-chapter-name";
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

    // Skip only report types whose *latest* history row succeeded.
    // Download often writes success:true before submit; a later submit failure
    // must not permanently skip that report on retry.
    const historyRows = await prisma.bniFetchHistory.findMany({
      where: { jobId: job.id },
      orderBy: { createdAt: "desc" },
      select: { reportType: true, success: true },
    });
    const latestSuccessByType = new Map<string, boolean>();
    for (const row of historyRows) {
      if (!latestSuccessByType.has(row.reportType)) {
        latestSuccessByType.set(row.reportType, row.success);
      }
    }
    const completedReportTypes = new Set(
      [...latestSuccessByType.entries()]
        .filter(([, ok]) => ok)
        .map(([reportType]) => reportType as BniReportType)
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
        }

        // Pass chapter's meetingDay for Slips Audit report
        const chapterMeetingDay = job.chapter.meetingDay as MeetingDay;
        const bniChapterName = resolveBniConnectChapterName(
          job.chapter.name,
          credential.bniConnectChapterName
        );
        const downloadResult = await downloadReport(
          page,
          reportType,
          job.reportMonth,
          null, // meetingDate - let the function calculate from meetingDay
          chapterMeetingDay,
          bniChapterName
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
              overallSuccess = false;
              results.set(reportType, {
                ...downloadResult,
                success: false,
                error: submitResult.error,
              });

              await prisma.bniFetchHistory.create({
                data: {
                  chapterId: job.chapterId,
                  jobId: job.id,
                  reportType,
                  reportMonth: job.reportMonth || getCurrentMonth(),
                  success: false,
                  errorMessage: submitResult.error,
                  fileSize: downloadResult.fileBuffer?.length,
                  startedAt: new Date(startTime),
                  completedAt: new Date(),
                  durationMs: Date.now() - startTime,
                },
              });

              logger.error("Main app rejected report submit — failing job (will not treat as success)", {
                jobId: job.id,
                reportType,
                error: submitResult.error,
              });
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

    // Only freshly downloaded HTML may be submitted. Retried reports with a
    // latest successful history row use the "(already fetched)" placeholder.
    const fetchedProfileReports = new Set(remainingReportTypes);
    const rosterHtml =
      fetchedProfileReports.has("CHAPTER_ROSTER") && rosterResult?.success
        ? rosterResult.htmlContent
        : undefined;
    const trainingHtml =
      fetchedProfileReports.has("MEMBER_TRAINING") && trainingResult?.success
        ? trainingResult.htmlContent
        : undefined;

    if (rosterHtml || trainingHtml) {
      logger.info("Submitting profile data to main app", {
        jobId: job.id,
        hasRoster: !!rosterHtml,
        hasTraining: !!trainingHtml,
      });

      const submitStartTime = Date.now();
      const profileSubmitResult = await submitProfileData(
        job.id,
        job.chapterId,
        rosterHtml,
        trainingHtml
      );

      if (!profileSubmitResult.success) {
        overallSuccess = false;
        const errorMessage = profileSubmitResult.error || "Profile data submit failed";
        logger.error("Profile data submit failed — failing job", {
          jobId: job.id,
          error: errorMessage,
        });

        const profileReportsSent: Array<{ reportType: BniReportType; result: DownloadResult }> = [];
        if (rosterHtml && rosterResult) {
          profileReportsSent.push({ reportType: "CHAPTER_ROSTER", result: rosterResult });
        }
        if (trainingHtml && trainingResult) {
          profileReportsSent.push({ reportType: "MEMBER_TRAINING", result: trainingResult });
        }

        for (const { reportType, result } of profileReportsSent) {
          results.set(reportType, {
            ...result,
            success: false,
            error: errorMessage,
          });

          await prisma.bniFetchHistory.create({
            data: {
              chapterId: job.chapterId,
              jobId: job.id,
              reportType,
              reportMonth: job.reportMonth || getCurrentMonth(),
              success: false,
              errorMessage,
              fileSize: result.fileBuffer?.length,
              startedAt: new Date(submitStartTime),
              completedAt: new Date(),
              durationMs: Date.now() - submitStartTime,
            },
          });
        }
      } else {
        logger.info("Profile data submitted successfully", {
          jobId: job.id,
          refreshed: profileSubmitResult.refreshed,
          skippedUnknown: profileSubmitResult.skippedUnknown,
          skippedAmbiguous: profileSubmitResult.skippedAmbiguous,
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

function mergeWorkerResultData(
  existing: unknown,
  outcomes: Record<string, { success: boolean; fileSize: number | null; error: string | null }>,
): Prisma.InputJsonValue {
  if (existing === null || existing === undefined) return outcomes as Prisma.InputJsonValue;
  if (typeof existing === "object" && !Array.isArray(existing)) {
    return { ...(existing as Record<string, unknown>), ...outcomes } as Prisma.InputJsonValue;
  }
  // Preserve anomalous legacy scalar resultData as data instead of silently
  // discarding it while adding the structured worker outcome.
  return { bniWorkerLegacyResultData: existing, ...outcomes } as Prisma.InputJsonValue;
}

function preserveWorkerResultData(existing: unknown): Prisma.InputJsonValue | undefined {
  if (existing === null || existing === undefined) return undefined;
  if (typeof existing === "object" && !Array.isArray(existing)) {
    return existing as Prisma.InputJsonValue;
  }
  return { bniWorkerLegacyResultData: existing } as Prisma.InputJsonValue;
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

    // Routes persist replay receipts while this job is still claimed. Read the
    // final row before completion so this worker adds report outcomes without
    // overwriting receipt or command namespaces.
    const persisted = await prisma.bniFetchJob.findUnique({
      where: { id: job.id },
      select: { resultData: true },
    });
    const finalResultData = mergeWorkerResultData(persisted?.resultData ?? job.resultData, resultData);
    await completeJob(job.id, true, finalResultData);

    // A successful validation records the connection result. Schedule activation
    // and initial synchronization are explicit operator commands.
    if (job.triggerType === "VALIDATION") {
      try {
        await prisma.bniCredential.update({
          where: { chapterId: job.chapterId },
          data: { validationStatus: "COMPLETED" },
        });

        logger.info("Credential validation completed; automation remains operator controlled", {
          chapterId: job.chapterId,
          jobId: job.id,
        });
      } catch (error) {
        logger.error("Failed to record credential validation completion", {
          chapterId: job.chapterId,
          jobId: job.id,
          error: error instanceof Error ? error.message : String(error),
        });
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

      const persisted = await prisma.bniFetchJob.findUnique({
        where: { id: job.id },
        select: { resultData: true },
      });
      await completeJob(
        job.id,
        false,
        preserveWorkerResultData(persisted?.resultData ?? job.resultData),
        result.error,
      );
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
  refreshed?: number;
  skippedUnknown?: number;
  skippedAmbiguous?: number;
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
      refreshed?: number;
      skippedUnknown?: number;
      skippedAmbiguous?: number;
      error?: string;
      errors?: string[];
    };

    return {
      success: result.success,
      refreshed: result.refreshed,
      skippedUnknown: result.skippedUnknown,
      skippedAmbiguous: result.skippedAmbiguous,
      error:
        result.error ||
        result.errors?.join("; ") ||
        (result.success ? undefined : "Profile submit returned unsuccessful"),
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return { success: false, error: `Failed to submit profile data: ${errorMessage}` };
  }
}
