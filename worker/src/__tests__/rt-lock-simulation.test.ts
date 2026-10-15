import type { ClaimedJob } from "../queue/poller";
import { capturedClaim } from "./helpers/fake-job-db";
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
// what processing a job does (the browser download and the app's import
// transaction). Finishing a job is NOT modelled: the REAL handleJobResult,
// mergeWorkerResultData, completeJob and rescheduleJob run, so a lock only
// becomes effective if the production completion path stamps the proof the
// predicate needs (rtLock.slipsMeetingDate / slipsOutcome). An earlier version
// of this file faked that stamp and so hid that no production code wrote it.
// The T3 claim filter (applyRtLockToClaimedJob) is the REAL one as well: what a
// job fetches after the lock is whatever survives it, and a job claimed while no
// lock is effective can be promoted by the real completion path.
//
// Next meeting: Wed 2026-10-07. Cutoff: Tue 2026-10-06T16:00:00Z (21:30 IST).
import { vi, describe, test, expect, afterEach } from "vitest";

vi.mock("../db/prisma", async () => ({
  prisma: (await import("./helpers/fake-job-db")).fakeDb.prisma,
}));
vi.mock("../utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
// processor.ts imports the browser stack; the simulation never reaches it (processJob is modelled).
vi.mock("../browser/manager", () => ({ BrowserManager: class {} }));
vi.mock("../browser/bni-login", () => ({ loginToBniConnect: vi.fn(), isSessionValid: vi.fn() }));
vi.mock("../browser/report-download", () => ({ downloadReport: vi.fn() }));
vi.mock("../crypto/credentials", () => ({ decryptCredentials: vi.fn() }));

import type { BniReportType } from "@prisma/client";
import type { DownloadResult } from "../browser/report-download";
import { logger } from "../utils/logger";
import { runLoopIteration, type LoopDeps } from "../queue/main-loop";
import { handleJobResult } from "../queue/processor";
import { config } from "../config";
import { applyRtLockToClaimedJob, ensureRtLockJobs, computeClaimGate, computeIdleSleepMs, findEffectiveRtLock, isEffectiveRtLockRow, type ClaimGate } from "../queue/rt-lock";
import { evaluateSchedules } from "../queue/scheduler";
import { fakeDb, kronosSchedule, KRONOS_CHAPTER } from "./helpers/fake-job-db";

// Each simulation replays up to a week of 30 s loop iterations.
vi.setConfig({ testTimeout: 120_000 });

const LEGACY_LEASE = config.lockTimeoutMs;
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
  config.lockTimeoutMs = 24 * 60 * 60_000;
  for (const fn of [logger.info, logger.warn, logger.error, logger.debug]) vi.mocked(fn).mockClear();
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
    row.lockedBy = config.workerId;
    row.startedAt = row.startedAt ?? new Date(now);
    row.attempts += 1;
    return capturedClaim({ ...row, chapter: KRONOS_CHAPTER }) as ClaimedJob;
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
    applyRtLockToClaimedJob,
    computeIdleSleepMs,
    // MODEL of processJob for one attempt: what the download returns and what the app's import
    // transaction (the submit route) persists. A successful lock attempt downloads PALMS and, in
    // strict mode, the Slips Audit row for exactly the lock's meeting (the meeting date passed as
    // the 4th downloadReport argument), and the app writes both import receipts. A failed attempt
    // writes nothing (the submit's transaction rolled back).
    processJob: async (job) => {
      events.push({ at: clock.now, jobId: job.id, trigger: job.triggerType, attempt: job.attempts, reportTypes: [...job.reportTypes] });
      const ok = sc.attemptSucceeds ? sc.attemptSucceeds(job) : true;
      outcomes.set(job.id, ok);
      setClock(clock.now + (sc.durationMs ? sc.durationMs(job) : 10 * MINUTE));
      const results = new Map<BniReportType, DownloadResult>();
      // What a successful attempt imports: the lock job (always) and a promotion candidate (the claim
      // filter set rtLockTarget: inside the window, no effective lock, Slips Audit in its types) read
      // Slips Audit strictly for that meeting; the app writes the import receipts of the types that
      // survived the claim filter. Every other job just "succeeds".
      const lockTarget: string | null | undefined =
        job.triggerType === "RT_LOCK" ? fakeDb.state.jobs.find((j) => j.id === job.id)!.resultData.rtLock.meetingDate : job.rtLockTarget;
      if (ok && lockTarget) {
        const row = fakeDb.state.jobs.find((j) => j.id === job.id)!;
        const receipts: Record<string, unknown> = { ...(row.resultData?.bniWorkerSubmissionReceipts ?? {}) };
        if (job.reportTypes.includes("PALMS")) {
          results.set("PALMS", { success: true, reportType: "PALMS", htmlContent: "<palms/>" });
          receipts.PALMS = { v: 1, payloadHash: "p", result: { success: true } };
        }
        if (job.reportTypes.includes("SLIPS_AUDIT")) {
          results.set("SLIPS_AUDIT", {
            success: true,
            reportType: "SLIPS_AUDIT",
            htmlContent: "<slips/>",
            slipsOutcome: "IMPORTED",
            slipsMeetingDate: lockTarget,
          });
          receipts.SLIPS_AUDIT = { v: 1, payloadHash: "s", result: { success: true } };
        }
        row.resultData = { ...(row.resultData ?? {}), bniWorkerSubmissionReceipts: receipts };
      }
      return { success: ok, results, error: ok ? undefined : "simulated failure" };
    },
    // The REAL handleJobResult (merge, stamp, complete, or reschedule with backoff), followed by
    // bookkeeping for the assertions below.
    handleJobResult: async (job, result) => {
      await handleJobResult(job, result);
      const row = fakeDb.state.jobs.find((j) => j.id === job.id)!;
      if (row.triggerType === "RT_LOCK") {
        for (const inj of sc.injectJobs ?? []) {
          const held = fakeDb.state.jobs.find((j) => j.id === inj.id);
          if (held) snapshots[`${inj.id}@lockAttempt${row.attempts}`] = held.attempts;
        }
        snapshots[`effectiveAfterLockAttempt${row.attempts}`] =
          row.status === "COMPLETED" && isEffectiveRtLockRow(row.resultData, row.resultData.rtLock.meetingDate) ? 1 : 0;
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
  config.lockTimeoutMs = LEGACY_LEASE;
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

    // the lock is effective only through persisted proof, and the proof was written by the
    // production completion path (this simulation runs the real handleJobResult), not by the model
    expect(lock.resultData.rtLock).toMatchObject({ slipsMeetingDate: "2026-10-07", slipsOutcome: "IMPORTED" });
    expect((await findEffectiveRtLock(fakeDb.prisma, KRONOS_CHAPTER.id, "2026-10-07"))?.id).toBe(lock.id);
    // so the gate stays open, no replacement lock is created 15 minutes later, and nothing is
    // logged as an exhausted lock (the review finding: a fully successful job was never effective)
    expect(logger.error).not.toHaveBeenCalledWith("RT lock exhausted for meeting", expect.anything());
    expect(logger.warn).not.toHaveBeenCalledWith("RT lock job completed but is not an effective lock", expect.anything());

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

// ---------------------------------------------------------------------------
// R&T is frozen after the lock (was: "SHIP GATE: T1 needs T3").
//
// T1 alone only ORDERED the queue around the lock: an ordinary job claimed after it still imported
// PALMS and SLIPS_AUDIT, which breaks the owner rule "nothing after the lock may change the R&T data".
// T3 closes it with the claim-time filter (applyRtLockToClaimedJob), the same filter when jobs are
// created, and the submit-route guard. These scenarios are what the live Kronos settings do; the first
// three were test.fails while the gap existed and are plain tests now.
// See docs/plans/2026-10-06-rt-lock-t1-t3-ship-gate.md.
// ---------------------------------------------------------------------------
describe("no PALMS / SLIPS_AUDIT import after the lock (T3 closed the T1 ship gate)", () => {
  const WINDOW_END_7_OCT = t("2026-10-07T18:29:59.999Z");
  const WINDOW_END_14_OCT = t("2026-10-14T18:29:59.999Z");

  /** Jobs other than the lock that start AFTER it finished, inside the window, and import locked types. */
  function lockedTypeRunsAfterLock(events: RunEvent[], windowEnd: number) {
    const lock = locks()[0];
    const lockedAt = lock.completedAt.getTime();
    return events.filter(
      (e) =>
        e.trigger !== "RT_LOCK" &&
        e.at >= lockedAt &&
        e.at <= windowEnd &&
        e.reportTypes.some((type) => type === "PALMS" || type === "SLIPS_AUDIT"),
    );
  }

  test("cron mode, live Kronos: the Wed 06:00Z (11:30 IST) daily job runs, but only for [SPONSOR, VISITOR]", async () => {
    const { events } = await runSimulation({ ...LIVE_WINDOW, schedule: kronosSchedule() });

    expect(locks()).toHaveLength(1);
    expect(lockedTypeRunsAfterLock(events, WINDOW_END_7_OCT)).toEqual([]);
    const wednesday = events.find((e) => e.trigger === "SCHEDULED" && e.at >= t("2026-10-07T06:00:00Z"));
    expect(wednesday?.reportTypes.slice().sort()).toEqual(["SPONSOR", "VISITOR"]);
    // the dropped types are on the job, from the moment it was created
    const job = fakeDb.state.jobs.find((j) => j.triggerType === "SCHEDULED" && j.createdAt.getTime() >= t("2026-10-07T06:00:00Z"))!;
    expect(job.resultData.rtLockSkipped).toMatchObject({ stage: "CREATE", dropped: ["PALMS", "SLIPS_AUDIT"] });
  });

  test("cron mode, next week: the Tue 13 Oct 16:00Z cutoff tick queues a 4-type job behind the lock, and the claim filter reduces it to [SPONSOR, VISITOR]", async () => {
    const { events } = await runSimulation({
      startIso: "2026-10-13T15:00:07Z",
      endIso: "2026-10-14T08:30:07Z",
      // state after the Wed 7 Oct 06:00Z tick: next tick is the 13 Oct cutoff
      schedule: kronosSchedule({
        lastScheduledAt: new Date("2026-10-07T06:00:07Z"),
        nextScheduledAt: new Date("2026-10-13T16:00:00Z"),
      }),
    });

    expect(locks()).toHaveLength(1);
    expect(lockedTypeRunsAfterLock(events, WINDOW_END_14_OCT)).toEqual([]);
    const tick = events.find((e) => e.trigger === "SCHEDULED" && e.at >= t("2026-10-13T16:00:00Z"));
    expect(tick?.reportTypes.slice().sort()).toEqual(["SPONSOR", "VISITOR"]);
    // it was created in full (the lock did not exist yet) and was reduced at claim time
    const job = fakeDb.state.jobs.find((j) => j.triggerType === "SCHEDULED" && j.createdAt.getTime() >= t("2026-10-13T16:00:00Z"))!;
    expect(job.resultData.rtLockSkipped).toMatchObject({ stage: "CLAIM", dropped: ["PALMS", "SLIPS_AUDIT"] });
  });

  test("meeting-day mode: no Slips Audit job is queued behind the lock any more, all the way through the meeting day", async () => {
    const { events } = await runSimulation({
      ...LIVE_WINDOW,
      schedule: kronosSchedule({ useMeetingDayScheduling: true, timezone: "Asia/Kolkata", nextScheduledAt: null, lastScheduledAt: null }),
      random: 0.5,
    });

    expect(locks()).toHaveLength(1);
    expect(lockedTypeRunsAfterLock(events, WINDOW_END_7_OCT)).toEqual([]);
    const lockedAt = locks()[0].completedAt.getTime();
    // nothing at all is created between the lock and the end of the window (the profile fetch is suppressed too)
    expect(fakeDb.state.jobs.filter((j) => j.triggerType !== "RT_LOCK" && j.createdAt.getTime() >= lockedAt && j.createdAt.getTime() <= WINDOW_END_7_OCT)).toEqual([]);
  });

  test("a manual job queued after the lock loses PALMS and SLIPS_AUDIT and runs the rest", async () => {
    const { events } = await runSimulation({
      ...LIVE_WINDOW,
      schedule: kronosSchedule(),
      injectJobs: [{ atIso: "2026-10-06T17:00:00Z", id: "manual-after", reportTypes: ["PALMS", "SPONSOR", "SLIPS_AUDIT", "VISITOR"], triggerType: "MANUAL" }],
    });

    const ran = events.find((e) => e.jobId === "manual-after");
    expect(ran?.reportTypes.slice().sort()).toEqual(["SPONSOR", "VISITOR"]);
    expect(jobById("manual-after").reportTypes.slice().sort()).toEqual(["SPONSOR", "VISITOR"]);
    expect(jobById("manual-after").status).toBe("COMPLETED");
  });

  test("a manual Slips Audit-only job queued after the lock completes at claim without ever running", async () => {
    const { events } = await runSimulation({
      ...LIVE_WINDOW,
      schedule: kronosSchedule(),
      injectJobs: [{ atIso: "2026-10-06T17:00:00Z", id: "manual-slips", reportTypes: ["SLIPS_AUDIT"], triggerType: "MANUAL" }],
    });

    expect(events.some((e) => e.jobId === "manual-slips")).toBe(false);
    expect(jobById("manual-slips").status).toBe("COMPLETED");
    expect(jobById("manual-slips").reportTypes).toEqual([]);
  });
});

describe("when the lock job itself fails, the first successful run with PALMS and SLIPS_AUDIT becomes the lock", () => {
  // The lock job fails every attempt; a manual 4-type job queued during the retries runs as soon as the gate reopens,
  // which is before the one replacement lock job would be created (15 minutes after the final failure).
  const lockAlwaysFails = (job: { triggerType: string }) => job.triggerType !== "RT_LOCK";

  test("the manual job is promoted, later jobs lose PALMS and SLIPS_AUDIT, and the lock time is the manual job's completion", async () => {
    const { events } = await runSimulation({
      ...LIVE_WINDOW,
      schedule: kronosSchedule(),
      durationMs: (job) => (job.triggerType === "RT_LOCK" ? 2 * MINUTE : 8 * MINUTE),
      attemptSucceeds: lockAlwaysFails,
      injectJobs: [{ atIso: "2026-10-06T16:05:00Z", id: "manual-1", reportTypes: ["PALMS", "SPONSOR", "SLIPS_AUDIT", "VISITOR"], triggerType: "MANUAL" }],
    });

    // the promotion makes the replacement lock job unnecessary: none is created
    expect(locks()).toHaveLength(1);
    expect(locks()[0].status).toBe("FAILED");

    const manual = jobById("manual-1");
    expect(manual.status).toBe("COMPLETED");
    expect(manual.resultData.rtLock).toMatchObject({ meetingDate: "2026-10-07", role: "PROMOTED", promotedFromTriggerType: "MANUAL", slipsMeetingDate: "2026-10-07" });
    expect(manual.startedAt.getTime()).toBeGreaterThanOrEqual(CUTOFF);
    const lock = await findEffectiveRtLock(fakeDb.prisma, KRONOS_CHAPTER.id, "2026-10-07");
    expect(lock?.id).toBe("manual-1");
    expect(lock?.completedAt.getTime()).toBe(manual.completedAt.getTime());

    // everything that ran after it, through the meeting day, had PALMS and SLIPS_AUDIT dropped
    const after = events.filter((e) => e.at >= manual.completedAt.getTime() && e.trigger !== "RT_LOCK");
    expect(after.length).toBeGreaterThan(0);
    expect(after.filter((e) => e.reportTypes.some((x) => x === "PALMS" || x === "SLIPS_AUDIT"))).toEqual([]);
  });
});
