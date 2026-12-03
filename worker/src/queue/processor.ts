import { prisma } from "../db/prisma";
import { config } from "../config";
import { logger } from "../utils/logger";
import { ClaimedJob, completeJob, rescheduleJob, withClaimedJob, LostClaimError } from "./poller";
import {
  ALREADY_FETCHED,
  RT_LOCKED_TYPES,
  RT_LOCK_TRIGGER,
  completeJobWithPromotion,
  readBeganAtOrAfter,
  rtLockGaps,
  rtLockMeetingDateOf,
  slipsStampFromResults,
  withCandidateSlipsStamp,
  withRtLockSlipsStamp,
  withoutSuccessfulReceipts,
  type RtLockSlipsStamp,
} from "./rt-lock";
import { getRtLockCycleForMeeting, type RtLockChapter } from "../utils/rt-lock-time";
import { BrowserManager } from "../browser/manager";
import { loginToBniConnect, isSessionValid, LoginResult } from "../browser/bni-login";
import { downloadReport, DownloadResult } from "../browser/report-download";
import { decryptCredentials } from "../crypto/credentials";
import { submitRejectedSponsorDownload } from "./sponsor-failure";
import { resolveBniConnectChapterName } from "../bni-connect-chapter-name";
import { BniReportType, MeetingDay, Prisma } from "@prisma/client";


export interface ProcessResult {
  success: boolean;
  results: Map<BniReportType, DownloadResult>;
  error?: string;
}

/** Only the app's accepted Sponsor import receipt can carry Sponsor over a retry. */
function hasSuccessfulSponsorImportReceipt(resultData: unknown, chapterId: string): boolean {
  const record = (value: unknown): value is Record<string, unknown> =>
    value !== null && typeof value === "object" && !Array.isArray(value);
  if (!record(resultData) || !record(resultData.bniWorkerSubmissionReceipts)) return false;
  const receipt = resultData.bniWorkerSubmissionReceipts.SPONSOR;
  if (!record(receipt) || receipt.v !== 1 || typeof receipt.payloadHash !== "string" ||
    !/^[a-f0-9]{64}$/.test(receipt.payloadHash) || !record(receipt.result)) return false;
  const result = receipt.result;
  const response = result.response;
  const alert = result.alert;
  return result.success === true && result.recalculate === "SPONSOR" &&
    record(response) && response.success === true &&
    typeof response.sponsorsProcessed === "number" && Number.isSafeInteger(response.sponsorsProcessed) && response.sponsorsProcessed > 0 &&
    typeof response.membersUpdated === "number" && Number.isSafeInteger(response.membersUpdated) &&
    response.membersUpdated >= 0 && response.membersUpdated <= response.sponsorsProcessed &&
    record(alert) && alert.reportType === "SPONSOR" && alert.chapterId === chapterId;
}

/** PALMS/Slips scrape history, including history from older workers, is not import proof. */
function hasSuccessfulReportImportReceipt(resultData: unknown, chapterId: string, type: "PALMS" | "SLIPS_AUDIT"): boolean {
  const record = (value: unknown): value is Record<string, unknown> =>
    value !== null && typeof value === "object" && !Array.isArray(value);
  if (!record(resultData) || !record(resultData.bniWorkerSubmissionReceipts)) return false;
  const receipt = resultData.bniWorkerSubmissionReceipts[type];
  if (!record(receipt) || receipt.v !== 1 || typeof receipt.payloadHash !== "string" ||
    !/^[a-f0-9]{64}$/.test(receipt.payloadHash) || !record(receipt.result)) return false;
  const result = receipt.result;
  return result.success === true && result.recalculate === type &&
    record(result.response) && result.response.success === true &&
    record(result.alert) && result.alert.reportType === type && result.alert.chapterId === chapterId;
}

