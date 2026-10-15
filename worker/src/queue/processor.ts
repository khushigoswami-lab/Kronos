import { prisma } from "../db/prisma";
import { config } from "../config";
import { logger } from "../utils/logger";
import { ClaimedJob, completeJob, rescheduleJob } from "./poller";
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

    // Skip only report types whose *latest* history row succeeded.
    // Download often writes success:true before submit; a later submit failure
    // must not permanently skip that report on retry.
    //
    // R&T lock: a job reading under a lock target never carries a PALMS / SLIPS_AUDIT read over from
    // before the cutoff. Such a read (an attempt that began at 21:00 IST, say) would otherwise be
    // skipped as "already fetched" while its receipt still says success, and the job could be promoted
    // to the lock on data that predates 21:30 IST. Those reports are re-read after the cutoff.
    const historyRows = await prisma.bniFetchHistory.findMany({
      where: { jobId: job.id },
      orderBy: { createdAt: "desc" },
      select: { reportType: true, success: true, startedAt: true },
    });
    const latestByType = new Map<string, { success: boolean; startedAt: Date | null }>();
    for (const row of historyRows) {
      if (!latestByType.has(row.reportType)) {
        latestByType.set(row.reportType, { success: row.success, startedAt: row.startedAt ?? null });
      }
    }
    if (sortedReportTypes.includes("SPONSOR")) {
      // Download-success history predates submit and proves no import. Read the
      // persisted receipt, including response-loss commits; never fall back to
      // the stale claim snapshot or let later diagnostic history hide acceptance.
      const persisted = await prisma.bniFetchJob.findUnique({
        where: { id: job.id }, select: { resultData: true },
      });
      latestByType.delete("SPONSOR");
      if (hasSuccessfulSponsorImportReceipt(persisted?.resultData, job.chapterId)) {
        latestByType.set("SPONSOR", { success: true, startedAt: null });
      }
    }
    const completedReportTypes = new Set<BniReportType>();
    const priorReadStartedAt = new Map<BniReportType, Date>();
    const readBeforeCutoff: BniReportType[] = [];
    for (const [type, row] of latestByType) {
      if (!row.success) continue;
      const reportType = type as BniReportType;
      if (lockCycle && RT_LOCKED_TYPES.includes(reportType) && !readBeganAtOrAfter(row.startedAt, lockCycle.cutoffAt)) {
        readBeforeCutoff.push(reportType);
        continue;
      }
      completedReportTypes.add(reportType);
      if (row.startedAt) priorReadStartedAt.set(reportType, row.startedAt);
    }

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
          // meetingDate: null lets the function calculate it from meetingDay (non-strict); the
          // R&T lock passes its meeting so Slips Audit reads exactly that one (strict).
          reportType === "SLIPS_AUDIT" ? rtLockTarget : null,
          chapterMeetingDay,
          bniChapterName
        );
        results.set(reportType, downloadResult);

        // A failed extraction never enters the ordinary import branch. Preserve
        // its exact candidate through the authenticated diagnostic-only path.
        await submitRejectedSponsorDownload(downloadResult, (html, diagnosticOnly) =>
          submitToMainApp(job.id, "SPONSOR", html, job.reportMonth, diagnosticOnly));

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

          // R&T lock: persist which meeting Slips Audit read BEFORE submitting, so a retry that
          // skips the report as already fetched (or a submit whose response was lost) still has
          // the proof the lock needs.
          if (rtLockTarget && reportType === "SLIPS_AUDIT") {
            const stamp = slipsStampFromResults(new Map([[reportType, downloadResult]]));
            if (stamp) await persistRtLockSlipsStamp(job, stamp);
          }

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
        overallSuccess = false;
        logger.error("Profile data submit failed — failing job", {
          jobId: job.id,
          error: profileSubmitResult.error,
        });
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

