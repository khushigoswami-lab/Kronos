/**
 * R&T lock — job creation, claim gate and idle-sleep clamp.
 *
 * Owner rule: on the day before the meeting a fetch ALWAYS runs at the chapter's
 * slip cutoff (Kronos: Tue 21:30 IST) and locks what goes into the R&T slides.
 *
 * How the worker guarantees it:
 *  - `ensureRtLockJobs` creates one `RT_LOCK` job per meeting the moment the
 *    chapter's own clock reaches the cutoff. It is independent of the schedule
 *    mode, of `nextScheduledAt`, of the `autoFetch*` flags and of the schedule's
 *    timezone, so the old failure modes (cron mode never fetching at 21:30,
 *    2-hour cadence landing at 23:42, UTC-vs-IST skew) cannot reach it.
 *  - `computeClaimGate` closes the queue to everything but RT_LOCK jobs from
 *    `cutoff - quiet` until the lock job reaches a final state. The filter is
 *    applied in the claim SELECT, so held jobs are never touched and keep their
 *    attempt count (defect #8).
 *  - `computeIdleSleepMs` clamps the idle sleep so the loop is awake at the cutoff.
 *
 * "Effective lock" is defined only by persisted proof (`isEffectiveRtLockRow`):
 * the import transaction's own receipts plus the Slips Audit stamp the completion
 * path writes (`rtLock.slipsMeetingDate`), never a mere COMPLETED status.
 *
 * SHIP GATE: this file only ORDERS the queue around the lock. It does not yet stop an
 * ordinary job from importing PALMS / SLIPS_AUDIT AFTER the lock (that is T3's claim-time
 * filter). T1 must not be merged or deployed without T3; see
 * docs/plans/2026-10-06-rt-lock-t1-t3-ship-gate.md and the "SHIP GATE" tests in
 * __tests__/rt-lock-simulation.test.ts.
 */

import type { BniReportType, Prisma } from "@prisma/client";
import type { DownloadResult, SlipsOutcome } from "../browser/report-download";
import { prisma } from "../db/prisma";
import { config } from "../config";
import { logger } from "../utils/logger";
import {
  getRtLockCycle,
  isInRtLockWindow,
  nextRtLockCutoff,
  quietStartAt,
  type RtLockChapter,
} from "../utils/rt-lock-time";

export const RT_LOCK_TRIGGER = "RT_LOCK";
/** What the lock job fetches. SPONSOR is not R&T data; VISITOR cannot be submitted. */
export const RT_LOCK_REPORT_TYPES: BniReportType[] = ["PALMS", "SLIPS_AUDIT"];
/** Report types frozen for a meeting once its lock is effective. */
export const RT_LOCKED_TYPES: BniReportType[] = ["PALMS", "SLIPS_AUDIT"];
export const RT_LOCK_PRIORITY = 1000;
/** At most the original lock job plus one replacement per meeting. */
export const RT_LOCK_MAX_ROWS_PER_MEETING = 2;
/** After a final failure, wait this long before creating the one replacement. */
export const RT_LOCK_RECREATE_AFTER_MS = 15 * 60_000;
/**
 * After the cutoff the queue stays closed for this long while no lock job exists yet. It covers a
 * failed creation (a transient database error right at the cutoff): without it the worker would
 * start the jobs that were held through the quiet period before the lock.
 */
export const RT_LOCK_CREATE_GRACE_MS = 5 * 60_000;
/** A lock row older than this no longer holds the queue closed. */
const RT_LOCK_GATE_LOOKBACK_MS = 6 * 60 * 60_000;
/** Never spin faster than this when clamping the idle sleep. */
const MIN_IDLE_SLEEP_MS = 250;

export type ClaimGate = "ALL" | "RT_LOCK_ONLY";

type Db = Pick<Prisma.TransactionClient, "bniFetchJob">;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// ---------------------------------------------------------------------------
// Effective lock
// ---------------------------------------------------------------------------

