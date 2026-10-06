// @vitest-environment node
//
// R&T lock (T3) — keep the queue from filling with jobs the claim filter would gut.
//
// Once the lock for meeting M is effective, no job may fetch PALMS or SLIPS_AUDIT for M until the
// meeting day ends. The claim filter (rt-lock-claim.test.ts) is the structural guarantee; these tests
// pin the creation side, in the live Kronos configuration (cron mode, schedule timezone "UTC",
// chapter Asia/Kolkata, WEDNESDAY, offset -1, "21:30"):
//   - cron mode, Wed 06:00Z (11:30 IST): the daily job is created as [SPONSOR, VISITOR], and the
//     dropped types are recorded on it (resultData.rtLockSkipped, stage CREATE);
//   - meeting-day mode: inside the window nothing is queued at all (the post-cutoff Slips Audit cadence
//     is gone);
//   - before the lock is effective nothing is dropped, because the lock may still fail and the job
//     may then become the lock (promotion).
import { vi, describe, test, expect, beforeEach, afterEach } from "vitest";

vi.mock("../db/prisma", async () => ({
  prisma: (await import("./helpers/fake-job-db")).fakeDb.prisma,
}));
vi.mock("../utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { logger } from "../utils/logger";
import { evaluateSchedules } from "../queue/scheduler";
import { applyRtLockToNewJob } from "../queue/rt-lock";
import { fakeDb, kronosSchedule, KRONOS_CHAPTER, effectiveLockJob, rtLockJob } from "./helpers/fake-job-db";

const M = "2026-10-07";
const at = (iso: string) => new Date(iso);
const LOCK_DONE = at("2026-10-06T16:11:00Z");

/** Cron-mode live row, as it is after the Tue cutoff tick: next cron slot is Wed 06:00Z. */
function cronAfterCutoffTick(overrides: Record<string, unknown> = {}) {
  return kronosSchedule({
    lastScheduledAt: at("2026-10-06T16:00:00.500Z"),
    nextScheduledAt: at("2026-10-07T06:00:00Z"),
    ...overrides,
  });
}

function meetingDaySchedule(overrides: Record<string, unknown> = {}) {
  return kronosSchedule({
    useMeetingDayScheduling: true,
    timezone: "Asia/Kolkata",
    lastScheduledAt: at("2026-10-06T10:00:00Z"),
    nextScheduledAt: at("2026-10-06T16:00:00Z"),
    ...overrides,
  });
}

function jobsCreated() {
  return fakeDb.state.jobs.filter((j) => j.triggerType === "SCHEDULED") as Array<{ reportTypes: string[]; resultData: any; priority: number }>;
}

beforeEach(() => {
  fakeDb.reset();
  vi.useFakeTimers();
  for (const fn of [logger.info, logger.warn, logger.error, logger.debug]) vi.mocked(fn).mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("cron mode (live Kronos row)", () => {
  test("11. Wed 06:00:07Z with an effective lock: the daily job is created as [SPONSOR, VISITOR] and records what was left out", async () => {
    vi.setSystemTime(at("2026-10-07T06:00:07Z"));
    fakeDb.state.schedules = [cronAfterCutoffTick()];
    fakeDb.state.jobs.push(effectiveLockJob({ meetingDate: M, completedAt: LOCK_DONE }));

    await evaluateSchedules();

    const [job] = jobsCreated();
    expect(jobsCreated()).toHaveLength(1);
    expect(job.reportTypes).toEqual(["SPONSOR", "VISITOR"]);
    expect(job.priority).toBe(0);
    expect(job.resultData).toEqual({
      rtLockSkipped: {
        v: 1,
        stage: "CREATE",
        meetingDate: M,
        lockJobId: "lock-effective",
        lockedAt: LOCK_DONE.toISOString(),
        dropped: ["PALMS", "SLIPS_AUDIT"],
        at: "2026-10-07T06:00:07.000Z",
      },
    });
    expect(logger.info).toHaveBeenCalledWith(
      "R&T locked: left report types out of new job",
      expect.objectContaining({ chapterId: KRONOS_CHAPTER.id, meetingDate: M, dropped: ["PALMS", "SLIPS_AUDIT"], remaining: ["SPONSOR", "VISITOR"] }),
    );
    // the schedule still advances to next week's cutoff tick
    expect(fakeDb.state.schedules[0].nextScheduledAt.toISOString()).toBe("2026-10-13T16:00:00.000Z");
  });

  test("a schedule that only fetches PALMS and Slips Audit creates no job at all once locked, and still advances", async () => {
    vi.setSystemTime(at("2026-10-07T06:00:07Z"));
    fakeDb.state.schedules = [cronAfterCutoffTick({ autoFetchSponsor: false })];
    fakeDb.state.jobs.push(effectiveLockJob({ meetingDate: M, completedAt: LOCK_DONE }));

    await evaluateSchedules();

    expect(jobsCreated()).toHaveLength(0);
    expect(logger.info).toHaveBeenCalledWith(
      "R&T locked: no report types left for new job, not created",
      expect.objectContaining({ chapterId: KRONOS_CHAPTER.id, meetingDate: M, dropped: ["PALMS", "SLIPS_AUDIT"] }),
    );
    expect(fakeDb.state.schedules[0].nextScheduledAt.toISOString()).toBe("2026-10-13T16:00:00.000Z");
  });

  test("with no effective lock (it failed) nothing is dropped: the job may still become the lock", async () => {
    vi.setSystemTime(at("2026-10-07T06:00:07Z"));
    fakeDb.state.schedules = [cronAfterCutoffTick()];
    fakeDb.state.jobs.push(rtLockJob({ id: "lock-failed", status: "FAILED", attempts: 3, completedAt: at("2026-10-06T16:30:00Z") }));

    await evaluateSchedules();

    const [job] = jobsCreated();
    expect(job.reportTypes.slice().sort()).toEqual(["PALMS", "SLIPS_AUDIT", "SPONSOR", "VISITOR"]);
    expect(job.resultData).toBeNull();
  });

  test("a lock job that is still unfinished is not an effective lock: the job is created in full (the claim filter decides later)", async () => {
    vi.setSystemTime(at("2026-10-06T16:00:00.500Z")); // the 13 Oct-style cutoff tick: lock created in the same loop iteration
    fakeDb.state.schedules = [
      kronosSchedule({ lastScheduledAt: at("2026-10-05T06:00:26Z"), nextScheduledAt: at("2026-10-06T16:00:00Z") }),
    ];
    fakeDb.state.jobs.push(rtLockJob({ id: "lock-pending", status: "PENDING" }));

    await evaluateSchedules();

    const [job] = jobsCreated();
    expect(job.reportTypes.slice().sort()).toEqual(["PALMS", "SLIPS_AUDIT", "SPONSOR", "VISITOR"]);
  });

  test("a lock for another meeting does not drop anything", async () => {
    vi.setSystemTime(at("2026-10-07T06:00:07Z"));
    fakeDb.state.schedules = [cronAfterCutoffTick()];
    fakeDb.state.jobs.push(effectiveLockJob({ id: "old", meetingDate: "2026-09-30", completedAt: at("2026-09-29T16:11:00Z") }));

    await evaluateSchedules();

    expect(jobsCreated()[0].reportTypes.slice().sort()).toEqual(["PALMS", "SLIPS_AUDIT", "SPONSOR", "VISITOR"]);
  });

  test("outside the window the lock no longer applies: Thu 8 Oct 06:00Z creates the full job", async () => {
    vi.setSystemTime(at("2026-10-08T06:00:07Z"));
    fakeDb.state.schedules = [
      kronosSchedule({ lastScheduledAt: at("2026-10-07T06:00:07Z"), nextScheduledAt: at("2026-10-08T06:00:00Z") }),
    ];
    fakeDb.state.jobs.push(effectiveLockJob({ meetingDate: M, completedAt: LOCK_DONE }));

    await evaluateSchedules();

    expect(jobsCreated()[0].reportTypes.slice().sort()).toEqual(["PALMS", "SLIPS_AUDIT", "SPONSOR", "VISITOR"]);
    expect(jobsCreated()[0].resultData).toBeNull();
  });

  test("a failing lock lookup creates nothing and leaves the schedule due, so the next iteration retries", async () => {
    vi.setSystemTime(at("2026-10-07T06:00:07Z"));
    fakeDb.state.schedules = [cronAfterCutoffTick()];
    fakeDb.prisma.bniFetchJob.findMany.mockRejectedValueOnce(new Error("db down"));

    await evaluateSchedules();

    expect(jobsCreated()).toHaveLength(0);
    expect(fakeDb.state.schedules[0].nextScheduledAt.toISOString()).toBe("2026-10-07T06:00:00.000Z"); // unchanged: still due
    expect(logger.error).toHaveBeenCalledWith("Error evaluating schedule", expect.objectContaining({ error: "db down" }));
  });
});

describe("meeting-day mode: the post-cutoff Slips Audit cadence is removed", () => {
  test.each([
    ["Tue 22:00 IST (cutoff passed), lock effective", "2026-10-06T16:30:00Z", true],
    ["Tue 22:00 IST (cutoff passed), lock not effective yet", "2026-10-06T16:30:00Z", false],
    ["Wed 08:00 IST, lock effective", "2026-10-07T02:30:00Z", true],
    ["Wed 14:00 IST, lock failed", "2026-10-07T08:30:00Z", false],
  ])("10. %s: no job is created", async (_label, iso, lockEffective) => {
    vi.setSystemTime(at(iso));
    fakeDb.state.schedules = [meetingDaySchedule({ nextScheduledAt: at(new Date(at(iso).getTime() - 60_000).toISOString()) })];
    if (lockEffective) fakeDb.state.jobs.push(effectiveLockJob({ meetingDate: M, completedAt: LOCK_DONE }));

    await evaluateSchedules();

    expect(fakeDb.state.jobs.filter((j) => j.triggerType === "SCHEDULED")).toHaveLength(0);
    expect(fakeDb.state.jobs.filter((j) => j.triggerType === "T1_EVENING_ANCHOR")).toHaveLength(0);
    // still advances, and never past the next cutoff
    expect(fakeDb.state.schedules[0].lastScheduledAt.toISOString()).toBe(at(iso).toISOString());
  });

  test("before the cutoff the full cadence is unchanged (Tue 20:00 IST, 14:30Z)", async () => {
    vi.setSystemTime(at("2026-10-06T14:30:00Z"));
    fakeDb.state.schedules = [meetingDaySchedule({ nextScheduledAt: at("2026-10-06T14:00:00Z") })];

    await evaluateSchedules();

    const types = fakeDb.state.jobs.filter((j) => j.triggerType === "SCHEDULED").map((j) => j.reportTypes.slice().sort());
    expect(types).toContainEqual(["PALMS", "SLIPS_AUDIT", "SPONSOR", "VISITOR"]);
  });
});

describe("applyRtLockToNewJob (the shared creation filter)", () => {
  const chapter = { id: KRONOS_CHAPTER.id, ...KRONOS_CHAPTER };

  test("drops exactly PALMS and SLIPS_AUDIT while the lock is effective, keeping the order of the rest", async () => {
    fakeDb.state.jobs.push(effectiveLockJob({ meetingDate: M, completedAt: LOCK_DONE }));

    const out = await applyRtLockToNewJob(chapter, ["CHAPTER_ROSTER", "PALMS", "SPONSOR", "SLIPS_AUDIT", "VISITOR", "MEMBER_TRAINING"], at("2026-10-07T06:00:00Z"));

    expect(out.reportTypes).toEqual(["CHAPTER_ROSTER", "SPONSOR", "VISITOR", "MEMBER_TRAINING"]);
    expect(out.dropped).toEqual(["PALMS", "SLIPS_AUDIT"]);
    expect(out.resultData).toMatchObject({ rtLockSkipped: { stage: "CREATE", lockJobId: "lock-effective" } });
  });

  test("returns the input untouched, with no resultData, when there is no lock or no locked type", async () => {
    const none = await applyRtLockToNewJob(chapter, ["PALMS", "SLIPS_AUDIT"], at("2026-10-07T06:00:00Z"));
    expect(none).toEqual({ reportTypes: ["PALMS", "SLIPS_AUDIT"], dropped: [], resultData: undefined });

    fakeDb.state.jobs.push(effectiveLockJob({ meetingDate: M, completedAt: LOCK_DONE }));
    const unlocked = await applyRtLockToNewJob(chapter, ["SPONSOR", "VISITOR"], at("2026-10-07T06:00:00Z"));
    expect(unlocked).toEqual({ reportTypes: ["SPONSOR", "VISITOR"], dropped: [], resultData: undefined });
  });

  test("never looks the lock up outside the window (cheap on every cron tick)", async () => {
    fakeDb.prisma.bniFetchJob.findMany.mockClear();
    await applyRtLockToNewJob(chapter, ["PALMS"], at("2026-10-08T06:00:00Z"));
    expect(fakeDb.prisma.bniFetchJob.findMany).not.toHaveBeenCalled();
  });
});
