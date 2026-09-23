import { prisma } from "../db/prisma";
import { config } from "../config";
import { logger } from "../utils/logger";
import { BniFetchJob, BniFetchJobStatus, Prisma } from "@prisma/client";
import { isInCutoffWindow, type ChapterScheduleInfo } from "../utils/cutoff-window";
import { type MeetingDay, meetingDayToNumber } from "../utils/meeting-schedule";

export interface ClaimedJob extends BniFetchJob {
  chapter: {
    id: string;
    name: string;
    timezone: string;
    meetingDay: string;
    // R14 / MR-B — cutoff config carried alongside the claimed job so the
    // post-claim guard in index.ts can decide whether to run the job or
    // reschedule it past the cutoff window. Defaults at the DB layer
    // (`-1` / `"21:30"`) preserve pre-R14 behavior for un-configured chapters.
    slipCutoffDayOffset: number;
    slipCutoffTimeOfDay: string;
  };
}

export async function claimNextJob(): Promise<ClaimedJob | null> {
  const workerId = config.workerId;
  const lockTimeout = config.lockTimeoutMs;

  try {
    // Use raw query with FOR UPDATE SKIP LOCKED for proper job claiming
    const result = await prisma.$queryRaw<{ id: string }[]>`
      UPDATE "BniFetchJob"
      SET
        "lockedAt" = NOW(),
        "lockedBy" = ${workerId},
        "status" = 'PROCESSING'::"BniFetchJobStatus",
        "startedAt" = COALESCE("startedAt", NOW()),
        "attempts" = "attempts" + 1,
        "updatedAt" = NOW()
      WHERE id = (
        SELECT id FROM "BniFetchJob"
        WHERE
          "status" IN ('PENDING', 'FAILED')
          AND "scheduledFor" <= NOW()
          AND "attempts" < "maxAttempts"
          AND ("lockedAt" IS NULL OR "lockedAt" < NOW() - (${lockTimeout} * INTERVAL '1 millisecond'))
        ORDER BY "priority" DESC, "scheduledFor" ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      )
      RETURNING id
    `;

    if (!result || result.length === 0) {
      return null;
    }

    // Fetch the full job with relations
    const job = await prisma.bniFetchJob.findUnique({
      where: { id: result[0].id },
      include: {
        chapter: {
          select: {
            id: true,
            name: true,
            timezone: true,
            meetingDay: true,
            slipCutoffDayOffset: true,
            slipCutoffTimeOfDay: true,
          },
        },
      },
    });

    if (job) {
      logger.info("Job claimed", {
        jobId: job.id,
        chapterId: job.chapterId,
        reportTypes: job.reportTypes,
        attempt: job.attempts,
      });
    }

    return job as ClaimedJob | null;
  } catch (error) {
    logger.error("Error claiming job", {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

export async function completeJob(
  jobId: string,
  success: boolean,
  resultData?: Prisma.InputJsonValue,
  error?: string
): Promise<void> {
  const status: BniFetchJobStatus = success ? "COMPLETED" : "FAILED";

  await prisma.bniFetchJob.update({
    where: { id: jobId },
    data: {
      status,
      completedAt: new Date(),
      resultData: resultData ?? Prisma.JsonNull,
      lastError: error || null,
      lockedAt: null,
      lockedBy: null,
    },
  });

  logger.info("Job completed", { jobId, success, status });
}

export async function rescheduleJob(
  jobId: string,
  delayMs: number,
  lastError?: string
): Promise<void> {
  const scheduledFor = new Date(Date.now() + delayMs);

  await prisma.bniFetchJob.update({
    where: { id: jobId },
    data: {
      status: "PENDING",
      scheduledFor,
      lastError: lastError || null,
      lockedAt: null,
      lockedBy: null,
    },
  });

  logger.info("Job rescheduled", { jobId, scheduledFor: scheduledFor.toISOString() });
}

export async function releaseStaleJobs(): Promise<number> {
  const lockTimeout = config.lockTimeoutMs;
  const staleThreshold = new Date(Date.now() - lockTimeout);

  // 1. Mark jobs that exceeded maxAttempts as FAILED so they don't linger in PENDING
  await prisma.bniFetchJob.updateMany({
    where: {
      status: "PROCESSING",
      lockedAt: { lt: staleThreshold },
      attempts: { gte: 3 },
    },
    data: {
      status: "FAILED",
      lastError: "Job failed: exceeded maximum attempts after lock timeout",
      lockedAt: null,
      lockedBy: null,
    },
  });

  // 2. Return jobs with attempts < 3 back to PENDING for retry
  const result = await prisma.bniFetchJob.updateMany({
    where: {
      status: "PROCESSING",
      lockedAt: { lt: staleThreshold },
      attempts: { lt: 3 },
    },
    data: {
      status: "PENDING",
      lockedAt: null,
      lockedBy: null,
    },
  });

  if (result.count > 0) {
    logger.warn("Released stale jobs", { count: result.count });
  }

  return result.count;
}

// ---------------------------------------------------------------------------
// R14 / MR-B — post-cutoff guard for the main poll loop
// ---------------------------------------------------------------------------

/**
 * Action returned by `decideCutoffWindowAction` for a freshly claimed job.
 * - `"run"` — proceed with `processJob` as normal.
 * - `"reschedule"` — push the job past the cutoff window; caller should call
 *   `rescheduleJob(job.id, msUntilWindowEnd)` and skip processing.
 */
export type CutoffWindowAction = "run" | "reschedule";

/**
 * Decide whether a just-claimed job is allowed to run right now, given the
 * chapter's cutoff window.
 *
 * Pure function — no side effects, no DB calls. Caller (`index.ts`) is
 * responsible for any DB updates / logging triggered by the decision.
 *
 * Rules (in priority order):
 *  1. If `now` is OUTSIDE the chapter's cutoff window → `"run"`.
 *  2. If `now` is INSIDE the window and the job's `triggerType` is
 *     `"T1_EVENING_ANCHOR"` → `"run"` (the anchor is the guaranteed
 *     full-fetch and is always allowed to execute).
 *  3. If `now` is INSIDE the window and the job's `reportTypes` is exactly
 *     `["SLIPS_AUDIT"]` (length 1, only value SLIPS_AUDIT) → `"run"`.
 *  4. Otherwise → `"reschedule"`. This catches the race condition where a
 *     non-SLIPS_AUDIT job was queued BEFORE cutoff (e.g. PALMS at T-1 21:25)
 *     but only got polled INSIDE the cutoff window (e.g. T-1 21:35).
 */
export function decideCutoffWindowAction(now: Date, job: ClaimedJob): CutoffWindowAction {
  const chapter: ChapterScheduleInfo = {
    meetingDay: job.chapter.meetingDay as MeetingDay,
    timezone: job.chapter.timezone,
    slipCutoffDayOffset: job.chapter.slipCutoffDayOffset,
    slipCutoffTimeOfDay: job.chapter.slipCutoffTimeOfDay,
  };

  if (!isInCutoffWindow(now, chapter)) {
    return "run";
  }

  if (job.triggerType === "T1_EVENING_ANCHOR") {
    return "run";
  }

  // User-initiated, validation, and onboarding setup jobs must always run immediately
  if (
    job.triggerType === "VALIDATION" ||
    job.triggerType === "MANUAL" ||
    job.triggerType === "CONNECT_INITIAL_FETCH" ||
    job.triggerType === "CONNECT_BACKFILL"
  ) {
    return "run";
  }

  if (job.reportTypes.length === 1 && job.reportTypes[0] === "SLIPS_AUDIT") {
    return "run";
  }

  return "reschedule";
}

/**
 * Compute the UTC instant corresponding to "end of the chapter's meeting day
 * + 1 minute" in the chapter's local timezone.
 *
 * Used by the cutoff-window guard to push a non-SLIPS_AUDIT job to a moment
 * just after the window closes (window-end is meetingDay 23:59:59 chapter-tz).
 *
 * Implementation walks forward in 1-minute steps from `now` until the chapter
 * is no longer in the cutoff window, then adds a 60s buffer. Bounded to one
 * full week so the function always terminates. This deliberately re-uses the
 * `isInCutoffWindow` helper rather than re-implementing tz arithmetic.
 */
export function computeRescheduleAfterWindow(now: Date, chapter: ChapterScheduleInfo): Date {
  // Sanity guard — meetingDay must be one of the seven values.
  // If it's malformed we fall back to "1 hour from now" to avoid an infinite loop.
  try {
    meetingDayToNumber(chapter.meetingDay);
  } catch {
    return new Date(now.getTime() + 60 * 60 * 1000);
  }

  // Step forward in 1-minute increments until we leave the window.
  // The window is bounded by [cutoff_time, meetingDay 23:59:59] in chapter-tz,
  // so this loop terminates in at most ~24h*60 = 1440 iterations.
  // We cap at 1 week (10080 minutes) for paranoia about pathological configs.
  const MAX_STEPS = 7 * 24 * 60;
  const ONE_MINUTE_MS = 60 * 1000;
  let probe = new Date(now.getTime());
  for (let i = 0; i < MAX_STEPS; i++) {
    if (!isInCutoffWindow(probe, chapter)) {
      // Add a 60s buffer past the boundary so we don't land exactly on it.
      return new Date(probe.getTime() + ONE_MINUTE_MS);
    }
    probe = new Date(probe.getTime() + ONE_MINUTE_MS);
  }

  // Fallback — should never happen with valid config.
  return new Date(now.getTime() + 60 * 60 * 1000);
}