export async function processJob(
  job: ClaimedJob,
  browserManager: BrowserManager
): Promise<ProcessResult> {
  const results = new Map<BniReportType, DownloadResult>();
  const downloadHistoryIds = new Map<BniReportType, string>();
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
      const shouldInvalidate =
        job.triggerType === "VALIDATION" ||
        !credential.isValidated ||
        loginResult.failureKind !== "TRANSIENT";

      if (shouldInvalidate) {
        await prisma.bniCredential.update({
          where: { id: credential.id },
          data: {
            isValidated: false,
            validationError: loginResult.error || "Login failed",
          },
        });
      } else {
        logger.warn("Transient BNI login failure on validated credentials; preserving validation state", {
          chapterId: job.chapterId,
          jobId: job.id,
          error: loginResult.error,
        });
      }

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

    // R&T lock: read Slips Audit for exactly the meeting this lock was created for (strict mode:
    // no fallback to another meeting's Draft row, no silent success when the row is missing).
    // A job the claim filter marked as a promotion candidate (job.rtLockTarget: claimed inside the
    // lock window with no effective lock yet) reads strictly for that meeting too, so what it
    // imports is provably the meeting's own slips, never another meeting's Draft row.
    const rtLockTarget =
      job.triggerType === RT_LOCK_TRIGGER ? rtLockMeetingDateOf(job.resultData) : (job.rtLockTarget ?? null);
    if (job.triggerType === RT_LOCK_TRIGGER && !rtLockTarget) {
      logger.error("RT lock job has no valid meeting date; Slips Audit is read non-strictly and the job cannot become the lock", {
        jobId: job.id,
      });
    }
    // The lock's cutoff, for a job that reads under a lock target. It decides which earlier reads a
    // retry may carry over (below).
    const lockCycle = rtLockTarget ? getRtLockCycleForMeeting(rtLockTarget, job.chapter as RtLockChapter) : null;

    // Skip only report types whose latest history row completed successfully.
    // A scrape stays pending until submission (or its terminal no-HTML step)
    // finishes, so claim loss before submit cannot authorize a retry skip.
    //
    // R&T lock: a job reading under a lock target never carries a PALMS / SLIPS_AUDIT read over from
    // before the cutoff. Such a read (an attempt that began at 21:00 IST, say) would otherwise be
    // skipped as "already fetched" while its receipt still says success, and the job could be promoted
    // to the lock on data that predates 21:30 IST. Those reports are re-read after the cutoff.
    const { completedReportTypes, priorReadStartedAt, readBeforeCutoff } = await loadCompletedReports(job, lockCycle?.cutoffAt);

    // Filter out already-completed reports from sorted list
    const remainingReportTypes = sortedReportTypes.filter(
      (rt) => !completedReportTypes.has(rt)
    );

    if (lockCycle) {
      if (readBeforeCutoff.length > 0) {
        logger.warn("R&T lock: re-reading report types whose earlier read began before the cutoff", {
          jobId: job.id,
          chapterId: job.chapterId,
          meetingDate: rtLockTarget,
          cutoffAt: lockCycle.cutoffAt.toISOString(),
          reportTypes: readBeforeCutoff,
        });
      }
      // Every locked type read in this attempt is a fresh read: an import receipt left by an earlier
      // read of it is discarded first, so the receipt that counts as proof is this read's own.
      await discardEarlierImportReceipts(
        job,
        remainingReportTypes.filter((type) => RT_LOCKED_TYPES.includes(type)),
      );
    }

    if (completedReportTypes.size > 0) {
      logger.info("Skipping already-completed reports on retry", {
        jobId: job.id,
        completed: Array.from(completedReportTypes),
        remaining: remainingReportTypes,
      });

      // Add completed reports to results map. The placeholder says when the earlier read began, so
      // the R&T lock promotion can tell it is not a read from before the cutoff.
      for (const reportType of completedReportTypes) {
        results.set(reportType, {
          success: true,
          reportType,
          htmlContent: ALREADY_FETCHED,
          priorFetchStartedAt: priorReadStartedAt.get(reportType),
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
            await createAttemptHistory(job, {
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
          // meetingDate: null lets the function calculate it from meetingDay (non-strict); the
          // R&T lock passes its meeting so Slips Audit reads exactly that one (strict).
          reportType === "SLIPS_AUDIT" ? rtLockTarget : null,
          chapterMeetingDay,
          bniChapterName
        );
        results.set(reportType, downloadResult);

        // Failed extraction uses a separate bounded diagnostic receipt, never
        // an ordinary import receipt or successful retry-eligibility history.
        await submitRejectedSponsorDownload(downloadResult, (html, diagnosticOnly) =>
          submitToMainApp(job, "SPONSOR", html, job.reportMonth, diagnosticOnly, new Date(startTime)));

        // Bind this attempt to its own row, initially retryable. Publishing scrape
        // success here would let a reclaimed attempt skip an unsubmitted report.
        // This also covers interruption before combined profile submission.
        const downloadHistory = await createAttemptHistory(job, {
          data: {
            chapterId: job.chapterId,
            jobId: job.id,
            reportType,
            reportMonth: job.reportMonth || getCurrentMonth(),
            success: false,
            errorMessage: downloadResult.success ? "Report downloaded; awaiting processing completion" : downloadResult.error,
            fileSize: downloadResult.fileBuffer?.length,
            startedAt: new Date(startTime),
            completedAt: new Date(),
            durationMs: Date.now() - startTime,
          },
        });
        downloadHistoryIds.set(reportType, downloadHistory.id);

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

          // R&T lock: persist which meeting Slips Audit read BEFORE submitting, so a retry that
          // skips the report as already fetched (or a submit whose response was lost) still has
          // the proof the lock needs.
          if (reportType === "SLIPS_AUDIT" && (rtLockTarget || downloadResult.slipsOutcome === "MEETING_COMPLETE")) {
            const stamp = slipsStampFromResults(new Map([[reportType, downloadResult]]));
            const persisted = stamp ? await persistRtLockSlipsStamp(job, stamp) : false;
            if (!persisted) {
              throw new Error("Slips Audit meeting stamp was not persisted; retry required");
            }
          }

          // Submit scraped HTML to main app for processing
          // Profile reports (CHAPTER_ROSTER, MEMBER_TRAINING) are submitted together after the loop
          if (downloadResult.htmlContent && reportType !== "CHAPTER_ROSTER" && reportType !== "MEMBER_TRAINING") {
            const submitResult = await submitToMainApp(
              job,
              reportType,
              downloadResult.htmlContent,
              job.reportMonth,
              undefined,
              new Date(startTime)
            );

            if (!submitResult.success) {
              overallSuccess = false;
              const error = submitResult.error || "Main app rejected report submit";
              results.set(reportType, { ...downloadResult, success: false, error });
              // A successful scrape is not a successful import. Correct this row so a
              // retry downloads again even when the app rejected before writing history.
              await recordRejectedReportHistory(job, reportType, downloadHistory.id, error);
              logger.error("Main app rejected report submit — failing job (will not treat as success)", {
                jobId: job.id,
                reportType,
                error: submitResult.error,
              });
            } else {
              await recordAcceptedReportHistory(job, reportType, downloadHistory.id);
              logger.info("Submitted to main app successfully", {
                jobId: job.id,
                reportType,
                membersProcessed: submitResult.membersProcessed,
                membersMatched: submitResult.membersMatched,
              });
            }
          } else if (reportType === "SLIPS_AUDIT" && !downloadResult.htmlContent) {
            // Includes terminal MEETING_COMPLETE (after its meeting stamp above) and
            // non-strict NO_DRAFT when all BNI meetings are already Complete.
            await recordAcceptedReportHistory(job, reportType, downloadHistory.id);
          }
        }
      } catch (error) {
        if (error instanceof LostClaimError) throw error;
        const errorMessage = error instanceof Error ? error.message : String(error);
        results.set(reportType, {
          success: false,
          reportType,
          error: errorMessage,
        });
        overallSuccess = false;

        const historyId = downloadHistoryIds.get(reportType);
        if (historyId) {
          await recordRejectedReportHistory(job, reportType, historyId, errorMessage);
        } else {
          await createAttemptHistory(job, {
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
    }

    // Submit profile reports together (CHAPTER_ROSTER + MEMBER_TRAINING)
    const rosterResult = results.get("CHAPTER_ROSTER");
    const trainingResult = results.get("MEMBER_TRAINING");
    const profileReportTypes = (["CHAPTER_ROSTER", "MEMBER_TRAINING"] as const).filter((reportType) => {
      const result = results.get(reportType);
      return result?.success && result.htmlContent && result.htmlContent !== ALREADY_FETCHED;
    });
    const rosterHtml = profileReportTypes.includes("CHAPTER_ROSTER") ? rosterResult?.htmlContent : undefined;
    const trainingHtml = profileReportTypes.includes("MEMBER_TRAINING") ? trainingResult?.htmlContent : undefined;

    const requestedProfileTypes = (["CHAPTER_ROSTER", "MEMBER_TRAINING"] as const)
      .filter((reportType) => job.reportTypes.includes(reportType));
    // PROFILE_SYNC has one immutable canonical payload per job. Until all
    // requested profiles are available, none may become a partial acceptance.
    // Completed placeholders cannot fill a missing half: historical incomplete
    // acceptances stay unchanged and require separate disposition, not repair.
    const allProfilesCompleted = requestedProfileTypes.every((type) => completedReportTypes.has(type));
    const allProfilesDownloaded = requestedProfileTypes.every((type) => profileReportTypes.includes(type));
    if (!allProfilesCompleted && !allProfilesDownloaded) {
      overallSuccess = false;
      const error = "Profile submission deferred: all job-requested profile downloads must succeed with HTML together";
      for (const reportType of requestedProfileTypes) {
        const result = results.get(reportType);
        if (result?.success && result.htmlContent !== ALREADY_FETCHED) {
          results.set(reportType, { ...result, success: false, error });
          await recordRejectedReportHistory(job, reportType, downloadHistoryIds.get(reportType), error);
        }
      }
      logger.warn(error, { jobId: job.id, requestedProfileTypes, downloadedProfileTypes: profileReportTypes });
    } else if (profileReportTypes.length > 0) {
      logger.info("Submitting profile data to main app", {
        jobId: job.id,
        hasRoster: !!rosterHtml,
        hasTraining: !!trainingHtml,
      });

      const profileSubmitResult = await submitProfileData(
        job,
        job.chapterId,
        rosterHtml,
        trainingHtml
      );

      if (!profileSubmitResult.success) {
        overallSuccess = false;
        const error = profileSubmitResult.error || "Main app rejected profile data submit";
        for (const reportType of profileReportTypes) {
          results.set(reportType, { ...results.get(reportType), reportType, success: false, error });
          await recordRejectedReportHistory(job, reportType, downloadHistoryIds.get(reportType), error);
        }
        logger.error("Profile data submit failed — failing job", {
          jobId: job.id,
          error: profileSubmitResult.error,
        });
      } else {
        for (const reportType of profileReportTypes) {
          await recordAcceptedReportHistory(job, reportType, downloadHistoryIds.get(reportType));
        }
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
    if (error instanceof LostClaimError) throw error;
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

/** Every new history row can change retry selection. Serialize the append with
 * reclaim/import completion; a slow old download must not append over a newer
 * attempt. Both the history insert and final lease check share the transaction. */
async function createAttemptHistory(job: ClaimedJob, args: Pick<Prisma.BniFetchHistoryCreateArgs, "data">) {
  let history!: { id: string };
  await withClaimedJob(job, async (_row, tx) => {
    history = await tx.bniFetchHistory.create(args);
    return {};
  });
  return history;
}

/** Latest successful history is retry eligibility, with the existing R&T cutoff
 * rule. App profile acceptance is authoritative even if a later worker failure
 * row records response loss: re-submitting only half a combined canonical
 * payload would conflict with the durable PROFILE_SYNC receipt. */
export async function loadCompletedReports(job: ClaimedJob, cutoffAt?: Date) {
  const historyRows = await prisma.bniFetchHistory.findMany({
    where: { jobId: job.id },
    orderBy: { createdAt: "desc" },
    select: {
      reportType: true,
      success: true,
      startedAt: true,
      errorMessage: true,
      metadata: true,
      fileSize: true,
      recordsFound: true,
      importBatchId: true,
    },
  });
  const latestByType = new Map<string, { success: boolean; startedAt: Date | null }>();
  const successfulReadStartedAt = new Map<string, Date | null>();
  const acceptedProfiles = new Map<string, { success: boolean; startedAt: Date | null }>();
  const scrapeStartedAt = new Map<string, Date | null>();
  const importStartedAt = new Map<string, Date | null>();
  for (const row of historyRows) {
    const metadataObj = row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata) ? row.metadata : null;
    const isScrape = typeof row.fileSize === "number" || (row.recordsFound == null && row.importBatchId == null && (!metadataObj || !("workerId" in metadataObj)));
    const isAcceptedDownload = row.success || row.errorMessage === "Report downloaded; awaiting processing completion" || row.errorMessage === "Accepted response lost" || Boolean(row.errorMessage?.includes("Accepted response lost"));
    if (isScrape && isAcceptedDownload && !scrapeStartedAt.has(row.reportType)) {
      scrapeStartedAt.set(row.reportType, row.startedAt ?? null);
    }
    if (!isScrape && row.success && !importStartedAt.has(row.reportType)) {
      importStartedAt.set(row.reportType, row.startedAt ?? null);
    }
    if (row.success && !successfulReadStartedAt.has(row.reportType)) {
      successfulReadStartedAt.set(row.reportType, row.startedAt ?? null);
    }
    if (!latestByType.has(row.reportType)) {
      latestByType.set(row.reportType, { success: row.success, startedAt: row.startedAt ?? null });
    }
    // Only app-created acceptance histories carry this receipt field. Scrape
    // success and unrelated import history must retain their latest-row rules.
    if (row.success && (row.reportType === "CHAPTER_ROSTER" || row.reportType === "MEMBER_TRAINING")
      && metadataObj && Array.isArray((metadataObj as Record<string, unknown>).acceptedReportTypes)
      && ((metadataObj as Record<string, unknown>).acceptedReportTypes as string[]).includes(row.reportType)
      && !acceptedProfiles.has(row.reportType)) {
      acceptedProfiles.set(row.reportType, { success: true, startedAt: row.startedAt ?? null });
    }
  }
  for (const [type, acceptance] of acceptedProfiles) latestByType.set(type, acceptance);
  if (job.reportTypes.some(type => type === "SPONSOR" || RT_LOCKED_TYPES.includes(type))) {
    // Scrape/diagnostic history cannot prove import acceptance. Read the current
    // persisted receipt so committed response loss survives both later failure
    // history and the stale claimed-job snapshot. Failed receipts stay retryable.
    const persisted = await prisma.bniFetchJob.findUnique({
      where: { id: job.id }, select: { resultData: true },
    });
    latestByType.delete("SPONSOR");
    if (hasSuccessfulSponsorImportReceipt(persisted?.resultData, job.chapterId)) {
      latestByType.set("SPONSOR", { success: true, startedAt: null });
    }
    for (const type of ["PALMS", "SLIPS_AUDIT"] as const) {
      const latest = latestByType.get(type);
      latestByType.delete(type);
      const data = persisted?.resultData;
      const marker = data && typeof data === "object" && !Array.isArray(data) ? data.rtLock : null;
      const target = job.triggerType === RT_LOCK_TRIGGER ? rtLockMeetingDateOf(data) : job.rtLockTarget;
      const terminalSlips = type === "SLIPS_AUDIT" && latest?.success === true &&
        marker && typeof marker === "object" && !Array.isArray(marker) && marker.v === 1 &&
        marker.slipsOutcome === "MEETING_COMPLETE" && typeof marker.slipsMeetingDate === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(marker.slipsMeetingDate) &&
        (!target || marker.slipsMeetingDate === target);
      if (hasSuccessfulReportImportReceipt(data, job.chapterId, type) || terminalSlips) {
        // Cutoff proof must retain the accepted report's actual download-start
        // timestamp. Scrape history takes precedence; unknown provenance requires
        // a fresh read (startedAt: null).
        const actualDownloadStart = scrapeStartedAt.get(type) ?? importStartedAt.get(type) ?? null;
        latestByType.set(type, { success: true, startedAt: actualDownloadStart });
      }
    }
  }
  const completedReportTypes = new Set<BniReportType>();
  const priorReadStartedAt = new Map<BniReportType, Date>();
  const readBeforeCutoff: BniReportType[] = [];
  for (const [type, row] of latestByType) {
    if (!row.success) continue;
    const reportType = type as BniReportType;
    if (cutoffAt && RT_LOCKED_TYPES.includes(reportType) && !readBeganAtOrAfter(row.startedAt, cutoffAt)) {
      readBeforeCutoff.push(reportType);
      continue;
    }
    completedReportTypes.add(reportType);
    if (row.startedAt) priorReadStartedAt.set(reportType, row.startedAt);
  }

  return { completedReportTypes, priorReadStartedAt, readBeforeCutoff };
}

/**
 * Merges the Slips Audit stamp into the persisted `rtLock` marker while this worker still owns the
 * claim. The worker is the only writer between claim and completion except the app's own submit
 * (which it awaits), and the app's receipt write spreads the previous resultData, so the stamp
 * survives. Lost claims throw and stop processing. Ordinary errors return false;
 * every lock-target Slips outcome must remain retryable until this confirms the stamp.
 */
export async function persistRtLockSlipsStamp(job: ClaimedJob, stamp: RtLockSlipsStamp): Promise<boolean> {
  let stamped = false;
  try {
    await withClaimedJob(job, (row) => {
      const base = row.resultData;
      // A lock job already carries its rtLock marker. A promotion candidate does not: it gets a partial
      // marker (the stamp only, no meetingDate) that does not make the row a lock until it is promoted.
      const next =
        job.triggerType === RT_LOCK_TRIGGER ? withRtLockSlipsStamp(base, stamp) : withCandidateSlipsStamp(base, stamp);
      if (next === base) {
        logger.warn("RT lock Slips Audit stamp not persisted: the job has no rtLock marker", { jobId: job.id });
        return {};
      }
      stamped = true;
      return { resultData: next as Prisma.InputJsonValue };
    });
    return stamped;
  } catch (error) {
    if (error instanceof LostClaimError) throw error;
    logger.warn("Could not persist the RT lock Slips Audit stamp", {
      jobId: job.id,
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

/**
 * R&T lock: removes the SUCCESSFUL import receipts that an earlier read left for `types`, which this
 * attempt is about to read again after the cutoff. The receipt that then counts as proof (the shared
 * effective-lock predicate reads it) is the one this read's own submit writes. Without this the old
 * receipt would stay "success" next to a new payload: the app answers a different payload with a 409
 * ("already accepted with a different canonical payload"), and a retry that then skips the report as
 * already fetched would be promoted on the pre-cutoff import.
 *
 * Fails closed: if the claim is lost or the write fails this throws, the attempt fails and nothing is
 * downloaded or submitted. Only successful receipts go; one with `success: false` proves nothing.
 */
export async function discardEarlierImportReceipts(job: ClaimedJob, types: BniReportType[]): Promise<void> {
  if (types.length === 0) return;
  await withClaimedJob(job, (row) => {
    const next = withoutSuccessfulReceipts(row.resultData, types);
    return next ? { resultData: next as Prisma.InputJsonValue } : {};
  });
  logger.warn("R&T lock: discarded the import receipts of earlier reads that are being re-read after the cutoff", {
    jobId: job.id,
    chapterId: job.chapterId,
    reportTypes: types,
  });
}

/** Acceptance changes only the captured scrape row, never an app import or a
 * newer attempt's row. Failure leaves it pending; never append a late success. */
async function recordAcceptedReportHistory(
  job: ClaimedJob, reportType: BniReportType, historyId: string | undefined,
): Promise<void> {
  try {
    if (!historyId) throw new Error("Missing scrape history id");
    await prisma.bniFetchHistory.update({
      where: { id: historyId, jobId: job.id, chapterId: job.chapterId, reportType },
      data: { success: true, errorMessage: null },
    });
  } catch (error) {
    logger.warn("Could not finalize accepted scrape history; leaving it retryable", {
      jobId: job.id, reportType, error: error instanceof Error ? error.message : String(error),
    });
  }
}

/** Exact-own-row correction is safe to repeat even after reclaim. An append
 * would outrank newer import history, so the fallback needs current ownership
 * and the existing transaction/final freshness fence. */
export async function recordRejectedReportHistory(
  job: ClaimedJob, reportType: BniReportType, historyId: string | undefined, error: string,
): Promise<void> {
  try {
    if (!historyId) throw new Error("Missing scrape history id");
    await prisma.bniFetchHistory.update({
      where: { id: historyId, jobId: job.id, chapterId: job.chapterId, reportType },
      data: { success: false, errorMessage: error },
    });
  } catch (historyError) {
    logger.warn("Could not correct rejected history; recording failure", {
      jobId: job.id, reportType, error: historyError instanceof Error ? historyError.message : String(historyError),
    });
    await createAttemptHistory(job, { data: {
        chapterId: job.chapterId, jobId: job.id, reportType, reportMonth: job.reportMonth || getCurrentMonth(),
        success: false, errorMessage: error, completedAt: new Date(),
    } });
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

/**
 * R&T lock jobs only: records which meeting Slips Audit actually read
 * (`rtLock.slipsMeetingDate` / `slipsOutcome`). `isEffectiveRtLockRow` needs that stamp next to
 * the import receipts the app wrote in its own transaction; without it a fully successful lock job
 * would never count as the lock, the gate would reopen and a second lock job would re-import PALMS
 * and Slips Audit after the cutoff. A retry that skipped Slips Audit ("already fetched") has no
 * fresh stamp and keeps the one an earlier attempt persisted (see persistRtLockSlipsStamp).
 */
function stampRtLockProof(
  job: ClaimedJob,
  resultData: Prisma.InputJsonValue,
  results: ProcessResult["results"],
): Prisma.InputJsonValue {
  const meetingDate = rtLockMeetingDateOf(resultData);
  if (!meetingDate) {
    logger.error("RT lock job has no meeting marker; it cannot become the lock", { jobId: job.id });
    return resultData;
  }
  const stamp = slipsStampFromResults(results);
  const stamped = (stamp ? withRtLockSlipsStamp(resultData, stamp) : resultData) as Prisma.InputJsonValue;

  const gaps = rtLockGaps(stamped, meetingDate);
  if (gaps.length === 0) {
    logger.info("RT lock job completed and is an effective lock", { jobId: job.id, meetingDate });
  } else {
    logger.warn("RT lock job completed but is not an effective lock", { jobId: job.id, meetingDate, gaps });
  }
  return stamped;
}

export async function handleJobResult(
  job: ClaimedJob,
  result: ProcessResult
): Promise<void> {
  if (!job.claim) throw new LostClaimError(job.id);
  const attempt = job.claim.attempts;
  if (result.success) {
    const outcomes: Record<string, { success: boolean; fileSize: number | null; error: string | null }> = {};
    result.results.forEach((value, key) => {
      outcomes[key] = { success: value.success, fileSize: value.fileBuffer?.length ?? null, error: value.error ?? null };
    });
    // The merge and credential result share the row lock, claim fence and rollback.
    const build = async (persisted: ClaimedJob["resultData"], tx: Prisma.TransactionClient) => {
      let data = mergeWorkerResultData(persisted, outcomes);
      if (job.triggerType === RT_LOCK_TRIGGER) data = stampRtLockProof(job, data, result.results);
      if (job.triggerType === "VALIDATION") {
        await tx.bniCredential.update({ where: { chapterId: job.chapterId }, data: { validationStatus: "COMPLETED" } });
      }
      return data;
    };
    if (job.triggerType !== RT_LOCK_TRIGGER && job.rtLockTarget) {
      await completeJobWithPromotion(job, build, result.results);
    } else {
      await completeJob(job, true, build);
    }
    if (job.triggerType === "VALIDATION") {
      logger.info("Credential validation completed; automation remains operator controlled", {
        chapterId: job.chapterId, jobId: job.id,
      });
    }
    return;
  }

  if (attempt < job.maxAttempts) {
    const delayMs = Math.min(
      config.retry.baseDelayMs * Math.pow(config.retry.backoffMultiplier, attempt - 1),
      config.retry.maxDelayMs,
    );
    await rescheduleJob(job, delayMs, result.error, async (tx) => {
      if (job.triggerType === "VALIDATION") {
        await tx.bniCredential.update({
          where: { chapterId: job.chapterId },
          data: { validationStatus: `RETRYING_${attempt + 1}`, validationError: result.error || "Validation failed, retrying..." },
        });
      }
    });
    logger.info("Job failed, retry scheduled", {
      jobId: job.id, chapterId: job.chapterId, attempt, maxAttempts: job.maxAttempts,
      delaySeconds: Math.floor(delayMs / 1000), error: result.error,
    });
  } else {
    await completeJob(job, false, async (persisted, tx) => {
      if (job.triggerType === "VALIDATION") {
        await tx.bniCredential.update({
          where: { chapterId: job.chapterId },
          data: { validationStatus: "FAILED", isValidated: false, validationError: result.error || "Validation failed after multiple attempts" },
        });
      }
      return preserveWorkerResultData(persisted);
    }, result.error);
    logger.error("Job failed after max retries", { jobId: job.id, attempts: attempt, error: result.error });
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
  job: ClaimedJob,
  reportType: BniReportType,
  htmlContent: string,
  reportMonth: string | null,
  diagnosticOnly?: true,
  downloadStartedAt?: Date,
): Promise<SubmitResult> {
  if (!job.claim) throw new LostClaimError(job.id);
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
          jobId: job.id,
          reportType,
          htmlContent,
          reportMonth: reportMonth || getCurrentMonth(),
          workerId: job.claim.lockedBy,
          claim: job.claim,
          ...(downloadStartedAt ? { downloadStartedAt: downloadStartedAt.toISOString() } : {}),
          ...(diagnosticOnly ? { diagnosticOnly: true } : {}),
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
  job: ClaimedJob,
  chapterId: string,
  rosterHtml?: string,
  trainingHtml?: string
): Promise<ProfileSubmitResult> {
  if (!job.claim) throw new LostClaimError(job.id);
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
          jobId: job.id,
          chapterId,
          rosterHtml,
          trainingHtml,
          workerId: job.claim.lockedBy,
          claim: job.claim,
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
    };

    return {
      success: result.success,
      refreshed: result.refreshed,
      skippedUnknown: result.skippedUnknown,
      skippedAmbiguous: result.skippedAmbiguous,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return { success: false, error: `Failed to submit profile data: ${errorMessage}` };
  }
}
