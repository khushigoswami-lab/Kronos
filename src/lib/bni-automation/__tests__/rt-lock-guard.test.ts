// @vitest-environment node
//
// R&T lock (T3), app side: after the lock for meeting M is effective, nothing may import PALMS or
// SLIPS_AUDIT for M until the meeting day ends. The worker's claim filter is the structural guarantee;
// this module is
//   - the LAST line of defence in the submit route (assertRtLockAllowsImport): even if a job slipped
//     through, its PALMS / SLIPS_AUDIT submit is refused with 409 and nothing is written;
//   - the "Fetch now" decision (planFetchNow): what a manual fetch may still queue, and what the owner
//     is told.
//
// Live Kronos: Asia/Kolkata, WEDNESDAY, offset -1, "21:30". Meeting Wed 2026-10-07:
//   cutoffAt    = 2026-10-06T16:00:00.000Z (Tue 21:30 IST)
//   windowEndAt = 2026-10-07T18:29:59.999Z (Wed 23:59:59.999 IST)
import { describe, test, expect, vi } from "vitest";

// The guard throws the submit route's own conflict error; importing it pulls in the Prisma client module.
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import {
  RT_LOCKED_TYPES,
  assertRtLockAllowsImport,
  getRtLockGateForChapter,
  planFetchNow,
  splitLockedTypes,
} from "../rt-lock-guard";
import { InternalBniSubmissionConflictError } from "@/lib/internal-bni-fetch-job-claim";

const M = "2026-10-07";
const at = (iso: string) => new Date(iso);
const LOCK_DONE = at("2026-10-06T16:05:00Z"); // Tue 21:35 IST

const KRONOS = {
  id: "chapter-1",
  meetingDay: "WEDNESDAY" as const,
  timezone: "Asia/Kolkata",
  slipCutoffDayOffset: -1,
  slipCutoffTimeOfDay: "21:30",
};

const ok = { v: 1, payloadHash: "h", result: { success: true } };

interface Row {
  id: string;
  chapterId: string;
  triggerType: string;
  status: string;
  attempts: number;
  maxAttempts: number;
  completedAt: Date | null;
  resultData: unknown;
}

function lockRow(overrides: Partial<Row> & { meetingDate?: string } = {}): Row {
  const { meetingDate = M, ...rest } = overrides;
  return {
    id: "lock-1",
    chapterId: KRONOS.id,
    triggerType: "RT_LOCK",
    status: "COMPLETED",
    attempts: 1,
    maxAttempts: 3,
    completedAt: LOCK_DONE,
    resultData: {
      rtLock: { v: 1, meetingDate, slipsMeetingDate: meetingDate, slipsOutcome: "IMPORTED" },
      bniWorkerSubmissionReceipts: { PALMS: ok, SLIPS_AUDIT: ok },
    },
    ...rest,
  };
}

/** Minimal bniFetchJob table honouring the where-shapes the lock helpers send. */
function jobsDb(rows: Row[]) {
  const findMany = vi.fn(async (args: any = {}) => {
    const where = args.where ?? {};
    let out = rows.filter((r) => {
      if (where.chapterId !== undefined && r.chapterId !== where.chapterId) return false;
      if (where.triggerType !== undefined && r.triggerType !== where.triggerType) return false;
      if (where.status !== undefined) {
        if (typeof where.status === "string" ? r.status !== where.status : !where.status.in.includes(r.status)) return false;
      }
      if (where.completedAt?.not === null && r.completedAt === null) return false;
      const path = where.resultData?.path;
      if (path) {
        const leaf = (r.resultData as any)?.[path[0]]?.[path[1]];
        if (leaf !== where.resultData.equals) return false;
      }
      return true;
    });
    if (args.orderBy?.completedAt === "asc") out = [...out].sort((a, b) => (a.completedAt?.getTime() ?? 0) - (b.completedAt?.getTime() ?? 0));
    return typeof args.take === "number" ? out.slice(0, args.take) : out;
  });
  return { bniFetchJob: { findMany } } as any;
}

describe("splitLockedTypes", () => {
  test("PALMS and SLIPS_AUDIT are the frozen types; the rest keep their order", () => {
    expect([...RT_LOCKED_TYPES].sort()).toEqual(["PALMS", "SLIPS_AUDIT"]);
    expect(splitLockedTypes(["CHAPTER_ROSTER", "PALMS", "SPONSOR", "SLIPS_AUDIT", "VISITOR"])).toEqual({
      remaining: ["CHAPTER_ROSTER", "SPONSOR", "VISITOR"],
      dropped: ["PALMS", "SLIPS_AUDIT"],
    });
  });
});