/**
 * True when `resultData` proves that the lock for `meetingDate` happened:
 *  (i)   `rtLock.meetingDate === meetingDate`;
 *  (ii)  the PALMS import receipt says `success: true`;
 *  (iii) Slips Audit was read for exactly this meeting (`rtLock.slipsMeetingDate`) and either
 *        its import receipt says `success: true` or BNI already marks the meeting Complete.
 * Identical on the app side (src/lib/bni-automation/rt-lock.ts); fixtures are shared.
 */
export function isEffectiveRtLockRow(resultData: unknown, meetingDate: string): boolean {
  return rtLockGaps(resultData, meetingDate).length === 0;
}

/**
 * Why `resultData` is NOT an effective lock for `meetingDate`: one human-readable entry per
 * missing piece of proof, empty when it is effective. `isEffectiveRtLockRow` is defined as
 * "no gaps", so the predicate and the explanation cannot drift apart.
 */
export function rtLockGaps(resultData: unknown, meetingDate: string): string[] {
  if (!isRecord(resultData) || !isRecord(resultData.rtLock) || resultData.rtLock.meetingDate !== meetingDate) {
    return ["no rtLock marker for this meeting"];
  }
  const receipts = isRecord(resultData.bniWorkerSubmissionReceipts) ? resultData.bniWorkerSubmissionReceipts : {};
  const imported = (type: string): boolean => {
    const receipt = receipts[type];
    return isRecord(receipt) && isRecord(receipt.result) && receipt.result.success === true;
  };
  const gaps: string[] = [];
  if (!imported("PALMS")) gaps.push("no successful PALMS import receipt");
  const slipsDate = resultData.rtLock.slipsMeetingDate;
  if (slipsDate !== meetingDate) {
    gaps.push(
      typeof slipsDate === "string"
        ? `Slips Audit was read for ${slipsDate}, not ${meetingDate}`
        : "Slips Audit meeting date was never recorded",
    );
  } else if (!imported("SLIPS_AUDIT") && resultData.rtLock.slipsOutcome !== "MEETING_COMPLETE") {
    gaps.push("no successful Slips Audit import receipt and the meeting is not marked Complete");
  }
  return gaps;
}

// ---------------------------------------------------------------------------
// Slips proof stamp (written by the production completion path)
// ---------------------------------------------------------------------------

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** What Slips Audit read, recorded on the job as `resultData.rtLock.{slipsMeetingDate,slipsOutcome}`. */
export interface RtLockSlipsStamp {
  slipsMeetingDate: string;
  slipsOutcome: SlipsOutcome;
}

/** The meeting date a job's `rtLock` marker was created for, or null if it has none. */
export function rtLockMeetingDateOf(resultData: unknown): string | null {
  if (!isRecord(resultData) || !isRecord(resultData.rtLock)) return null;
  const date = resultData.rtLock.meetingDate;
  return typeof date === "string" && YMD.test(date) ? date : null;
}

/**
 * The stamp for this attempt, taken from the Slips Audit download result; null when the step did
 * not read a meeting (failed, skipped as "already fetched" on a retry, or a non-strict download
 * that reported no date). A null result must never erase a stamp persisted by an earlier attempt.
 */
export function slipsStampFromResults(
  results: ReadonlyMap<string, Pick<DownloadResult, "success" | "slipsMeetingDate" | "slipsOutcome">>,
): RtLockSlipsStamp | null {
  const slips = results.get("SLIPS_AUDIT");
  if (!slips || !slips.success) return null;
  if (slips.slipsOutcome !== "IMPORTED" && slips.slipsOutcome !== "MEETING_COMPLETE") return null;
  if (typeof slips.slipsMeetingDate !== "string" || !YMD.test(slips.slipsMeetingDate)) return null;
  return { slipsMeetingDate: slips.slipsMeetingDate, slipsOutcome: slips.slipsOutcome };
}

/**
 * Returns `resultData` with the stamp merged into its `rtLock` marker, every other key (the
 * import receipts above all) untouched. A job without an `rtLock` marker is returned as is.
 */
