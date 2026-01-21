import { prisma } from "../db/prisma";
import { config } from "../config";
import { logger } from "../utils/logger";
import { BniFetchJob, BniFetchJobStatus, Prisma } from "@prisma/client";

export interface ClaimedJob extends BniFetchJob {
  chapter: {
    id: string;
    name: string;
    timezone: string;
    meetingDay: string;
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
          AND ("lockedAt" IS NULL OR "lockedAt" < NOW() - INTERVAL '${lockTimeout} milliseconds')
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

export async function rescheduleJob(jobId: string, delayMs: number): Promise<void> {
  const scheduledFor = new Date(Date.now() + delayMs);

  await prisma.bniFetchJob.update({
    where: { id: jobId },
    data: {
      status: "PENDING",
      scheduledFor,
      lockedAt: null,
      lockedBy: null,
    },
  });

  logger.info("Job rescheduled", { jobId, scheduledFor: scheduledFor.toISOString() });
}

export async function releaseStaleJobs(): Promise<number> {
  const lockTimeout = config.lockTimeoutMs;
  const staleThreshold = new Date(Date.now() - lockTimeout);

  const result = await prisma.bniFetchJob.updateMany({
    where: {
      status: "PROCESSING",
      lockedAt: {
        lt: staleThreshold,
      },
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
