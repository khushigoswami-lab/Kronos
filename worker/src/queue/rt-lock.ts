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
 * After the lock (T3, bottom of this file) nothing may change the meeting's R&T data until the
 * meeting day ends: `applyRtLockToClaimedJob` drops PALMS / SLIPS_AUDIT from any other job at
 * claim time, `applyRtLockToNewJob` does the same when a job is created, and when no lock job
 * succeeded `completeJobWithPromotion` makes the first successful job containing SLIPS_AUDIT for
 * the meeting (after the cutoff) the lock. See docs/plans/2026-10-06-rt-lock-t1-t3-ship-gate.md.
 */

import type { BniReportType, Prisma } from "@prisma/client";
import type { DownloadResult, SlipsOutcome } from "../browser/report-download";
import { prisma } from "../db/prisma";
import { config } from "../config";
import { logger } from "../utils/logger";
import { completeJob, type ClaimedJob } from "./poller";
import {
  getRtLockCycle,
  getRtLockCycleForMeeting,
  isInRtLockWindow,
  nextRtLockCutoff,
  quietStartAt,
  type RtLockChapter,
  type RtLockCycle,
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
 *  (ii)  the PALMS import receipt says `success: true`, unless the job is a PROMOTED lock whose
 *        own types did not include PALMS (`rtLock.role === "PROMOTED"` and
 *        `rtLock.palmsRequired === false`, written only by `completeJobWithPromotion`): owner
 *        decision, the first successful run containing SLIPS_AUDIT becomes the lock. A LOCK job
 *        always fetches PALMS, and a flag on any other row is ignored;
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
  const palmsWaived = resultData.rtLock.role === "PROMOTED" && resultData.rtLock.palmsRequired === false;
  if (!palmsWaived && !imported("PALMS")) gaps.push("no successful PALMS import receipt");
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

/** The `htmlContent` of the placeholder processJob records for a report it skipped on a retry. */
export const ALREADY_FETCHED = "(already fetched)";

/**
 * True when a download that began at `startedAt` read BNI at or after `cutoffAt`. A missing start
 * time cannot be shown to be after the cutoff, so it counts as before it (fail closed).
 */
export function readBeganAtOrAfter(startedAt: Date | null | undefined, cutoffAt: Date): boolean {
  return startedAt instanceof Date && startedAt.getTime() >= cutoffAt.getTime();
}

/**
 * `resultData` without the SUCCESSFUL import receipts of `types` (every other key and receipt kept),
 * or null when it holds none of them and there is nothing to remove.
 *
 * Used when a lock-target job re-reads a report whose earlier read predates the cutoff: that read's
 * "success" receipt must neither be mistaken for proof of the new read nor make the app answer the
 * new payload with "already accepted with a different canonical payload" (409). A receipt with
 * `success: false` proves nothing and is left alone.
 */
export function withoutSuccessfulReceipts(resultData: unknown, types: readonly string[]): Record<string, unknown> | null {
  if (!isRecord(resultData) || !isRecord(resultData.bniWorkerSubmissionReceipts)) return null;
  const receipts = resultData.bniWorkerSubmissionReceipts;
  const doomed = types.filter((type) => {
    const receipt = receipts[type];
    return isRecord(receipt) && isRecord(receipt.result) && receipt.result.success === true;
  });
  if (doomed.length === 0) return null;
  const kept = { ...receipts };
  for (const type of doomed) delete kept[type];
  return { ...resultData, bniWorkerSubmissionReceipts: kept };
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

// ---------------------------------------------------------------------------
// T3: nothing after the lock may change the R&T data of the meeting
// ---------------------------------------------------------------------------
//
// From the moment the lock for meeting M is effective until M's day ends, no job may fetch
// PALMS or SLIPS_AUDIT for the chapter (the lock job itself excepted). The same rule is applied at
// four places, so that a gap in one cannot reopen the lock:
//   - when the scheduler creates a job            (applyRtLockToNewJob)
//   - when "Fetch now" creates one                (the app: src/lib/bni-automation/rt-lock-guard.ts)
//   - right after the worker claims a job         (applyRtLockToClaimedJob, below): the structural
//     guarantee. It rewrites the PERSISTED reportTypes, and the app's claim check
//     (validateNewClaim) refuses any report type missing from them;
//   - in the app's submit route                   (assertRtLockAllowsImport): the last line of defence.
// And when no lock job succeeded, the first successful job containing SLIPS_AUDIT for M after the
// cutoff becomes the lock (completeJobWithPromotion).

/** Where a drop was decided; recorded on the job so an operator can see why a type did not run. */
export type RtLockSkipStage = "CREATE" | "CLAIM";

/** `resultData.rtLockSkipped`: written when PALMS / SLIPS_AUDIT were left out of a job because the lock is effective. */
export interface RtLockSkipped {
  v: 1;
  stage: RtLockSkipStage;
  meetingDate: string;
  lockJobId: string;
  lockedAt: string;
  dropped: BniReportType[];
  at: string;
}

export type ClaimDecision = "RUN" | "DONE";

/** Splits `types` into what survives the lock and what is frozen by it, keeping their order. */
export function splitLockedTypes(types: readonly BniReportType[]): { remaining: BniReportType[]; dropped: BniReportType[] } {
  const remaining: BniReportType[] = [];
  const dropped: BniReportType[] = [];
  for (const type of types) (RT_LOCKED_TYPES.includes(type) ? dropped : remaining).push(type);
  return { remaining, dropped };
}

function skippedMarker(
  stage: RtLockSkipStage,
  meetingDate: string,
  lock: EffectiveRtLock,
  dropped: BniReportType[],
  now: Date,
): RtLockSkipped {
  return {
    v: 1,
    stage,
    meetingDate,
    lockJobId: lock.id,
    lockedAt: lock.completedAt.toISOString(),
    dropped,
    at: now.toISOString(),
  };
}

/** `resultData` as an object we can add keys to; a legacy scalar is kept as data, never discarded. */
function asResultRecord(value: unknown): Record<string, unknown> {
  if (value === null || value === undefined) return {};
  if (isRecord(value)) return value;
  return { bniWorkerLegacyResultData: value };
}

export interface NewJobFilterResult {
  reportTypes: BniReportType[];
  dropped: BniReportType[];
  /** Present only when something was dropped: `{ rtLockSkipped }`, to be stored on the new job. */
  resultData: Prisma.InputJsonValue | undefined;
  meetingDate?: string;
  lockJobId?: string;
}

/**
 * Creation-time filter: the report types a NEW job may carry. Inside the lock window of a chapter
 * whose lock for the meeting is effective, PALMS and SLIPS_AUDIT are left out and the drop is
 * recorded in `resultData.rtLockSkipped`. Before the lock is effective nothing is dropped: the lock
 * may still fail, and this job may then become the lock. The claim filter has the last word.
 * Throws if the lock lookup fails: the caller must not create the job on a guess.
 */
export async function applyRtLockToNewJob(
  chapter: RtLockChapter & { id: string },
  reportTypes: readonly BniReportType[],
  now: Date = new Date(),
): Promise<NewJobFilterResult> {
  const untouched: NewJobFilterResult = { reportTypes: [...reportTypes], dropped: [], resultData: undefined };
  const { remaining, dropped } = splitLockedTypes(reportTypes);
  if (dropped.length === 0) return untouched;

  const cycle = getRtLockCycle(now, chapter);
  if (!isInRtLockWindow(now, cycle)) return untouched;
  const lock = await findEffectiveRtLock(prisma, chapter.id, cycle.meetingDate);
  if (!lock) return untouched;

  return {
    reportTypes: remaining,
    dropped,
    resultData: { rtLockSkipped: skippedMarker("CREATE", cycle.meetingDate, lock, dropped, now) } as unknown as Prisma.InputJsonValue,
    meetingDate: cycle.meetingDate,
    lockJobId: lock.id,
  };
}

/** A lock job claimed after its meeting day ended is final: FAILED, no attempts left, never run. */
async function failExpiredLockJob(job: ClaimedJob, meetingDate: string, windowEndAt: Date): Promise<void> {
  const updated = await prisma.bniFetchJob.updateMany({
    where: { id: job.id, lockedBy: config.workerId, status: "PROCESSING" },
    data: {
      status: "FAILED",
      // Final: nothing may claim it again (it would be "expired" again, and a FAILED row with
      // attempts left would keep the claim gate closed).
      attempts: job.maxAttempts,
      completedAt: new Date(),
      lastError: "RT lock expired: claimed after the meeting day ended",
      lockedAt: null,
      lockedBy: null,
    },
  });
  logger.warn("RT lock job expired: claimed after the meeting day ended, not run", {
    jobId: job.id,
    chapterId: job.chapterId,
    meetingDate,
    windowEndAt: windowEndAt.toISOString(),
    claimUpdated: updated.count,
  });
}

/**
 * Claim-time filter, called right after `claimNextJob` and before anything is processed.
 *
 *  1. An RT_LOCK job claimed after its meeting day ended is FAILED ("expired") and not run.
 *  2. Outside the chapter's lock window nothing is filtered.
 *  3. Inside it, with an effective lock whose id is not this job's: PALMS and SLIPS_AUDIT are
 *     dropped from the job's PERSISTED reportTypes (so the app's claim check agrees), the drop is
 *     recorded in `resultData.rtLockSkipped`, and a job with nothing left is COMPLETED without a
 *     login ("DONE"). A VALIDATION job is never completed this way: it must still log in to validate
 *     the credentials, it just fetches nothing.
 *  4. Inside it, with no effective lock: the job reads Slips Audit strictly for this meeting
 *     (`job.rtLockTarget`) when it is the lock job or fetches Slips Audit, which also makes it a
 *     promotion candidate (the first successful run containing SLIPS_AUDIT becomes the lock).
 *
 * Returns "DONE" when the job was finished here (or its claim was lost) and must not be processed.
 */
export async function applyRtLockToClaimedJob(job: ClaimedJob, now: Date = new Date()): Promise<ClaimDecision> {
  const chapter = job.chapter as RtLockChapter;
  const isLockJob = job.triggerType === RT_LOCK_TRIGGER;
  const lockMeeting = isLockJob ? rtLockMeetingDateOf(job.resultData) : null;

  const cycle = lockMeeting ? getRtLockCycleForMeeting(lockMeeting, chapter) : getRtLockCycle(now, chapter);

  if (isLockJob && lockMeeting && now.getTime() > cycle.windowEndAt.getTime()) {
    await failExpiredLockJob(job, lockMeeting, cycle.windowEndAt);
    return "DONE";
  }

  if (!isInRtLockWindow(now, cycle)) return "RUN";
  const meetingDate = cycle.meetingDate;

  const lock = await findEffectiveRtLock(prisma, job.chapterId, meetingDate);
  if (!lock) {
    if (isLockJob ? lockMeeting !== null : job.reportTypes.includes("SLIPS_AUDIT")) job.rtLockTarget = meetingDate;
    return "RUN";
  }
  if (lock.id === job.id) return "RUN";

  const { remaining, dropped } = splitLockedTypes(job.reportTypes);
  if (dropped.length === 0) return "RUN";

  const persisted = await prisma.bniFetchJob.findUnique({ where: { id: job.id }, select: { resultData: true } });
  const nextData = {
    ...asResultRecord(persisted?.resultData ?? job.resultData),
    rtLockSkipped: skippedMarker("CLAIM", meetingDate, lock, dropped, now),
  } as unknown as Prisma.InputJsonValue;

  const updated = await prisma.bniFetchJob.updateMany({
    where: { id: job.id, lockedBy: config.workerId, status: "PROCESSING" },
    data: { reportTypes: remaining, resultData: nextData },
  });
  if (updated.count === 0) {
    logger.warn("RT lock claim filter: the claim on this job was lost, not running it", {
      jobId: job.id,
      chapterId: job.chapterId,
      meetingDate,
    });
    return "DONE";
  }
  job.reportTypes = remaining;
  job.resultData = nextData as ClaimedJob["resultData"];

  logger.info("R&T locked: dropped report types from job", {
    jobId: job.id,
    chapterId: job.chapterId,
    triggerType: job.triggerType,
    meetingDate,
    lockJobId: lock.id,
    dropped,
    remaining,
  });

  if (remaining.length === 0 && job.triggerType !== "VALIDATION") {
    await completeJob(job.id, true, nextData);
    return "DONE";
  }
  return "RUN";
}

// ---------------------------------------------------------------------------
// Promotion
// ---------------------------------------------------------------------------

/**
 * The slips stamp of an attempt on a job that is NOT a lock job (a promotion candidate), merged into
 * a partial `rtLock` object: `{ v: 1, slipsMeetingDate, slipsOutcome }` with NO `meetingDate`, so the row
 * is not a lock row (`rtLockMeetingDateOf` is null, the predicate is false) until it is actually promoted.
 * It exists so a retry that skips Slips Audit as "already fetched" still has the proof.
 */
export function withCandidateSlipsStamp(resultData: unknown, stamp: RtLockSlipsStamp): Record<string, unknown> {
  const base = asResultRecord(resultData);
  const prior = isRecord(base.rtLock) ? base.rtLock : {};
  return { ...base, rtLock: { v: 1, ...prior, ...stamp } };
}

type PromotionResults = ReadonlyMap<
  string,
  Pick<DownloadResult, "success" | "slipsMeetingDate" | "slipsOutcome" | "htmlContent" | "priorFetchStartedAt">
>;

/**
 * The locked report types (PALMS, SLIPS_AUDIT) this job carries whose result is only the
 * "(already fetched)" placeholder of a retry AND whose earlier read is not shown to have begun at or
 * after the cutoff. Their receipts (and Slips Audit stamp) would then describe data read before the
 * lock, so the job must not be promoted on them. processJob re-reads such a report instead of
 * carrying it over; this is the second line behind that.
 */
export function staleCarriedOverTypes(
  types: readonly BniReportType[],
  results: PromotionResults,
  cutoffAt: Date,
): BniReportType[] {
  return RT_LOCKED_TYPES.filter((type) => {
    if (!types.includes(type)) return false;
    const result = results.get(type);
    return result?.htmlContent === ALREADY_FETCHED && !readBeganAtOrAfter(result.priorFetchStartedAt, cutoffAt);
  });
}

/** Why this job cannot be promoted, or the lock cycle it would be promoted for. */
function promotionCycle(job: ClaimedJob, now: Date): { cycle: RtLockCycle } | { reason: string } {
  const target = job.rtLockTarget;
  if (!target) return { reason: "not a candidate: no strict meeting target" };
  if (job.triggerType === RT_LOCK_TRIGGER) return { reason: "the lock job itself" };
  // Owner decision: the first successful run containing SLIPS_AUDIT becomes the lock. PALMS is part
  // of the proof only when this run imported it (see `palmsRequired` on the marker below).
  if (!job.reportTypes.includes("SLIPS_AUDIT")) {
    return { reason: "the job does not import SLIPS_AUDIT" };
  }
  const cycle = getRtLockCycleForMeeting(target, job.chapter as RtLockChapter);
  // The claim time of THIS attempt, not startedAt (COALESCEd at the first claim): an attempt that
  // started before the cutoff read BNI before the cutoff.
  if (!job.lockedAt || job.lockedAt.getTime() < cycle.cutoffAt.getTime()) {
    return { reason: "this attempt was claimed before the cutoff" };
  }
  if (!isInRtLockWindow(now, cycle)) return { reason: "the meeting day ended before the job finished" };
  return { cycle };
}

/**
 * Completes a successful job, promoting it to the effective lock when it qualifies. Owner decision:
 * when the lock job did not succeed, the first successful run containing SLIPS_AUDIT for the meeting
 * after the cutoff BECOMES the lock. All must hold:
 *  - it is not the RT_LOCK job, and the claim filter marked it (`rtLockTarget`: claimed inside the
 *    window with no effective lock);
 *  - its types include SLIPS_AUDIT (PALMS is part of the proof only when the job carries PALMS: the
 *    marker records `palmsRequired`, and the shared predicate then insists on its import receipt);
 *  - THIS attempt's claim time (`job.lockedAt`) is at or after the cutoff;
 *  - none of its PALMS / SLIPS_AUDIT results is a carried-over read from before the cutoff
 *    (`staleCarriedOverTypes`; processJob re-reads such reports, this is the second line);
 *  - it finishes inside the window.
 * Then, in one transaction under the same advisory lock the lock job's creation uses: the persisted
 * `resultData` (receipts included) is re-read, and unless an effective lock appeared in the meantime
 * the `rtLock` marker (role PROMOTED, with the slips stamp) is merged in and the job is completed.
 * Whether it is EFFECTIVE is then decided by the same predicate everything else uses: a missing
 * receipt, say, leaves the marker on a job that is not a lock, and a warning says why.
 * A failure of the promotion transaction never fails the job: it is completed without a marker.
 *
 * `buildResultData` receives the persisted resultData (or null) and returns what to store; it is the
 * processor's own merge of the per-report outcomes.
 */
export async function completeJobWithPromotion(
  job: ClaimedJob,
  buildResultData: (persisted: unknown) => Prisma.InputJsonValue,
  results: PromotionResults,
  now: Date = new Date(),
): Promise<void> {
  const verdict = promotionCycle(job, now);
  if (!("cycle" in verdict)) {
    logger.info("R&T lock: job is not a promotion candidate", { jobId: job.id, chapterId: job.chapterId, reason: verdict.reason });
    await completePlain(job, buildResultData);
    return;
  }
  const { cycle } = verdict;
  const meetingDate = cycle.meetingDate;

  // A PALMS / SLIPS_AUDIT read carried over from an attempt that began before the cutoff, together with
  // its still-"success" receipt, would make this job look like a lock built from pre-cutoff data.
  const carriedOver = staleCarriedOverTypes(job.reportTypes, results, cycle.cutoffAt);
  if (carriedOver.length > 0) {
    logger.warn("R&T lock not promoted: a report was carried over from before the cutoff", {
      jobId: job.id,
      chapterId: job.chapterId,
      meetingDate,
      cutoffAt: cycle.cutoffAt.toISOString(),
      reportTypes: carriedOver,
    });
    await completePlain(job, buildResultData);
    return;
  }

  let outcome:
    | { kind: "PROMOTED"; gaps: string[] }
    | { kind: "NOT_EFFECTIVE"; gaps: string[] }
    | { kind: "ALREADY_LOCKED"; lockJobId: string };
  try {
    outcome = await prisma.$transaction(async (tx) => {
      // Same key as lock creation (ensureForChapter): creation and promotion cannot interleave.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`rt-lock:${job.chapterId}:${meetingDate}`}))`;
      const persisted = await tx.bniFetchJob.findUnique({ where: { id: job.id }, select: { resultData: true } });
      let data = buildResultData(persisted?.resultData ?? null);

      const existing = await findEffectiveRtLock(tx, job.chapterId, meetingDate);
      if (existing) {
        await completeJob(job.id, true, data, undefined, tx);
        return { kind: "ALREADY_LOCKED" as const, lockJobId: existing.id };
      }

      const base = asResultRecord(data);
      const prior = isRecord(base.rtLock) ? base.rtLock : {};
      const stamp = slipsStampFromResults(results);
      data = {
        ...base,
        rtLock: {
          ...prior,
          ...(stamp ?? {}),
          v: 1,
          meetingDate,
          cutoffAt: cycle.cutoffAt.toISOString(),
          timezone: (job.chapter as RtLockChapter).timezone,
          role: "PROMOTED",
          // PALMS is part of this lock's proof only if the job itself imported it. The shared
          // predicate honours `false` on a PROMOTED row only; every other row needs the receipt.
          palmsRequired: job.reportTypes.includes("PALMS"),
          promotedFromTriggerType: job.triggerType,
          attemptClaimedAt: (job.lockedAt as Date).toISOString(),
        },
      } as unknown as Prisma.InputJsonValue;
      await completeJob(job.id, true, data, undefined, tx);
      const gaps = rtLockGaps(data, meetingDate);
      return gaps.length === 0 ? { kind: "PROMOTED" as const, gaps } : { kind: "NOT_EFFECTIVE" as const, gaps };
    });
  } catch (error) {
    logger.error("R&T lock promotion failed; job completed without a lock marker", {
      jobId: job.id,
      chapterId: job.chapterId,
      meetingDate,
      error: errorMessage(error),
    });
    await completePlain(job, buildResultData);
    return;
  }

  if (outcome.kind === "PROMOTED") {
    logger.info("R&T lock promoted", {
      jobId: job.id,
      chapterId: job.chapterId,
      meetingDate,
      promotedFromTriggerType: job.triggerType,
    });
  } else if (outcome.kind === "NOT_EFFECTIVE") {
    logger.warn("R&T lock not promoted: the job's proof is incomplete", {
      jobId: job.id,
      chapterId: job.chapterId,
      meetingDate,
      gaps: outcome.gaps,
    });
  } else {
    logger.info("R&T lock already effective: job completed without a lock marker", {
      jobId: job.id,
      chapterId: job.chapterId,
      meetingDate,
      lockJobId: outcome.lockJobId,
    });
  }
}

async function completePlain(job: ClaimedJob, buildResultData: (persisted: unknown) => Prisma.InputJsonValue): Promise<void> {
  const persisted = await prisma.bniFetchJob.findUnique({ where: { id: job.id }, select: { resultData: true } });
  await completeJob(job.id, true, buildResultData(persisted?.resultData ?? null));
}