export function withRtLockSlipsStamp<T>(resultData: T, stamp: RtLockSlipsStamp): T | Record<string, unknown> {
  if (!isRecord(resultData) || !isRecord(resultData.rtLock)) return resultData;
  return { ...resultData, rtLock: { ...resultData.rtLock, ...stamp } };
}

export interface EffectiveRtLock {
  id: string;
  completedAt: Date;
  triggerType: string;
}

/** The earliest COMPLETED job that is an effective lock for the meeting, or null. */
export async function findEffectiveRtLock(
  db: Db,
  chapterId: string,
  meetingDate: string,
): Promise<EffectiveRtLock | null> {
  const rows = await db.bniFetchJob.findMany({
    where: {
      chapterId,
      status: "COMPLETED",
      completedAt: { not: null },
      resultData: { path: ["rtLock", "meetingDate"], equals: meetingDate },
    },
    orderBy: { completedAt: "asc" },
    take: 10,
    select: { id: true, completedAt: true, triggerType: true, resultData: true },
  });
  const hit = rows.find((row) => row.completedAt !== null && isEffectiveRtLockRow(row.resultData, meetingDate));
  return hit && hit.completedAt ? { id: hit.id, completedAt: hit.completedAt, triggerType: hit.triggerType } : null;
}

// ---------------------------------------------------------------------------
// Eligibility
// ---------------------------------------------------------------------------

/**
 * Chapters the lock runs for: schedule enabled AND a credential row exists.
 * `isValidated` is deliberately NOT a filter: any login failure flips it to false
 * (processor.ts), and a lock that silently stopped for that reason would be the
 * very failure the owner rule exists to prevent. A successful login re-validates.
 */
export async function loadLockEligibleSchedules() {
  return prisma.bniFetchSchedule.findMany({
    where: { isEnabled: true, chapter: { bniCredential: { isNot: null } } },
    select: {
      id: true,
      chapterId: true,
      chapter: {
        select: {
          id: true,
          timezone: true,
          meetingDay: true,
          slipCutoffDayOffset: true,
          slipCutoffTimeOfDay: true,
          bniCredential: { select: { isValidated: true, validationError: true } },
        },
      },
    },
  });
}

type EligibleChapter = Awaited<ReturnType<typeof loadLockEligibleSchedules>>[number]["chapter"];

// ---------------------------------------------------------------------------
// Lock job creation
// ---------------------------------------------------------------------------

const exhaustedLogged = new Set<string>();

/** Clears in-memory log de-duplication. Tests only. */
export function resetRtLockProcessState(): void {
  exhaustedLogged.clear();
}

type EnsureOutcome =
  | { kind: "CREATED"; seq: number; jobId: string }
  | { kind: "EFFECTIVE" | "IN_PROGRESS" | "COOLING_DOWN" | "EXHAUSTED" };