describe("assertRtLockAllowsImport — the submit route's last line of defence", () => {
  const ctx = (jobId = "other-job") => ({ job: { id: jobId, chapterId: KRONOS.id }, chapter: KRONOS });

  test.each(["PALMS", "SLIPS_AUDIT"] as const)("a %s submit from a non-lock job inside the window, with an effective lock, is refused with 409 and says why", async (type) => {
    const db = jobsDb([lockRow()]);

    const attempt = assertRtLockAllowsImport(db, ctx(), type, at("2026-10-07T06:00:30Z"));

    await expect(attempt).rejects.toBeInstanceOf(InternalBniSubmissionConflictError);
    await expect(attempt).rejects.toMatchObject({ status: 409 });
    await expect(attempt).rejects.toThrow(/locked for Wed 7 Oct/);
    await expect(attempt).rejects.toThrow(/Tue 6 Oct, 21:35 IST/);
    await expect(attempt).rejects.toThrow(new RegExp(type));
  });

  test("SPONSOR is allowed, and no lock lookup is made for it", async () => {
    const db = jobsDb([lockRow()]);
    await expect(assertRtLockAllowsImport(db, ctx(), "SPONSOR", at("2026-10-07T06:00:30Z"))).resolves.toBeUndefined();
    expect(db.bniFetchJob.findMany).not.toHaveBeenCalled();
  });

  test("the lock job's own submits are never blocked (it is not effective until it completes, and even then it is the lock)", async () => {
    const db = jobsDb([lockRow()]);
    await expect(assertRtLockAllowsImport(db, ctx("lock-1"), "PALMS", at("2026-10-06T16:30:00Z"))).resolves.toBeUndefined();
  });

  test("a PROMOTED lock blocks later jobs just the same", async () => {
    const db = jobsDb([lockRow({ id: "promoted", triggerType: "MANUAL" })]);
    await expect(assertRtLockAllowsImport(db, ctx(), "SLIPS_AUDIT", at("2026-10-07T02:00:00Z"))).rejects.toBeInstanceOf(InternalBniSubmissionConflictError);
  });

  test("no effective lock (it failed, or a PENDING / unproven row): allowed", async () => {
    const failed = lockRow({ id: "failed", status: "FAILED", attempts: 3, resultData: { rtLock: { v: 1, meetingDate: M } } });
    const unproven = lockRow({ id: "unproven", resultData: { rtLock: { v: 1, meetingDate: M, slipsMeetingDate: M }, bniWorkerSubmissionReceipts: { PALMS: ok } } });
    await expect(assertRtLockAllowsImport(jobsDb([failed, unproven]), ctx(), "PALMS", at("2026-10-06T17:00:00Z"))).resolves.toBeUndefined();
  });

  test("before the cutoff, and from the first millisecond after the meeting day, nothing is blocked and nothing is looked up", async () => {
    const db = jobsDb([lockRow()]);
    await expect(assertRtLockAllowsImport(db, ctx(), "PALMS", at("2026-10-06T15:59:59.999Z"))).resolves.toBeUndefined();
    await expect(assertRtLockAllowsImport(db, ctx(), "PALMS", at("2026-10-07T18:30:00.000Z"))).resolves.toBeUndefined();
    expect(db.bniFetchJob.findMany).not.toHaveBeenCalled();
    // ...and the last millisecond of the meeting day is still locked
    await expect(assertRtLockAllowsImport(db, ctx(), "PALMS", at("2026-10-07T18:29:59.999Z"))).rejects.toBeInstanceOf(InternalBniSubmissionConflictError);
  });

  test("a lock for another meeting or another chapter does not block", async () => {
    const db = jobsDb([lockRow({ id: "old", meetingDate: "2026-09-30" }), lockRow({ id: "other-chapter", chapterId: "chapter-2" })]);
    await expect(assertRtLockAllowsImport(db, ctx(), "PALMS", at("2026-10-07T06:00:30Z"))).resolves.toBeUndefined();
  });

  test("asks the database about exactly this chapter and this meeting", async () => {
    const db = jobsDb([]);
    await assertRtLockAllowsImport(db, ctx(), "PALMS", at("2026-10-07T06:00:30Z"));
    expect(db.bniFetchJob.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ chapterId: KRONOS.id, resultData: { path: ["rtLock", "meetingDate"], equals: M } }) }),
    );
  });

  test("a failing lock lookup fails closed: the error propagates, the import is not allowed on a guess", async () => {
    const db = { bniFetchJob: { findMany: vi.fn(async () => { throw new Error("db down"); }) } } as any;
    await expect(assertRtLockAllowsImport(db, ctx(), "PALMS", at("2026-10-07T06:00:30Z"))).rejects.toThrow("db down");
  });
});

