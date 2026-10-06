import { prisma } from "../db/prisma";
import { config } from "../config";
import { logger } from "../utils/logger";
import { BniFetchJob, BniFetchJobStatus, Prisma } from "@prisma/client";
import type { ClaimGate } from "./rt-lock";

export interface ClaimedJob extends BniFetchJob {
  chapter: {
    id: string;
    name: string;
    timezone: string;
    meetingDay: string;
    // Cutoff config carried alongside the claimed job so the R&T lock claim
    // filter can decide which report types the job may still fetch inside the
    // chapter's lock window. Defaults at the DB layer (`-1` / `"21:30"`)
    // preserve pre-R14 behavior for un-configured chapters.
    slipCutoffDayOffset: number;
    slipCutoffTimeOfDay: string;
  };
  /**
   * In-memory only, never persisted. Set by the R&T lock claim filter (applyRtLockToClaimedJob) when
   * this attempt was claimed inside the chapter's lock window with no effective lock yet and fetches
   * Slips Audit: the meeting ("YYYY-MM-DD") Slips Audit must be read for strictly. A job that also
   * imports PALMS can then be promoted to the lock when it completes (see completeJobWithPromotion).
   */
  rtLockTarget?: string | null;
}

/**
 * Atomically claim the next runnable job.
 *
 * `gate` is the R&T lock quiet period (see rt-lock.ts). With "RT_LOCK_ONLY" the
 * candidate SELECT only considers RT_LOCK jobs, so every other job is simply
 * never selected: it is not locked, not updated and, above all, its `attempts`
 * are not incremented (the old post-claim reschedule burned one of three
 * attempts per hold).
 *
 * What a job may still fetch AFTER the lock is decided right after the claim, by
 * applyRtLockToClaimedJob (rt-lock.ts): PALMS and SLIPS_AUDIT are dropped from any job other than
 * the lock itself until the meeting day ends.
 */
export async function claimNextJob(gate: ClaimGate = "ALL"): Promise<ClaimedJob | null> {
  const workerId = config.workerId;
  const lockTimeout = config.lockTimeoutMs;
  const gateFilter =
    gate === "RT_LOCK_ONLY" ? Prisma.sql`AND "triggerType" = 'RT_LOCK'` : Prisma.empty;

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
          ${gateFilter}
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
        triggerType: job.triggerType,
        attempt: job.attempts,
        gate,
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

/**
 * `db` is the Prisma client or a transaction client: the R&T lock promotion completes the job inside
 * the transaction that holds the lock's advisory lock.
 */
export async function completeJob(
  jobId: string,
  success: boolean,
  resultData?: Prisma.InputJsonValue,
  error?: string,
  db: Pick<Prisma.TransactionClient, "bniFetchJob"> = prisma
): Promise<void> {
  const status: BniFetchJobStatus = success ? "COMPLETED" : "FAILED";

  await db.bniFetchJob.update({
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