async function ensureForChapter(chapter: EligibleChapter, now: Date): Promise<boolean> {
  const cycle = getRtLockCycle(now, chapter as RtLockChapter);
  if (!isInRtLockWindow(now, cycle)) return false;
  const { meetingDate } = cycle;

  const outcome = await prisma.$transaction(async (tx): Promise<EnsureOutcome> => {
    // Serialise creation and promotion for this chapter and meeting. $executeRaw, not
    // $queryRaw: Prisma 5.22 cannot deserialise the void column pg_advisory_xact_lock returns.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`rt-lock:${chapter.id}:${meetingDate}`}))`;

    if (await findEffectiveRtLock(tx, chapter.id, meetingDate)) return { kind: "EFFECTIVE" };

    const rows = await tx.bniFetchJob.findMany({
      where: {
        chapterId: chapter.id,
        triggerType: RT_LOCK_TRIGGER,
        resultData: { path: ["rtLock", "meetingDate"], equals: meetingDate },
      },
      orderBy: { createdAt: "asc" },
      select: { id: true, status: true, attempts: true, maxAttempts: true, completedAt: true, updatedAt: true },
    });

    const inProgress = rows.some(
      (row) =>
        row.status === "PENDING" ||
        row.status === "PROCESSING" ||
        (row.status === "FAILED" && row.attempts < row.maxAttempts),
    );
    if (inProgress) return { kind: "IN_PROGRESS" };

    if (rows.length >= RT_LOCK_MAX_ROWS_PER_MEETING) return { kind: "EXHAUSTED" };

    if (rows.length === 1) {
      // A job released as stale is FAILED without a completedAt; fall back to updatedAt.
      const finishedAt = (rows[0].completedAt ?? rows[0].updatedAt).getTime();
      if (now.getTime() < finishedAt + RT_LOCK_RECREATE_AFTER_MS) return { kind: "COOLING_DOWN" };
    }

    const seq = rows.length + 1;
    const job = await tx.bniFetchJob.create({
      data: {
        chapterId: chapter.id,
        reportTypes: [...RT_LOCK_REPORT_TYPES],
        status: "PENDING",
        priority: RT_LOCK_PRIORITY,
        scheduledFor: now,
        triggeredBy: "SYSTEM",
        triggerType: RT_LOCK_TRIGGER,
        resultData: {
          rtLock: {
            v: 1,
            meetingDate,
            cutoffAt: cycle.cutoffAt.toISOString(),
            timezone: chapter.timezone,
            role: "LOCK",
            seq,
          },
        },
      },
      select: { id: true },
    });
    return { kind: "CREATED", seq, jobId: job.id };
  });

  if (outcome.kind === "EXHAUSTED") {
    const key = `${chapter.id}:${meetingDate}`;
    if (!exhaustedLogged.has(key)) {
      exhaustedLogged.add(key);
      logger.error("RT lock exhausted for meeting", {
        chapterId: chapter.id,
        meetingDate,
        maxRows: RT_LOCK_MAX_ROWS_PER_MEETING,
      });
    }
    return false;
  }

  if (outcome.kind !== "CREATED") return false;

  const lateMs = now.getTime() - cycle.cutoffAt.getTime();
  const context = { chapterId: chapter.id, meetingDate, seq: outcome.seq, jobId: outcome.jobId, lateMs };
  if (lateMs > 60_000) logger.warn("RT lock job created", context);
  else logger.info("RT lock job created", context);

  const credential = chapter.bniCredential;
  if (credential && credential.isValidated === false) {
    logger.error("RT lock created but credentials are marked unvalidated", {
      chapterId: chapter.id,
      meetingDate,
      validationError: credential.validationError?.slice(0, 120) ?? null,
    });
  }
  return true;
}

/**
 * Makes sure the R&T lock job exists for every eligible chapter that is inside its
 * lock window. Idempotent; safe to call on every loop iteration. A failure for one
 * chapter is logged and does not stop the others. Returns the number of jobs created.
 */
export async function ensureRtLockJobs(now: Date = new Date()): Promise<number> {
  const schedules = await loadLockEligibleSchedules();
  let created = 0;
  for (const schedule of schedules) {
    try {
      if (await ensureForChapter(schedule.chapter, now)) created += 1;
    } catch (error) {
      logger.error("RT lock evaluation failed for chapter", {
        chapterId: schedule.chapterId,
        error: errorMessage(error),
      });
    }
  }
  return created;
}

// ---------------------------------------------------------------------------
// Claim gate and idle sleep
// ---------------------------------------------------------------------------

async function findUnfinishedRtLocks(now: Date) {
  const rows = await prisma.bniFetchJob.findMany({
    where: {
      triggerType: RT_LOCK_TRIGGER,
      createdAt: { gte: new Date(now.getTime() - RT_LOCK_GATE_LOOKBACK_MS) },
      status: { in: ["PENDING", "PROCESSING", "FAILED"] },
    },
    select: { status: true, attempts: true, maxAttempts: true, scheduledFor: true },
    take: 50,
  });
  // PROCESSING is in flight; PENDING/FAILED with attempts left will be (re)claimed.
  return rows.filter((row) => row.status === "PROCESSING" || row.attempts < row.maxAttempts);
}

/**
 * True while the chapter is inside the creation grace window after its cutoff and neither a lock
 * job for the meeting nor an effective lock exists: the lock is about to be (re)created.
 */