describe("getRtLockGateForChapter", () => {
  test("outside the window: not locked, not pending, and no lookup", async () => {
    const db = jobsDb([lockRow()]);
    const gate = await getRtLockGateForChapter(db, KRONOS, at("2026-10-05T10:00:00Z"));
    expect(gate).toMatchObject({ meetingDate: M, inWindow: false, lock: null, pending: false });
    expect(db.bniFetchJob.findMany).not.toHaveBeenCalled();
  });

  test("inside the window with an effective lock: locked, with when", async () => {
    const gate = await getRtLockGateForChapter(jobsDb([lockRow()]), KRONOS, at("2026-10-07T06:00:30Z"));
    expect(gate.inWindow).toBe(true);
    expect(gate.lock).toMatchObject({ id: "lock-1", completedAt: LOCK_DONE });
    expect(gate.pending).toBe(false);
  });

  test("the quiet period (20 minutes before the cutoff) is pending", async () => {
    expect((await getRtLockGateForChapter(jobsDb([]), KRONOS, at("2026-10-06T15:39:59Z"))).pending).toBe(false);
    expect((await getRtLockGateForChapter(jobsDb([]), KRONOS, at("2026-10-06T15:40:00Z"))).pending).toBe(true);
    expect((await getRtLockGateForChapter(jobsDb([]), KRONOS, at("2026-10-06T15:59:59.999Z"))).pending).toBe(true);
  });

  test.each([
    ["PENDING", { status: "PENDING", attempts: 0, completedAt: null }],
    ["PROCESSING", { status: "PROCESSING", attempts: 1, completedAt: null }],
    ["retrying (FAILED with attempts left)", { status: "FAILED", attempts: 2, completedAt: null }],
  ])("an unfinished lock job (%s) is pending, and `running` says whether it is being processed", async (label, patch) => {
    const row = lockRow({ id: "lock-run", resultData: { rtLock: { v: 1, meetingDate: M } }, ...patch } as Partial<Row>);
    const gate = await getRtLockGateForChapter(jobsDb([row]), KRONOS, at("2026-10-06T16:03:00Z"));
    expect(gate.lock).toBeNull();
    expect(gate.pending).toBe(true);
    expect(gate.runningLockJobId).toBe(patch.status === "PROCESSING" ? "lock-run" : null);
  });

  test("a final failure is not pending any more (the lock failed; the next successful run becomes the lock)", async () => {
    const row = lockRow({ id: "lock-failed", status: "FAILED", attempts: 3, resultData: { rtLock: { v: 1, meetingDate: M } } });
    const gate = await getRtLockGateForChapter(jobsDb([row]), KRONOS, at("2026-10-06T16:40:00Z"));
    expect(gate).toMatchObject({ inWindow: true, lock: null, pending: false });
  });
});