/**
 * Merges the Slips Audit stamp into the persisted `rtLock` marker while this worker still owns the
 * claim. The worker is the only writer between claim and completion except the app's own submit
 * (which it awaits), and the app's receipt write spreads the previous resultData, so the stamp
 * survives. Never throws: a failed stamp makes the lock ineffective (visibly), it must not fail the job.
 */
async function persistRtLockSlipsStamp(job: ClaimedJob, stamp: RtLockSlipsStamp): Promise<void> {
  try {
    const row = await prisma.bniFetchJob.findUnique({ where: { id: job.id }, select: { resultData: true } });
    const base = row?.resultData ?? job.resultData;
    // A lock job already carries its rtLock marker. A promotion candidate does not: it gets a partial
    // marker (the stamp only, no meetingDate) that does not make the row a lock until it is promoted.
    const next =
      job.triggerType === RT_LOCK_TRIGGER ? withRtLockSlipsStamp(base, stamp) : withCandidateSlipsStamp(base, stamp);
    if (next === base) {
      logger.warn("RT lock Slips Audit stamp not persisted: the job has no rtLock marker", { jobId: job.id });
      return;
    }
    const updated = await prisma.bniFetchJob.updateMany({
      where: { id: job.id, lockedBy: config.workerId, status: "PROCESSING" },
      data: { resultData: next as Prisma.InputJsonValue },
    });
    if (updated.count === 0) {
      logger.warn("RT lock Slips Audit stamp not persisted: the job is no longer claimed by this worker", {
        jobId: job.id,
      });
    }
  } catch (error) {
    logger.warn("Could not persist the RT lock Slips Audit stamp", {
      jobId: job.id,
      error: error instanceof Error ? error.message : String(error),
    });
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
async function discardEarlierImportReceipts(job: ClaimedJob, types: BniReportType[]): Promise<void> {
  if (types.length === 0) return;
  const row = await prisma.bniFetchJob.findUnique({ where: { id: job.id }, select: { resultData: true } });
  const next = withoutSuccessfulReceipts(row?.resultData ?? job.resultData, types);
  if (!next) return;
  const updated = await prisma.bniFetchJob.updateMany({
    where: { id: job.id, lockedBy: config.workerId, status: "PROCESSING" },
    data: { resultData: next as Prisma.InputJsonValue },
  });
  if (updated.count === 0) {
    throw new Error("RT lock: the claim on this job was lost while discarding the import receipts of reports that are being re-read");
  }
  logger.warn("R&T lock: discarded the import receipts of earlier reads that are being re-read after the cutoff", {
    jobId: job.id,
    chapterId: job.chapterId,
    reportTypes: types,
  });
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
  if (result.success) {
    const resultData: Record<string, { success: boolean; fileSize: number | null; error: string | null }> = {};
    result.results.forEach((value, key) => {
      resultData[key] = {
        success: value.success,
        fileSize: value.fileBuffer?.length ?? null,
        error: value.error ?? null,
      };
    });

    if (job.triggerType !== RT_LOCK_TRIGGER && job.rtLockTarget) {
      // A promotion candidate (the claim filter found no effective lock for the meeting): the first
      // successful run containing SLIPS_AUDIT for that meeting becomes the lock. The same merge as
      // below, but inside the transaction that takes the lock's advisory lock.
      await completeJobWithPromotion(
        job,
        (persistedResultData) => mergeWorkerResultData(persistedResultData ?? job.resultData, resultData),
        result.results,
      );
    } else {
      // Routes persist replay receipts while this job is still claimed. Read the
      // final row before completion so this worker adds report outcomes without
      // overwriting receipt or command namespaces.
      const persisted = await prisma.bniFetchJob.findUnique({
        where: { id: job.id },
        select: { resultData: true },
      });
      let finalResultData = mergeWorkerResultData(persisted?.resultData ?? job.resultData, resultData);
      if (job.triggerType === RT_LOCK_TRIGGER) {
        finalResultData = stampRtLockProof(job, finalResultData, result.results);
      }
      await completeJob(job.id, true, finalResultData);
    }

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
  reportMonth: string | null,
  diagnosticOnly?: true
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