async function isAwaitingLockCreation(now: Date, chapter: RtLockChapter & { id: string }): Promise<boolean> {
  const cycle = getRtLockCycle(now, chapter);
  const t = now.getTime();
  const cutoff = cycle.cutoffAt.getTime();
  if (t < cutoff || t >= cutoff + RT_LOCK_CREATE_GRACE_MS) return false;

  const existing = await prisma.bniFetchJob.findFirst({
    where: {
      chapterId: chapter.id,
      triggerType: RT_LOCK_TRIGGER,
      resultData: { path: ["rtLock", "meetingDate"], equals: cycle.meetingDate },
    },
    select: { id: true },
  });
  if (existing) return false;
  return (await findEffectiveRtLock(prisma, chapter.id, cycle.meetingDate)) === null;
}

/**
 * RT_LOCK_ONLY while the chapter is in its quiet period (from `cutoff - rtLockQuietMs`
 * until the cutoff), while the lock job is about to be created (first minutes after the cutoff
 * with no lock job yet), or while a recent RT_LOCK job is unfinished (running, or waiting in
 * retry backoff). Otherwise ALL.
 */
export async function computeClaimGate(now: Date): Promise<ClaimGate> {
  const schedules = await loadLockEligibleSchedules();
  for (const schedule of schedules) {
    try {
      const cycle = getRtLockCycle(now, schedule.chapter as RtLockChapter);
      const quietStart = quietStartAt(cycle, config.rtLockQuietMs).getTime();
      if (quietStart <= now.getTime() && now.getTime() < cycle.cutoffAt.getTime()) return "RT_LOCK_ONLY";
      if (await isAwaitingLockCreation(now, schedule.chapter as RtLockChapter & { id: string })) return "RT_LOCK_ONLY";
    } catch (error) {
      logger.error("RT lock gate evaluation failed for chapter", {
        chapterId: schedule.chapterId,
        error: errorMessage(error),
      });
    }
  }
  return (await findUnfinishedRtLocks(now)).length > 0 ? "RT_LOCK_ONLY" : "ALL";
}

/**
 * How long the loop may sleep when idle: the poll interval, shortened so the loop wakes
 * 250 ms after the next lock event. Events: the quiet period starting, the cutoff, a retrying
 * lock job's scheduledFor, and (immediately) a due lock that has not been created yet. Never
 * below 250 ms and never above `pollMs`. Falls back to `pollMs` if the lookup fails.
 */
export async function computeIdleSleepMs(now: Date, pollMs: number): Promise<number> {
  try {
    let nextEvent = Number.POSITIVE_INFINITY;
    for (const schedule of await loadLockEligibleSchedules()) {
      try {
        const cutoff = nextRtLockCutoff(now, schedule.chapter as RtLockChapter);
        const quietStart = cutoff.getTime() - config.rtLockQuietMs;
        if (quietStart > now.getTime()) nextEvent = Math.min(nextEvent, quietStart);
        nextEvent = Math.min(nextEvent, cutoff.getTime());
        // Lock not created yet although the cutoff has passed: retry on the next 250 ms tick.
        if (await isAwaitingLockCreation(now, schedule.chapter as RtLockChapter & { id: string })) {
          nextEvent = Math.min(nextEvent, now.getTime());
        }
      } catch (error) {
        logger.error("RT lock sleep evaluation failed for chapter", {
          chapterId: schedule.chapterId,
          error: errorMessage(error),
        });
      }
    }
    for (const row of await findUnfinishedRtLocks(now)) {
      nextEvent = Math.min(nextEvent, row.scheduledFor.getTime());
    }
    if (!Number.isFinite(nextEvent)) return pollMs;
    return Math.min(pollMs, Math.max(MIN_IDLE_SLEEP_MS, nextEvent - now.getTime() + MIN_IDLE_SLEEP_MS));
  } catch (error) {
    logger.error("RT lock idle sleep calculation failed", { error: errorMessage(error) });
    return pollMs;
  }
}
