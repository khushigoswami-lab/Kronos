import { prisma } from "../db/prisma";
import { config } from "../config";
import { logger } from "../utils/logger";
import { BniFetchJob, BniFetchJobStatus, Prisma } from "@prisma/client";
import type { ClaimGate } from "./rt-lock";

export interface ClaimedJob extends BniFetchJob {
  /** Captured by UPDATE RETURNING, never reconstructed from a later row read. */
  readonly claim: ClaimIdentity;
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
   * Slips Audit: the meeting ("YYYY-MM-DD") Slips Audit must be read for strictly. Such a job can then
   * be promoted to the lock when it completes (see completeJobWithPromotion).
   */
  rtLockTarget?: string | null;
}

export interface ClaimIdentity {
  readonly id: string;
  readonly lockedBy: string;
  readonly lockedAtMs: number;
  readonly attempts: number;
}

export class LostClaimError extends Error {
  constructor(jobId: string) {
    super(`Claim lost or expired for job ${jobId}`);
    this.name = "LostClaimError";
  }
}

function claimPredicate(claim: ClaimIdentity): Prisma.Sql {
  return Prisma.sql`"id" = ${claim.id} AND "status" = 'PROCESSING'::"BniFetchJobStatus"
    AND "lockedBy" = ${claim.lockedBy} AND "lockedAt" = ${new Date(claim.lockedAtMs)}
    AND "attempts" = ${claim.attempts}
    AND "lockedAt" > clock_timestamp() - (${config.lockTimeoutMs} * INTERVAL '1 millisecond')`;
}

export type ClaimUpdate = Partial<Pick<BniFetchJob,
  "status" | "completedAt" | "lastError" | "lockedAt" | "lockedBy" | "reportTypes" | "attempts" | "scheduledFor"
>> & { resultData?: Prisma.InputJsonValue | null };

/** The callback runs after row-lock acquisition and claim validation. Its writes
 * must use tx, so a failed final freshness CAS rolls everything back. */
export async function withClaimedJob(
  job: ClaimedJob,
  build: (current: BniFetchJob, tx: Prisma.TransactionClient) => ClaimUpdate | Promise<ClaimUpdate>,
  db?: Prisma.TransactionClient,
): Promise<void> {
  const claim = job.claim;
  if (!claim || claim.id !== job.id || !claim.lockedBy || !Number.isFinite(claim.lockedAtMs)
    || !Number.isInteger(claim.attempts) || claim.attempts < 1
    || !Number.isFinite(config.lockTimeoutMs) || config.lockTimeoutMs <= 0) throw new LostClaimError(job.id);
  const run = async (tx: Prisma.TransactionClient) => {
    const rows = await tx.$queryRaw<BniFetchJob[]>`SELECT * FROM "BniFetchJob" WHERE "id" = ${claim.id} FOR UPDATE`;
    // A separate statement checks the DB clock AFTER a possible row-lock wait.
    const valid = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT "id" FROM "BniFetchJob" WHERE ${claimPredicate(claim)}`);
    if (!rows[0] || valid.length !== 1) throw new LostClaimError(claim.id);
    const data = await build(rows[0], tx);
    const fields: Prisma.Sql[] = [];
    if (data.status !== undefined) fields.push(Prisma.sql`"status" = ${data.status}::"BniFetchJobStatus"`);
    if (data.resultData !== undefined) fields.push(Prisma.sql`"resultData" = ${JSON.stringify(data.resultData)}::jsonb`);
    if (data.completedAt !== undefined) fields.push(Prisma.sql`"completedAt" = ${data.completedAt}`);
    if (data.lastError !== undefined) fields.push(Prisma.sql`"lastError" = ${data.lastError}`);
    if (data.lockedAt !== undefined) fields.push(Prisma.sql`"lockedAt" = ${data.lockedAt}`);
    if (data.lockedBy !== undefined) fields.push(Prisma.sql`"lockedBy" = ${data.lockedBy}`);
    if (data.reportTypes !== undefined) fields.push(Prisma.sql`"reportTypes" = ${data.reportTypes}::"BniReportType"[]`);
    if (data.attempts !== undefined) fields.push(Prisma.sql`"attempts" = ${data.attempts}`);
    if (data.scheduledFor !== undefined) fields.push(Prisma.sql`"scheduledFor" = ${data.scheduledFor}`);
    fields.push(Prisma.sql`"updatedAt" = clock_timestamp()`);
    // Freshness belongs to the actual mutation too, not only the earlier read.
    const updated = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
      UPDATE "BniFetchJob" SET ${Prisma.join(fields)} WHERE ${claimPredicate(claim)} RETURNING "id"`);
    if (updated.length !== 1) throw new LostClaimError(claim.id);
  };
  if (db) await run(db);
  else await prisma.$transaction(run);
}

