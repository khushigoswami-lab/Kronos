/**
 * R&T lock (T3), app side: after the lock for meeting M is effective, nothing may import PALMS or
 * SLIPS_AUDIT for M until the meeting day ends.
 *
 * The rule is applied at four places so that a gap in one cannot reopen the lock:
 *   - the worker, when its scheduler creates a job           (worker/src/queue/rt-lock.ts: applyRtLockToNewJob)
 *   - this app, when an operator presses "Fetch now"          (planFetchNow, used by the bni-fetch route)
 *   - the worker, right after it claims a job                 (applyRtLockToClaimedJob): the structural
 *     guarantee, because it rewrites the PERSISTED reportTypes and validateNewClaim refuses a submit for
 *     a type missing from them
 *   - this app's submit route, for every PALMS / SLIPS_AUDIT   (assertRtLockAllowsImport): the last line
 *     of defence. If a job ever slips past the three above, the import is refused with 409 and nothing
 *     is written.
 *
 * "Locked" always means an EFFECTIVE lock (see ./rt-lock.ts: persisted proof, never a COMPLETED status),
 * inside the lock window: from the chapter's slip cutoff to the end of the meeting day, on the chapter's
 * own calendar. The lock job itself is never blocked by it (it is not effective until it completes).
 */

import type { BniReportType, Prisma } from "@prisma/client";
import { InternalBniSubmissionConflictError } from "@/lib/internal-bni-fetch-job-claim";
import { findEffectiveRtLock, type EffectiveRtLock } from "./rt-lock";
import { RT_LOCK_TRIGGER_TYPE } from "./supersede-fetch-jobs";
import {
  formatChapterClock,
  formatChapterTime,
  formatMeetingDay,
  getRtLockCycle,
  isInRtLockWindow,
  type RtLockChapter,
} from "./rt-lock-time";

type Db = Pick<Prisma.TransactionClient, "bniFetchJob">;

/** Report types frozen for a meeting once its lock is effective. */
export const RT_LOCKED_TYPES: readonly BniReportType[] = ["PALMS", "SLIPS_AUDIT"];

/** Splits `types` into what survives the lock and what is frozen by it, keeping their order. */
export function splitLockedTypes(types: readonly BniReportType[]): { remaining: BniReportType[]; dropped: BniReportType[] } {
  const remaining: BniReportType[] = [];
  const dropped: BniReportType[] = [];
  for (const type of types) (RT_LOCKED_TYPES.includes(type) ? dropped : remaining).push(type);
  return { remaining, dropped };
}

const DEFAULT_QUIET_MS = 20 * 60_000;

/** The worker's quiet period before the cutoff (RT_LOCK_QUIET_MS, default 20 minutes). */
function quietMs(): number {
  const configured = Number.parseInt(process.env.RT_LOCK_QUIET_MS ?? "", 10);
  return Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_QUIET_MS;
}

// ---------------------------------------------------------------------------
// Where is the chapter in its lock cycle?
// ---------------------------------------------------------------------------

export interface RtLockGate {
  /** The upcoming meeting on the chapter's own calendar, "YYYY-MM-DD". */
  meetingDate: string;
  cutoffAt: Date;
  windowEndAt: Date;
  /** Between the cutoff and the end of the meeting day. */
  inWindow: boolean;
  /** The effective lock for the meeting; only looked up inside the window. */
  lock: EffectiveRtLock | null;
  /**
   * No effective lock yet, but one is on its way: the quiet period before the cutoff, or an unfinished
   * RT_LOCK job (waiting, running or retrying) for the meeting.
   */
  pending: boolean;
  /** The RT_LOCK job that is being processed right now, if any. */
  runningLockJobId: string | null;
}

export async function getRtLockGateForChapter(
  db: Db,
  chapter: RtLockChapter & { id: string },
  now: Date = new Date(),
): Promise<RtLockGate> {
  const cycle = getRtLockCycle(now, chapter);
  const inWindow = isInRtLockWindow(now, cycle);
  const t = now.getTime();
  const inQuietPeriod = t < cycle.cutoffAt.getTime() && t >= cycle.cutoffAt.getTime() - quietMs();

  let lock: EffectiveRtLock | null = null;
  let pending = false;
  let runningLockJobId: string | null = null;

  if (inWindow) lock = await findEffectiveRtLock(db, chapter.id, cycle.meetingDate);

  if (!lock && (inWindow || inQuietPeriod)) {
    const rows = await db.bniFetchJob.findMany({
      where: {
        chapterId: chapter.id,
        triggerType: RT_LOCK_TRIGGER_TYPE,
        status: { in: ["PENDING", "PROCESSING", "FAILED"] },
        resultData: { path: ["rtLock", "meetingDate"], equals: cycle.meetingDate },
      },
      select: { id: true, status: true, attempts: true, maxAttempts: true },
      take: 10,
    });
    // PROCESSING is in flight; PENDING / FAILED with attempts left will be (re)claimed.
    const unfinished = rows.filter((row) => row.status === "PROCESSING" || row.attempts < row.maxAttempts);
    pending = inQuietPeriod || unfinished.length > 0;
    runningLockJobId = unfinished.find((row) => row.status === "PROCESSING")?.id ?? null;
  }

  return { meetingDate: cycle.meetingDate, cutoffAt: cycle.cutoffAt, windowEndAt: cycle.windowEndAt, inWindow, lock, pending, runningLockJobId };
}

// ---------------------------------------------------------------------------
// The submit route's last line of defence
// ---------------------------------------------------------------------------

