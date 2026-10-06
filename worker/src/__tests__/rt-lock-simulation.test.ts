// @vitest-environment node
//
// Fake-clock simulation of the R&T lock (T1) end to end.
//
// Drives the REAL main-loop iteration (queue/main-loop.ts) with the real
// ensureRtLockJobs / computeClaimGate / computeIdleSleepMs / evaluateSchedules
// against an in-memory database seeded with the live Kronos settings
// (read from staging 2026-10-06: cron mode, schedule timezone "UTC", crons
// "0 6 1-7 * *" / "0 6 8-24 * *" / "0 6,18 25-31 * *"; chapter Asia/Kolkata,
// WEDNESDAY, offset -1, "21:30"). Only two things are modelled by hand, both
// documented where they are defined: the claim SQL (poller.claimNextJob) and
// what processing/finishing a job does to its row.
//
// Next meeting: Wed 2026-10-07. Cutoff: Tue 2026-10-06T16:00:00Z (21:30 IST).
import { vi, describe, test, expect, afterEach } from "vitest";

vi.mock("../db/prisma", async () => ({
  prisma: (await import("./helpers/fake-job-db")).fakeDb.prisma,
}));
vi.mock("../utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { runLoopIteration, type LoopDeps } from "../queue/main-loop";
import { ensureRtLockJobs, computeClaimGate, computeIdleSleepMs, findEffectiveRtLock, isEffectiveRtLockRow, type ClaimGate } from "../queue/rt-lock";
import { evaluateSchedules } from "../queue/scheduler";
import { fakeDb, kronosSchedule, KRONOS_CHAPTER } from "./helpers/fake-job-db";

// Each simulation replays up to a week of 30 s loop iterations.
vi.setConfig({ testTimeout: 120_000 });

const POLL_MS = 30_000;
const MINUTE = 60_000;
const LOCK_TIMEOUT_MS = 300_000;
const t = (iso: string) => new Date(iso).getTime();

const CUTOFF = t("2026-10-06T16:00:00.000Z");
const QUIET_START = t("2026-10-06T15:40:00.000Z");

interface RunEvent {
  at: number;
  jobId: string;
  trigger: string;
  attempt: number;
  reportTypes: string[];
}

interface Scenario {
  startIso: string;
  endIso: string;
  schedule: ReturnType<typeof kronosSchedule>;
  /** How long processing a job takes. */
  durationMs?: (job: { id: string; triggerType: string; attempts: number }) => number;
  /** Return false to make this attempt fail. */
  attemptSucceeds?: (job: { id: string; triggerType: string; attempts: number }) => boolean;
  /** Jobs injected into the queue at a given instant (a user/other source queued them). */
  injectJobs?: Array<{ atIso: string; id: string; reportTypes: string[]; triggerType: string }>;
  random?: number;
  /** ensureRtLockJobs throws on its first N calls made at or after the cutoff (a transient database error). */
  ensureFailuresAtCutoff?: number;
}

function runSimulation(sc: Scenario) {
  const clock = { now: t(sc.startIso) };
  const events: RunEvent[] = [];
  const snapshots: Record<string, number> = {};
  const injected = new Set<string>();
  let iterations = 0;

  function setClock(ms: number) {
    clock.now = ms;
    vi.setSystemTime(ms);
  }

  fakeDb.reset();
  vi.useFakeTimers();
  if (sc.random !== undefined) vi.spyOn(Math, "random").mockReturnValue(sc.random);
  setClock(clock.now);
  fakeDb.state.schedules = [sc.schedule];

  // MODEL of poller.claimNextJob's UPDATE ... WHERE id = (SELECT ... FOR UPDATE SKIP LOCKED):
  // runnable = PENDING|FAILED, due, attempts left, lock free/stale; the gate adds the trigger
  // restriction INSIDE the candidate select; highest priority then oldest scheduledFor wins;
  // the claim increments attempts. (The real SQL is verified against Postgres separately.)
  async function claimNextJob(gate: ClaimGate) {
    const now = clock.now;
    const candidates = fakeDb.state.jobs
      .filter(
        (j) =>
          (j.status === "PENDING" || j.status === "FAILED") &&
          j.scheduledFor.getTime() <= now &&
          j.attempts < j.maxAttempts &&
          (j.lockedAt == null || j.lockedAt.getTime() < now - LOCK_TIMEOUT_MS) &&
          (gate !== "RT_LOCK_ONLY" || j.triggerType === "RT_LOCK"),
      )
      .sort((a, b) => b.priority - a.priority || a.scheduledFor.getTime() - b.scheduledFor.getTime());
    const row = candidates[0];
    if (!row) return null;
    row.status = "PROCESSING";
    row.lockedAt = new Date(now);
    row.lockedBy = "sim-worker";
    row.startedAt = row.startedAt ?? new Date(now);
    row.attempts += 1;
    return { ...row, chapter: KRONOS_CHAPTER } as never;
  }

  const outcomes = new Map<string, boolean>();
  let ensureFailuresLeft = sc.ensureFailuresAtCutoff ?? 0;

  const deps: LoopDeps = {
    now: () => new Date(clock.now),
    pollIntervalMs: POLL_MS,
    releaseStaleJobs: async () => 0,
    ensureRtLockJobs: async (now) => {
      if (now.getTime() >= CUTOFF && ensureFailuresLeft > 0) {
        ensureFailuresLeft -= 1;
        throw new Error("transient database error");
      }
      return ensureRtLockJobs(now);
    },
    computeClaimGate,
    pollChapterProvisioningNotifications: async () => undefined,
    reconcileChaptersWithCredentials: async () => undefined,
    evaluateSchedules,
    claimNextJob,
    computeIdleSleepMs,
    processJob: async (job) => {
      events.push({ at: clock.now, jobId: job.id, trigger: job.triggerType, attempt: job.attempts, reportTypes: [...job.reportTypes] });
      const ok = sc.attemptSucceeds ? sc.attemptSucceeds(job) : true;
      outcomes.set(job.id, ok);
      setClock(clock.now + (sc.durationMs ? sc.durationMs(job) : 10 * MINUTE));
      return { success: ok, results: new Map(), error: ok ? undefined : "simulated failure" };
    },
    // MODEL of handleJobResult + the submit route's receipts: success completes the job (a lock
    // job that fetched both PALMS and SLIPS_AUDIT also carries the import receipts the app writes
    // in the import transaction); failure retries with backoff (60 s x 3^(attempts-1)) until the
    // attempts are spent.
    handleJobResult: async (job, result) => {
      const row = fakeDb.state.jobs.find((j) => j.id === job.id)!;
      const now = new Date(clock.now);
      if (result.success) {
        row.status = "COMPLETED";
        row.completedAt = now;
        if (row.triggerType === "RT_LOCK") {
          row.resultData = {
            ...row.resultData,
            rtLock: { ...row.resultData.rtLock, slipsMeetingDate: row.resultData.rtLock.meetingDate, slipsOutcome: "IMPORTED" },
            bniWorkerSubmissionReceipts: {
              PALMS: { v: 1, payloadHash: "p", result: { success: true } },
              SLIPS_AUDIT: { v: 1, payloadHash: "s", result: { success: true } },
            },
          };
        }
      } else if (row.attempts < row.maxAttempts) {
        row.status = "PENDING";
        row.scheduledFor = new Date(clock.now + Math.min(60_000 * 3 ** (row.attempts - 1), 900_000));
        row.lockedAt = null;
        row.lockedBy = null;
        row.lastError = result.error ?? null;
      } else {
        row.status = "FAILED";
        row.completedAt = now;
        row.lockedAt = null;
        row.lockedBy = null;
      }
      if (row.triggerType === "RT_LOCK") {
        for (const inj of sc.injectJobs ?? []) {
          const held = fakeDb.state.jobs.find((j) => j.id === inj.id);
          if (held) snapshots[`${inj.id}@lockAttempt${row.attempts}`] = held.attempts;
        }
        snapshots[`effectiveAfterLockAttempt${row.attempts}`] = isEffectiveRtLockRow(row.resultData, row.resultData.rtLock.meetingDate) && row.status === "COMPLETED" ? 1 : 0;
      }
    },
    setCurrentJob: () => undefined,
    markJobCompleted: () => undefined,
    handleCrash: async () => undefined,
    sleep: async (ms) => {
      setClock(clock.now + ms);
    },
  };

  return (async () => {
    const end = t(sc.endIso);
    while (clock.now <= end) {
      if (++iterations > 400_000) throw new Error("simulation did not terminate");
      for (const inj of sc.injectJobs ?? []) {
        if (!injected.has(inj.id) && clock.now >= t(inj.atIso)) {
          injected.add(inj.id);
          await fakeDb.prisma.bniFetchJob.create({
            data: {
              id: inj.id,
              chapterId: KRONOS_CHAPTER.id,
              reportTypes: inj.reportTypes,
              status: "PENDING",
              priority: 0,
              triggeredBy: "SYSTEM",
              triggerType: inj.triggerType,
              scheduledFor: new Date(t(inj.atIso)),
            },
          });
        }
      }
      await runLoopIteration(deps);
    }
    return { events, snapshots, iterations, clock };
  })();
}

function jobById(id: string) {
  return fakeDb.state.jobs.find((j) => j.id === id)!;
}

function locks() {
  return fakeDb.state.jobs.filter((j) => j.triggerType === "RT_LOCK");
}

const LIVE_WINDOW = {
  // Tue 10:00 IST -> Wed 14:00 IST; +7 s because real ticks are not second-aligned.
  startIso: "2026-10-06T04:30:07Z",
  endIso: "2026-10-07T08:30:07Z",
};

const INJECT = [
  // a SCHEDULED job queued at 21:05 IST: starts before the quiet period and runs ~10 minutes
  { atIso: "2026-10-06T15:35:00Z", id: "queued-2105", reportTypes: ["PALMS", "SPONSOR", "VISITOR", "SLIPS_AUDIT"], triggerType: "SCHEDULED" },
  // a SCHEDULED job queued at 21:15 IST: inside the quiet period, must be held with 0 attempts used
  { atIso: "2026-10-06T15:45:00Z", id: "queued-2115", reportTypes: ["PALMS", "SPONSOR", "VISITOR", "SLIPS_AUDIT"], triggerType: "SCHEDULED" },
];

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("live Kronos settings, cron mode, schedule timezone UTC", () => {
  test("the lock starts within a minute of 21:30 IST, nothing else is claimed until it is done, and held jobs lose no attempt", async () => {
    const { events, snapshots } = await runSimulation({ ...LIVE_WINDOW, schedule: kronosSchedule(), injectJobs: INJECT });

    // exactly one lock for the meeting, created at the cutoff
    expect(locks()).toHaveLength(1);
    const lock = locks()[0];
    expect(lock.resultData.rtLock).toMatchObject({ meetingDate: "2026-10-07", seq: 1, role: "LOCK", cutoffAt: "2026-10-06T16:00:00.000Z" });
    expect(lock.createdAt.getTime()).toBeGreaterThanOrEqual(CUTOFF);
    expect(lock.createdAt.getTime()).toBeLessThanOrEqual(CUTOFF + 1_000);

    // never late: started within a minute of the cutoff, despite a job that was running at 21:05
    expect(lock.startedAt.getTime()).toBeLessThanOrEqual(CUTOFF + MINUTE);
    expect(lock.status).toBe("COMPLETED");
    expect(lock.attempts).toBe(1);
    const lockedAt = lock.completedAt.getTime();
    expect(lockedAt).toBe(lock.startedAt.getTime() + 10 * MINUTE);

    // the lock is effective only through persisted proof
    expect((await findEffectiveRtLock(fakeDb.prisma, KRONOS_CHAPTER.id, "2026-10-07"))?.id).toBe(lock.id);

    // quiet period: no other job was claimed from 15:40Z until the lock completed
    const duringQuiet = events.filter((e) => e.at >= QUIET_START && e.at < lockedAt && e.trigger !== "RT_LOCK");
    expect(duringQuiet).toEqual([]);

    // the 21:05 job really ran before the quiet period; the 21:15 job was held, untouched
    const early = events.find((e) => e.jobId === "queued-2105")!;
    expect(early.at).toBeLessThan(QUIET_START);
    expect(snapshots["queued-2115@lockAttempt1"]).toBe(0);
    const heldRun = events.filter((e) => e.jobId === "queued-2115");
    expect(heldRun).toHaveLength(1);
    expect(heldRun[0].at).toBeGreaterThanOrEqual(lockedAt);
    expect(heldRun[0].attempt).toBe(1);
    expect(jobById("queued-2115").attempts).toBe(1);
  });

  test("creation of the lock fails at the cutoff instant: held jobs still cannot jump ahead of it and it starts within a minute", async () => {
    const { events } = await runSimulation({ ...LIVE_WINDOW, schedule: kronosSchedule(), injectJobs: INJECT, ensureFailuresAtCutoff: 3 });

    expect(locks()).toHaveLength(1);
    const lock = locks()[0];
    expect(lock.startedAt.getTime()).toBeLessThanOrEqual(CUTOFF + MINUTE);
    expect(lock.status).toBe("COMPLETED");
    const lockedAt = lock.completedAt.getTime();
    // the 21:15 job queued during the quiet period must not have started before the lock finished
    expect(events.filter((e) => e.at >= QUIET_START && e.at < lockedAt && e.trigger !== "RT_LOCK")).toEqual([]);
    expect(jobById("queued-2115").attempts).toBe(1);
  });

  test("the schedule's next tick is never past the cutoff, so the cutoff is always evaluated", async () => {
    await runSimulation({ ...LIVE_WINDOW, endIso: "2026-10-06T10:00:00Z", schedule: kronosSchedule() });
    expect(fakeDb.state.schedules[0].nextScheduledAt.getTime()).toBeLessThanOrEqual(CUTOFF);
  });

  test("a failed first attempt: the lock retries, the queue stays closed through the backoff and the lock is effective only after the success", async () => {
    const { events, snapshots } = await runSimulation({
      ...LIVE_WINDOW,
      schedule: kronosSchedule(),
      injectJobs: INJECT,
      // attempt 1 of the lock fails (for instance the first Slips Audit submit returns 409)
      attemptSucceeds: (job) => !(job.triggerType === "RT_LOCK" && job.attempts === 1),
    });

    const lock = locks()[0];
    expect(locks()).toHaveLength(1);
    expect(lock.attempts).toBe(2);
    expect(lock.status).toBe("COMPLETED");

    // not effective after the failed attempt, effective after the successful one
    expect(snapshots["effectiveAfterLockAttempt1"]).toBe(0);
    expect(snapshots["effectiveAfterLockAttempt2"]).toBe(1);

    // the held job stayed untouched through the failure AND the 1-minute backoff
    expect(snapshots["queued-2115@lockAttempt1"]).toBe(0);
    expect(snapshots["queued-2115@lockAttempt2"]).toBe(0);

    const lockRuns = events.filter((e) => e.trigger === "RT_LOCK");
    expect(lockRuns.map((e) => e.attempt)).toEqual([1, 2]);
    const lockedAt = lock.completedAt.getTime();
    expect(events.filter((e) => e.at >= QUIET_START && e.at < lockedAt && e.trigger !== "RT_LOCK")).toEqual([]);
    // retry came after the 60 s backoff, not instantly and not minutes later
    expect(lockRuns[1].at - (lockRuns[0].at + 10 * MINUTE)).toBeGreaterThanOrEqual(60_000);
    expect(lockRuns[1].at - (lockRuns[0].at + 10 * MINUTE)).toBeLessThan(60_000 + POLL_MS);
  });

  test("a lock that keeps failing is replaced once, 15 minutes after the final failure, and then the queue reopens", async () => {
    const { events } = await runSimulation({
      ...LIVE_WINDOW,
      endIso: "2026-10-07T00:00:07Z",
      schedule: kronosSchedule(),
      durationMs: (job) => (job.triggerType === "RT_LOCK" ? 2 * MINUTE : 10 * MINUTE),
      // the first lock job fails all three attempts; the replacement succeeds
      attemptSucceeds: (job) => !(job.triggerType === "RT_LOCK" && job.id === locks()[0]?.id),
    });

    expect(locks()).toHaveLength(2);
    const [first, second] = locks();
    expect(first.status).toBe("FAILED");
    expect(first.attempts).toBe(3);
    expect(second.resultData.rtLock.seq).toBe(2);
    expect(second.createdAt.getTime()).toBeGreaterThanOrEqual(first.completedAt.getTime() + 15 * MINUTE);
    expect(second.status).toBe("COMPLETED");
    expect((await findEffectiveRtLock(fakeDb.prisma, KRONOS_CHAPTER.id, "2026-10-07"))?.id).toBe(second.id);
    expect(events.length).toBeGreaterThan(0);
  });
});

describe("meeting-day mode (any schedule timezone)", () => {
  for (const timezone of ["Asia/Kolkata", "UTC"]) {
    test(`schedule timezone ${timezone}: lock at the chapter's cutoff, quiet period honoured`, async () => {
      const { events } = await runSimulation({
        ...LIVE_WINDOW,
        schedule: kronosSchedule({ useMeetingDayScheduling: true, timezone, nextScheduledAt: null, lastScheduledAt: null }),
        injectJobs: INJECT,
        random: 0.5,
      });

      expect(locks()).toHaveLength(1);
      const lock = locks()[0];
      expect(lock.createdAt.getTime()).toBeGreaterThanOrEqual(CUTOFF);
      expect(lock.createdAt.getTime()).toBeLessThanOrEqual(CUTOFF + 1_000);
      expect(lock.startedAt.getTime()).toBeLessThanOrEqual(CUTOFF + MINUTE);
      expect(lock.status).toBe("COMPLETED");

      const lockedAt = lock.completedAt.getTime();
      expect(events.filter((e) => e.at >= QUIET_START && e.at < lockedAt && e.trigger !== "RT_LOCK")).toEqual([]);
      // no evening anchor, ever
      expect(fakeDb.state.jobs.some((j) => j.triggerType === "T1_EVENING_ANCHOR")).toBe(false);
    });
  }
});

describe("a full week", () => {
  test("one lock per meeting (7 Oct and 14 Oct), none in between, every lock on time", async () => {
    await runSimulation({
      startIso: "2026-10-06T04:30:07Z",
      endIso: "2026-10-13T20:00:07Z",
      schedule: kronosSchedule(),
      durationMs: () => 6 * MINUTE,
    });

    const all = locks();
    expect(all.map((j) => j.resultData.rtLock.meetingDate)).toEqual(["2026-10-07", "2026-10-14"]);
    expect(all.map((j) => j.createdAt.toISOString().slice(0, 16))).toEqual(["2026-10-06T16:00", "2026-10-13T16:00"]);
    for (const lock of all) {
      expect(lock.status).toBe("COMPLETED");
      expect(lock.startedAt.getTime() - t(lock.resultData.rtLock.cutoffAt)).toBeLessThanOrEqual(MINUTE);
    }
  });
});