export type ResultDataBuilder = (
  persisted: BniFetchJob["resultData"], tx: Prisma.TransactionClient,
) => Prisma.InputJsonValue | undefined | Promise<Prisma.InputJsonValue | undefined>;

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
    const result = await prisma.$queryRaw<Pick<BniFetchJob, "id" | "lockedBy" | "lockedAt" | "attempts">[]>`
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
      RETURNING "id", "lockedBy", "lockedAt", "attempts"
    `;

    if (!result || result.length === 0) {
      return null;
    }

    const captured = result[0];
    if (!captured.lockedBy || !captured.lockedAt) return null;
    const claim: ClaimIdentity = Object.freeze({ id: captured.id, lockedBy: captured.lockedBy,
      lockedAtMs: captured.lockedAt.getTime(), attempts: captured.attempts });
    // Hydration supplies relations, never an attempt identity.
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

    if (!job || job.status !== "PROCESSING" || job.lockedBy !== claim.lockedBy
      || job.lockedAt?.getTime() !== claim.lockedAtMs || job.attempts !== claim.attempts) return null;
    const claimed = Object.defineProperty(job, "claim", { value: claim, enumerable: true, writable: false }) as ClaimedJob;
    // Check DB-clock freshness and tuple again after delayed hydration.
    await withClaimedJob(claimed, () => ({}));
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

    return claimed;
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
  job: ClaimedJob,
  success: boolean,
  buildResultData?: ResultDataBuilder,
  error?: string,
  db?: Prisma.TransactionClient,
): Promise<void> {
  const status: BniFetchJobStatus = success ? "COMPLETED" : "FAILED";

  await withClaimedJob(job, async (current, tx) => ({
    status,
    completedAt: new Date(),
    resultData: buildResultData ? (await buildResultData(current.resultData, tx)) ?? null : undefined,
    lastError: error || null,
    lockedAt: null,
    lockedBy: null,
  }), db);

  logger.info("Job completed", { jobId: job.id, success, status });
}

export async function rescheduleJob(
  job: ClaimedJob,
  delayMs: number,
  lastError?: string,
  onTransition?: (tx: Prisma.TransactionClient) => Promise<void>,
): Promise<void> {
  const scheduledFor = new Date(Date.now() + delayMs);

  await withClaimedJob(job, async (_current, tx) => {
    await onTransition?.(tx);
    return {
      status: "PENDING",
      scheduledFor,
      lastError: lastError || null,
      lockedAt: null,
      lockedBy: null,
    };
  });

  logger.info("Job rescheduled", { jobId: job.id, scheduledFor: scheduledFor.toISOString() });
}

export async function releaseStaleJobs(): Promise<number> {
  const lockTimeout = config.lockTimeoutMs;
  if (!Number.isFinite(lockTimeout) || lockTimeout <= 0) throw new Error("Invalid claim lease timeout");
  // Housekeeping has no attempt snapshot. Its authority is the current row's
  // expiry, evaluated atomically using the same DB clock as attempt transitions.
  // Retain the inherited three-attempt release policy.
  await prisma.$queryRaw<{ id: string }[]>`
    UPDATE "BniFetchJob"
    SET "status" = 'FAILED'::"BniFetchJobStatus",
      "lastError" = 'Job failed: exceeded maximum attempts after lock timeout',
      "lockedAt" = NULL, "lockedBy" = NULL, "updatedAt" = clock_timestamp()
    WHERE "status" = 'PROCESSING'::"BniFetchJobStatus" AND "attempts" >= 3
      AND "lockedAt" <= clock_timestamp() - (${lockTimeout} * INTERVAL '1 millisecond')
    RETURNING "id"
  `;
  const released = await prisma.$queryRaw<{ id: string }[]>`
    UPDATE "BniFetchJob"
    SET "status" = 'PENDING'::"BniFetchJobStatus",
      "lockedAt" = NULL, "lockedBy" = NULL, "updatedAt" = clock_timestamp()
    WHERE "status" = 'PROCESSING'::"BniFetchJobStatus" AND "attempts" < 3
      AND "lockedAt" <= clock_timestamp() - (${lockTimeout} * INTERVAL '1 millisecond')
    RETURNING "id"
  `;
  if (released.length > 0) logger.warn("Released stale jobs", { count: released.length });
  return released.length;
}