/**
 * Throws `InternalBniSubmissionConflictError` (409, nothing written) when `reportType` is PALMS or
 * SLIPS_AUDIT, the chapter is inside its lock window, and an effective lock exists whose id is not this
 * job's. Call it inside the claimed submission, before the import starts. A failing lookup propagates:
 * an import must not be allowed on a guess.
 */
export async function assertRtLockAllowsImport(
  db: Db,
  ctx: { job: { id: string; chapterId: string }; chapter: RtLockChapter },
  reportType: BniReportType,
  now: Date = new Date(),
): Promise<void> {
  if (!RT_LOCKED_TYPES.includes(reportType)) return;
  const cycle = getRtLockCycle(now, ctx.chapter);
  if (!isInRtLockWindow(now, cycle)) return;

  const lock = await findEffectiveRtLock(db, ctx.job.chapterId, cycle.meetingDate);
  if (!lock || lock.id === ctx.job.id) return;

  throw new InternalBniSubmissionConflictError(
    `R&T is locked for ${formatMeetingDay(cycle.meetingDate)} (locked ${formatChapterTime(lock.completedAt, ctx.chapter.timezone)}). ` +
      `${reportType} cannot be imported until the meeting day ends.`,
  );
}

// ---------------------------------------------------------------------------
// "Fetch now"
// ---------------------------------------------------------------------------

const LABELS: Record<BniReportType, string> = {
  PALMS: "PALMS",
  SLIPS_AUDIT: "Slips Audit",
  SPONSOR: "Sponsor",
  VISITOR: "Visitor",
  CHAPTER_ROSTER: "Chapter Roster",
  MEMBER_TRAINING: "Member Training",
};

/** The order the owner reads the frozen types in. */
const FROZEN_DISPLAY_ORDER: readonly BniReportType[] = ["SLIPS_AUDIT", "PALMS"];

function joinLabels(types: readonly BniReportType[]): string {
  const names = types.map((type) => LABELS[type] ?? type);
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export type FetchNowPlan =
  | { kind: "REJECT"; code: "RT_LOCKED"; message: string }
  | {
      kind: "QUEUE";
      /** What to queue: the request, minus PALMS / SLIPS_AUDIT while the lock is effective. */
      reportTypes: BniReportType[];
      droppedReportTypes: BniReportType[];
      /** `{ rtLockSkipped }` to store on the new job when something was dropped. */
      resultData: Prisma.InputJsonValue | undefined;
      /** What to tell the operator, when there is something to tell. */
      message: string | undefined;
      rtLock: { state: "LOCKED" | "PENDING"; meetingDate: string; lockedAt?: string; lockJobId?: string } | undefined;
    };

/**
 * What a manual "Fetch now" may still do:
 *  - the lock is effective and the request holds PALMS / SLIPS_AUDIT: they are not queued (a request
 *    made only of them is refused with 409 RT_LOCKED), and the drop is recorded on the job;
 *  - the lock is on its way (quiet period, or its job is waiting / running / retrying): queue the request
 *    unchanged and say that Slips Audit and PALMS will be skipped if the lock succeeds;
 *  - otherwise (before the cutoff, after the meeting day, or the lock failed and a successful run can
 *    still become the lock): untouched.
 */
export function planFetchNow(
  gate: RtLockGate,
  requested: readonly BniReportType[],
  timezone: string,
  now: Date = new Date(),
): FetchNowPlan {
  const untouched: FetchNowPlan = {
    kind: "QUEUE",
    reportTypes: [...requested],
    droppedReportTypes: [],
    resultData: undefined,
    message: undefined,
    rtLock: undefined,
  };
  const { remaining, dropped } = splitLockedTypes(requested);
  if (dropped.length === 0) return untouched;

  const meetingDay = formatMeetingDay(gate.meetingDate);

  if (gate.inWindow && gate.lock) {
    const lockedAt = formatChapterTime(gate.lock.completedAt, timezone);
    const shown = FROZEN_DISPLAY_ORDER.filter((type) => dropped.includes(type));
    if (remaining.length === 0) {
      return {
        kind: "REJECT",
        code: "RT_LOCKED",
        message: `R&T locked at ${lockedAt}. ${joinLabels(shown)} cannot be re-fetched for the ${meetingDay} meeting until the meeting day ends.`,
      };
    }
    return {
      kind: "QUEUE",
      reportTypes: remaining,
      droppedReportTypes: dropped,
      resultData: {
        rtLockSkipped: {
          v: 1,
          stage: "CREATE",
          meetingDate: gate.meetingDate,
          lockJobId: gate.lock.id,
          lockedAt: gate.lock.completedAt.toISOString(),
          dropped,
          at: now.toISOString(),
        },
      } as unknown as Prisma.InputJsonValue,
      message:
        `R&T locked at ${lockedAt}. ${joinLabels(shown)} ${shown.length === 1 ? "was" : "were"} skipped for the ${meetingDay} meeting. ` +
        `${joinLabels(remaining)} ${remaining.length === 1 ? "was" : "were"} queued.`,
      rtLock: {
        state: "LOCKED",
        meetingDate: gate.meetingDate,
        lockedAt: gate.lock.completedAt.toISOString(),
        lockJobId: gate.lock.id,
      },
    };
  }

  if (gate.pending) {
    return {
      ...untouched,
      message: `Queued behind the R&T lock for ${meetingDay} (${formatChapterClock(gate.cutoffAt, timezone)}). If the lock succeeds, Slips Audit and PALMS will be skipped.`,
      rtLock: { state: "PENDING", meetingDate: gate.meetingDate },
    };
  }

  return untouched;
}
