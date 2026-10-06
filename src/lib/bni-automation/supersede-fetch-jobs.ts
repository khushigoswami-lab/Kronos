/**
 * Job-cleanup helpers shared by the app and the operator script
 * `scripts/queue-bni-chapter-fetch.ts`.
 *
 * The R&T lock job (triggerType RT_LOCK) is created and owned by the worker. It must
 * run at the chapter's slip cutoff whatever else is queued or "stale", so no generic
 * cleanup may fail it. The worker's own releaseStaleJobs() still recovers a lock job
 * whose worker died.
 *
 * Kept dependency-free (type import only) so a ts-node script can import it.
 */
import type { Prisma } from "@prisma/client";

export const RT_LOCK_TRIGGER_TYPE = "RT_LOCK";

/** A where-fragment that excludes the R&T lock job. Spread it into any cleanup `where`. */
export const EXCLUDE_RT_LOCK_JOBS = {
  triggerType: { not: RT_LOCK_TRIGGER_TYPE },
} as const satisfies Prisma.BniFetchJobWhereInput;

/** The slice of a Prisma client the helper needs; keeps it testable without a database. */
export interface FetchJobUpdateClient {
  bniFetchJob: {
    updateMany(args: {
      where: Prisma.BniFetchJobWhereInput;
      data: Prisma.BniFetchJobUpdateManyMutationInput;
    }): Promise<{ count: number }>;
  };
}

/**
 * Marks the chapter's PENDING/PROCESSING jobs FAILED so a freshly queued fetch is not
 * blocked behind them. Never touches the R&T lock job. Returns how many jobs it failed.
 */
export async function supersedeActiveChapterFetchJobs(
  db: FetchJobUpdateClient,
  chapterId: string,
  chapterSlug: string,
): Promise<number> {
  const result = await db.bniFetchJob.updateMany({
    where: {
      chapterId,
      status: { in: ["PENDING", "PROCESSING"] },
      ...EXCLUDE_RT_LOCK_JOBS,
    },
    data: {
      status: "FAILED",
      lastError: `Superseded by queue-bni-chapter-fetch for ${chapterSlug}`,
      completedAt: new Date(),
      lockedAt: null,
      lockedBy: null,
    },
  });
  return result.count;
}
