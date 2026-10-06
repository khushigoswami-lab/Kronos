import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { EXCLUDE_RT_LOCK_JOBS } from "@/lib/bni-automation/supersede-fetch-jobs";

/** Align with manual-fetch active window — UI must not spin for half an hour. */
export const BNI_FETCH_STALE_MS = 15 * 60 * 1000;
/** PROCESSING without a fresh lock is almost certainly a dead worker. */
export const BNI_FETCH_STALE_LOCK_MS = 10 * 60 * 1000;

/**
 * Mark stuck PENDING/PROCESSING jobs FAILED so banners/status cards
 * cannot sit on "In Progress" indefinitely.
 *
 * The R&T lock job is exempt: the worker owns it, it must still run at the slip
 * cutoff even if it looks old, and the worker's releaseStaleJobs() recovers it.
 */
export async function failStaleChapterFetchJobs(chapterId: string): Promise<number> {
  const staleCreatedBefore = new Date(Date.now() - BNI_FETCH_STALE_MS);
  const staleLockBefore = new Date(Date.now() - BNI_FETCH_STALE_LOCK_MS);

  const result = await prisma.bniFetchJob.updateMany({
    where: {
      chapterId,
      ...EXCLUDE_RT_LOCK_JOBS,
      OR: [
        {
          status: { in: ["PENDING", "PROCESSING"] },
          attempts: { gte: 3 },
        },
        {
          status: { in: ["PENDING", "PROCESSING"] },
          createdAt: { lt: staleCreatedBefore },
        },
        {
          status: "PROCESSING",
          lockedAt: null,
        },
        {
          status: "PROCESSING",
          lockedAt: { lt: staleLockBefore },
        },
        {
          status: "PENDING",
          attempts: { gte: 2 },
          lastError: { not: null },
          updatedAt: { lt: new Date(Date.now() - 5 * 60 * 1000) },
        },
      ],
    },
    data: {
      status: "FAILED",
      lastError: "Timed out or worker lost the job — please retry fetch",
      lockedAt: null,
      lockedBy: null,
      completedAt: new Date(),
    },
  });

  return result.count;
}

/** Genuine in-flight job window used when deciding whether UI shows progress. */
export function activeFetchJobWhere(chapterId: string): Prisma.BniFetchJobWhereInput {
  const freshAfter = new Date(Date.now() - BNI_FETCH_STALE_MS);
  return {
    chapterId,
    status: { in: ["PENDING", "PROCESSING"] },
    attempts: { lt: 3 },
    createdAt: { gte: freshAfter },
  };
}
