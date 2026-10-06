/**
 * R&T lock - app-side view of "has the lock for meeting M happened, and when?".
 *
 * The worker's RT_LOCK job (worker/src/queue/rt-lock.ts) fetches PALMS and Slips Audit at
 * the slip cutoff. A job counts as an EFFECTIVE LOCK only when persisted proof says so, never
 * because its status is COMPLETED:
 *   (i)   `resultData.rtLock.meetingDate` is this meeting;
 *   (ii)  the PALMS import receipt (`bniWorkerSubmissionReceipts.PALMS.result.success`) is true,
 *         unless the job is a PROMOTED lock whose own types did not include PALMS
 *         (`rtLock.role === "PROMOTED"` and `rtLock.palmsRequired === false`, written only by the
 *         worker's promotion): the first successful run containing SLIPS_AUDIT becomes the lock. A
 *         LOCK job always fetches PALMS, and the flag on any other row is ignored;
 *   (iii) Slips Audit was read for exactly this meeting (`rtLock.slipsMeetingDate`) and either
 *         its import receipt is true or BNI already marks the meeting Complete
 *         (`rtLock.slipsOutcome === "MEETING_COMPLETE"`).
 * The receipts are written by the submit route inside the import transaction; the slips stamp is
 * written by the worker. This predicate is a copy of the worker's `isEffectiveRtLockRow`: the two
 * must stay identical, and the same fixture table is run on both sides
 * (src/lib/bni-automation/__tests__/rt-lock.test.ts and worker/src/__tests__/rt-lock-time.test.ts).
 *
 * `lockedAt` of the lock is the `completedAt` of the earliest job that passes the predicate.
 */

import type { Prisma } from "@prisma/client";

type Db = Pick<Prisma.TransactionClient, "bniFetchJob">;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Why `resultData` is NOT an effective lock for `meetingDate`: one human-readable entry per missing
 * piece of proof, empty when it is effective. `isEffectiveRtLockRow` is defined as "no gaps", so the
 * predicate and its explanation cannot drift apart.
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

/** True when `resultData` proves that the lock for `meetingDate` happened. */
export function isEffectiveRtLockRow(resultData: unknown, meetingDate: string): boolean {
  return rtLockGaps(resultData, meetingDate).length === 0;
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** The meeting date ("YYYY-MM-DD") a job's `rtLock` marker was created for, or null if it has none. */
export function rtLockMeetingDateOf(resultData: unknown): string | null {
  if (!isRecord(resultData) || !isRecord(resultData.rtLock)) return null;
  const date = resultData.rtLock.meetingDate;
  return typeof date === "string" && YMD.test(date) ? date : null;
}

export interface EffectiveRtLock {
  id: string;
  /** When the lock happened: the `completedAt` of the job that carries the proof. */
  completedAt: Date;
  /** "RT_LOCK" for the scheduled job, or the trigger of a promoted manual / scheduled job. */
  triggerType: string;
}

/**
 * The effective lock for `meetingDate` in `chapterId`: the earliest COMPLETED job that passes
 * `isEffectiveRtLockRow`, or null. Receipt rows and boot rows never carry an `rtLock` marker, so
 * they cannot match.
 */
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