describe("planFetchNow — what a manual 'Fetch now' may still queue", () => {
  const locked = async (now = "2026-10-07T06:00:30Z") => getRtLockGateForChapter(jobsDb([lockRow()]), KRONOS, at(now));

  test("a request that is entirely PALMS / SLIPS_AUDIT is refused: 409 RT_LOCKED with the lock time and the meeting", async () => {
    const plan = planFetchNow(await locked(), ["SLIPS_AUDIT", "PALMS"], KRONOS.timezone, at("2026-10-07T06:00:30Z"));

    expect(plan).toEqual({
      kind: "REJECT",
      code: "RT_LOCKED",
      message: "R&T locked at Tue 6 Oct, 21:35 IST. Slips Audit and PALMS cannot be re-fetched for the Wed 7 Oct meeting until the meeting day ends.",
    });
  });

  test("a mixed request queues only what is not frozen, records the drop, and says so", async () => {
    const plan = planFetchNow(await locked(), ["PALMS", "SPONSOR", "SLIPS_AUDIT", "VISITOR"], KRONOS.timezone, at("2026-10-07T06:00:30Z"));

    expect(plan).toMatchObject({
      kind: "QUEUE",
      reportTypes: ["SPONSOR", "VISITOR"],
      droppedReportTypes: ["PALMS", "SLIPS_AUDIT"],
      message: "R&T locked at Tue 6 Oct, 21:35 IST. Slips Audit and PALMS were skipped for the Wed 7 Oct meeting. Sponsor and Visitor were queued.",
      rtLock: { state: "LOCKED", meetingDate: M, lockedAt: LOCK_DONE.toISOString() },
    });
    expect((plan as any).resultData).toEqual({
      rtLockSkipped: {
        v: 1,
        stage: "CREATE",
        meetingDate: M,
        lockJobId: "lock-1",
        lockedAt: LOCK_DONE.toISOString(),
        dropped: ["PALMS", "SLIPS_AUDIT"],
        at: "2026-10-07T06:00:30.000Z",
      },
    });
  });

  test("a single dropped type reads naturally", async () => {
    const plan = planFetchNow(await locked(), ["PALMS", "SPONSOR"], KRONOS.timezone, at("2026-10-07T06:00:30Z"));
    expect(plan).toMatchObject({ kind: "QUEUE", reportTypes: ["SPONSOR"], droppedReportTypes: ["PALMS"] });
    expect((plan as any).message).toBe("R&T locked at Tue 6 Oct, 21:35 IST. PALMS was skipped for the Wed 7 Oct meeting. Sponsor was queued.");
  });

  test("a request with nothing frozen in it is untouched (and says nothing)", async () => {
    const plan = planFetchNow(await locked(), ["SPONSOR", "VISITOR"], KRONOS.timezone, at("2026-10-07T06:00:30Z"));
    expect(plan).toEqual({ kind: "QUEUE", reportTypes: ["SPONSOR", "VISITOR"], droppedReportTypes: [], resultData: undefined, message: undefined, rtLock: undefined });
  });

  test("before the cutoff nothing changes, whatever was requested", async () => {
    const gate = await getRtLockGateForChapter(jobsDb([lockRow()]), KRONOS, at("2026-10-06T10:00:00Z"));
    const plan = planFetchNow(gate, ["PALMS", "SLIPS_AUDIT"], KRONOS.timezone, at("2026-10-06T10:00:00Z"));
    expect(plan).toMatchObject({ kind: "QUEUE", reportTypes: ["PALMS", "SLIPS_AUDIT"], droppedReportTypes: [], message: undefined });
  });

  test("after the meeting day nothing changes either", async () => {
    const gate = await getRtLockGateForChapter(jobsDb([lockRow()]), KRONOS, at("2026-10-07T18:30:00Z"));
    const plan = planFetchNow(gate, ["PALMS", "SLIPS_AUDIT"], KRONOS.timezone, at("2026-10-07T18:30:00Z"));
    expect(plan).toMatchObject({ kind: "QUEUE", reportTypes: ["PALMS", "SLIPS_AUDIT"], droppedReportTypes: [] });
  });

  test("the lock failed: a manual fetch is queued untouched (it may become the lock)", async () => {
    const row = lockRow({ id: "failed", status: "FAILED", attempts: 3, resultData: { rtLock: { v: 1, meetingDate: M } } });
    const gate = await getRtLockGateForChapter(jobsDb([row]), KRONOS, at("2026-10-06T17:00:00Z"));
    const plan = planFetchNow(gate, ["PALMS", "SPONSOR", "SLIPS_AUDIT", "VISITOR"], KRONOS.timezone, at("2026-10-06T17:00:00Z"));
    expect(plan).toMatchObject({ kind: "QUEUE", reportTypes: ["PALMS", "SPONSOR", "SLIPS_AUDIT", "VISITOR"], droppedReportTypes: [], message: undefined });
  });

  test("the lock is pending (quiet period): queued unchanged with a 'queued behind the lock' note", async () => {
    const gate = await getRtLockGateForChapter(jobsDb([]), KRONOS, at("2026-10-06T15:50:00Z"));
    const plan = planFetchNow(gate, ["PALMS", "SPONSOR"], KRONOS.timezone, at("2026-10-06T15:50:00Z"));

    expect(plan).toMatchObject({
      kind: "QUEUE",
      reportTypes: ["PALMS", "SPONSOR"],
      droppedReportTypes: [],
      message: "Queued behind the R&T lock for Wed 7 Oct (21:30 IST). If the lock succeeds, Slips Audit and PALMS will be skipped.",
      rtLock: { state: "PENDING", meetingDate: M },
    });
  });

  test("the lock is pending but the request holds nothing frozen: no note", async () => {
    const gate = await getRtLockGateForChapter(jobsDb([]), KRONOS, at("2026-10-06T15:50:00Z"));
    expect(planFetchNow(gate, ["SPONSOR"], KRONOS.timezone, at("2026-10-06T15:50:00Z"))).toMatchObject({ kind: "QUEUE", message: undefined });
  });
});
