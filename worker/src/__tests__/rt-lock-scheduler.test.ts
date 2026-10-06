// @vitest-environment node
//
// R&T lock job creation (T1). ensureRtLockJobs() is independent of the
// schedule mode, of nextScheduledAt and of the autoFetch* flags: once the
// chapter's own clock reaches the slip cutoff it makes sure exactly one
// RT_LOCK job exists for that meeting.
//
// Fixture: the live Kronos row read on 2026-10-06 (cron mode, schedule
// timezone "UTC", crons 0 6 1-7 / 0 6 8-24 / 0 6,18 25-31, all auto flags on)
// on a chapter in Asia/Kolkata, WEDNESDAY, offset -1, "21:30".
// Next meeting Wed 2026-10-07 -> cutoff Tue 2026-10-06T16:00:00.000Z.
import { vi, describe, test, expect, beforeEach, afterEach } from "vitest";

vi.mock("../db/prisma", async () => ({
  prisma: (await import("./helpers/fake-job-db")).fakeDb.prisma,
}));
vi.mock("../utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { logger } from "../utils/logger";
import { ensureRtLockJobs, resetRtLockProcessState } from "../queue/rt-lock";
import { fakeDb, kronosSchedule, rtLockJob, effectiveLockJob, KRONOS_CHAPTER } from "./helpers/fake-job-db";

const CUTOFF = new Date("2026-10-06T16:00:00.000Z");
const at = (iso: string) => new Date(iso);

function rtLocks() {
  return fakeDb.state.jobs.filter((j) => j.triggerType === "RT_LOCK");
}

beforeEach(() => {
  fakeDb.reset();
  resetRtLockProcessState();
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(CUTOFF);
  fakeDb.state.schedules = [kronosSchedule()];
});
afterEach(() => {
  vi.useRealTimers();
});

describe("ensureRtLockJobs — creation at the cutoff", () => {
  test("1. at 16:00:00.500Z exactly one RT_LOCK job is created with the lock contract", async () => {
    const now = at("2026-10-06T16:00:00.500Z");
    vi.setSystemTime(now);

    await ensureRtLockJobs(now);

    const locks = rtLocks();
    expect(locks).toHaveLength(1);
    const job = locks[0];
    expect(job.chapterId).toBe(KRONOS_CHAPTER.id);
    expect(job.status).toBe("PENDING");
    expect(job.priority).toBe(1000);
    expect(job.triggeredBy).toBe("SYSTEM");
    expect(job.triggerType).toBe("RT_LOCK");
    // Exactly PALMS + SLIPS_AUDIT: no VISITOR (cannot be submitted) and no SPONSOR.
    expect([...job.reportTypes].sort()).toEqual(["PALMS", "SLIPS_AUDIT"]);
    expect(job.scheduledFor.toISOString()).toBe(now.toISOString());
    expect(job.resultData.rtLock).toEqual({
      v: 1,
      meetingDate: "2026-10-07",
      cutoffAt: "2026-10-06T16:00:00.000Z",
      timezone: "Asia/Kolkata",
      role: "LOCK",
      seq: 1,
    });
  });

  test("2. at 15:59:59.999Z nothing is created", async () => {
    await ensureRtLockJobs(at("2026-10-06T15:59:59.999Z"));
    expect(rtLocks()).toHaveLength(0);
  });

  test("calling it again for the same meeting is idempotent while the lock is pending", async () => {
    const now = at("2026-10-06T16:00:00.500Z");
    vi.setSystemTime(now);
    await ensureRtLockJobs(now);
    await ensureRtLockJobs(at("2026-10-06T16:00:30.500Z"));
    await ensureRtLockJobs(at("2026-10-06T16:01:00.500Z"));
    expect(rtLocks()).toHaveLength(1);
  });

  test("serialises creation per chapter and meeting with a transaction-scoped advisory lock", async () => {
    const now = at("2026-10-06T16:00:00.500Z");
    vi.setSystemTime(now);

    await ensureRtLockJobs(now);

    expect(fakeDb.prisma.$transaction).toHaveBeenCalled();
    expect(fakeDb.prisma.$executeRaw).toHaveBeenCalledTimes(1);
    const [strings, ...values] = fakeDb.prisma.$executeRaw.mock.calls[0];
    expect(strings.join("?")).toContain("pg_advisory_xact_lock");
    expect(values).toEqual([`rt-lock:${KRONOS_CHAPTER.id}:2026-10-07`]);
  });

  test("outside the window the advisory lock is never taken", async () => {
    await ensureRtLockJobs(at("2026-10-06T10:00:00Z"));
    expect(fakeDb.prisma.$executeRaw).not.toHaveBeenCalled();
    expect(fakeDb.prisma.$transaction).not.toHaveBeenCalled();
  });
});

describe("ensureRtLockJobs — an existing lock job for the meeting", () => {
  const now = at("2026-10-06T16:05:00Z");
  beforeEach(() => vi.setSystemTime(now));

  test("3a. a PENDING lock means nothing is created", async () => {
    fakeDb.state.jobs = [rtLockJob({ id: "l1", status: "PENDING" })];
    await ensureRtLockJobs(now);
    expect(rtLocks()).toHaveLength(1);
  });

  test("3b. a PROCESSING lock means nothing is created", async () => {
    fakeDb.state.jobs = [rtLockJob({ id: "l1", status: "PROCESSING", attempts: 1 })];
    await ensureRtLockJobs(now);
    expect(rtLocks()).toHaveLength(1);
  });

  test("3c. a FAILED lock with attempts left (retry pending) means nothing is created", async () => {
    fakeDb.state.jobs = [rtLockJob({ id: "l1", status: "FAILED", attempts: 2 })];
    await ensureRtLockJobs(now);
    expect(rtLocks()).toHaveLength(1);
  });

  test("a lock for a different meeting does not suppress this meeting's lock", async () => {
    fakeDb.state.jobs = [rtLockJob({ id: "old", status: "COMPLETED", meetingDate: "2026-09-30", completedAt: at("2026-09-29T16:10:00Z") })];
    await ensureRtLockJobs(now);
    expect(rtLocks()).toHaveLength(2);
    expect(rtLocks()[1].resultData.rtLock.meetingDate).toBe("2026-10-07");
  });

  test("9. an effective (promoted) lock for the meeting means nothing is created", async () => {
    fakeDb.state.jobs = [
      effectiveLockJob({ id: "promoted", triggerType: "MANUAL", role: "PROMOTED", meetingDate: "2026-10-07", completedAt: at("2026-10-06T16:02:00Z") }),
    ];
    await ensureRtLockJobs(now);
    expect(rtLocks()).toHaveLength(0);
    expect(fakeDb.state.jobs).toHaveLength(1);
  });

  test("a COMPLETED lock that is NOT effective is treated as a final failure", async () => {
    // Completed without both receipts: it never proved the import happened.
    fakeDb.state.jobs = [rtLockJob({ id: "l1", status: "COMPLETED", attempts: 1, completedAt: at("2026-10-06T16:01:00Z") })];

    await ensureRtLockJobs(at("2026-10-06T16:15:59.999Z"));
    expect(rtLocks()).toHaveLength(1); // still inside the 15 minute cool-down

    vi.setSystemTime(at("2026-10-06T16:16:00Z"));
    await ensureRtLockJobs(at("2026-10-06T16:16:00Z"));
    expect(rtLocks()).toHaveLength(2);
    expect(rtLocks()[1].resultData.rtLock.seq).toBe(2);
  });
});

describe("ensureRtLockJobs — replacement after a final failure", () => {
  const failedAt = at("2026-10-06T16:10:00Z");

  test("4a. a final FAILED seq 1 lock is NOT replaced for 15 minutes", async () => {
    fakeDb.state.jobs = [rtLockJob({ id: "l1", status: "FAILED", attempts: 3, completedAt: failedAt })];
    await ensureRtLockJobs(at("2026-10-06T16:20:00Z"));
    expect(rtLocks()).toHaveLength(1);
    await ensureRtLockJobs(at("2026-10-06T16:24:59.999Z"));
    expect(rtLocks()).toHaveLength(1);
  });

  test("4b. ...and is replaced once, with seq 2, after 15 minutes", async () => {
    fakeDb.state.jobs = [rtLockJob({ id: "l1", status: "FAILED", attempts: 3, completedAt: failedAt })];
    const now = at("2026-10-06T16:26:00Z");
    vi.setSystemTime(now);

    await ensureRtLockJobs(now);

    expect(rtLocks()).toHaveLength(2);
    const replacement = rtLocks()[1];
    expect(replacement.resultData.rtLock.seq).toBe(2);
    expect(replacement.resultData.rtLock.meetingDate).toBe("2026-10-07");
    expect(replacement.priority).toBe(1000);
    expect([...replacement.reportTypes].sort()).toEqual(["PALMS", "SLIPS_AUDIT"]);
  });

  test("a stale-released FAILED row (no completedAt) falls back to updatedAt for the cool-down", async () => {
    const row = rtLockJob({ id: "l1", status: "FAILED", attempts: 3, completedAt: null });
    row.updatedAt = failedAt;
    fakeDb.state.jobs = [row];
    await ensureRtLockJobs(at("2026-10-06T16:20:00Z"));
    expect(rtLocks()).toHaveLength(1);
    await ensureRtLockJobs(at("2026-10-06T16:26:00Z"));
    expect(rtLocks()).toHaveLength(2);
  });

  test("4c. with two failed rows the cap is reached: nothing is created and the error is logged once", async () => {
    fakeDb.state.jobs = [
      rtLockJob({ id: "l1", status: "FAILED", attempts: 3, completedAt: failedAt }),
      rtLockJob({ id: "l2", status: "FAILED", attempts: 3, seq: 2, completedAt: at("2026-10-06T16:45:00Z") }),
    ];
    await ensureRtLockJobs(at("2026-10-06T17:30:00Z"));
    await ensureRtLockJobs(at("2026-10-06T17:30:30Z"));
    await ensureRtLockJobs(at("2026-10-06T17:31:00Z"));

    expect(rtLocks()).toHaveLength(2);
    const exhausted = vi.mocked(logger.error).mock.calls.filter(([m]) => m === "RT lock exhausted for meeting");
    expect(exhausted).toHaveLength(1);
    expect(exhausted[0][1]).toMatchObject({ chapterId: KRONOS_CHAPTER.id, meetingDate: "2026-10-07" });
  });
});

describe("ensureRtLockJobs — independence from the regular schedule", () => {
  test("5. is created even when the schedule's nextScheduledAt is not due", async () => {
    fakeDb.state.schedules = [kronosSchedule({ nextScheduledAt: at("2026-11-01T06:00:00Z") })];
    const now = at("2026-10-06T16:00:00.500Z");
    vi.setSystemTime(now);
    await ensureRtLockJobs(now);
    expect(rtLocks()).toHaveLength(1);
  });

  test("is created in cron mode and in meeting-day mode alike, and ignores the autoFetch* flags", async () => {
    for (const useMeetingDayScheduling of [false, true]) {
      fakeDb.reset();
      resetRtLockProcessState();
      fakeDb.state.schedules = [
        kronosSchedule({ useMeetingDayScheduling, autoFetchPalms: false, autoFetchSponsor: false, autoFetchSlipsAudit: false }),
      ];
      const now = at("2026-10-06T16:00:00.500Z");
      vi.setSystemTime(now);
      await ensureRtLockJobs(now);
      expect(rtLocks(), `useMeetingDayScheduling=${useMeetingDayScheduling}`).toHaveLength(1);
    }
  });

  test("6. meeting-day mode with schedule timezone UTC still fires on the CHAPTER's clock (defect #4)", async () => {
    fakeDb.state.schedules = [kronosSchedule({ useMeetingDayScheduling: true, timezone: "UTC" })];

    // 21:30 UTC would be the schedule-timezone reading of the cutoff (= Wed 03:00 IST). Nothing
    // may be keyed to that: before 16:00Z nothing exists, at 16:00Z the lock appears.
    await ensureRtLockJobs(at("2026-10-06T15:59:59.000Z"));
    expect(rtLocks()).toHaveLength(0);

    const now = at("2026-10-06T16:00:00.200Z");
    vi.setSystemTime(now);
    await ensureRtLockJobs(now);
    expect(rtLocks()).toHaveLength(1);
    expect(rtLocks()[0].resultData.rtLock.cutoffAt).toBe("2026-10-06T16:00:00.000Z");
  });
});

describe("ensureRtLockJobs — late starts", () => {
  test("7a. worker down until Wed 10:00 IST: the lock is created late and the lateness is logged as a warning", async () => {
    const now = at("2026-10-07T04:30:00Z"); // Wed 10:00 IST
    vi.setSystemTime(now);

    await ensureRtLockJobs(now);

    expect(rtLocks()).toHaveLength(1);
    expect(rtLocks()[0].resultData.rtLock.meetingDate).toBe("2026-10-07");
    const warn = vi.mocked(logger.warn).mock.calls.find(([m]) => m === "RT lock job created");
    expect(warn).toBeDefined();
    expect(warn![1]).toMatchObject({ chapterId: KRONOS_CHAPTER.id, meetingDate: "2026-10-07", seq: 1, lateMs: 12 * 3600_000 + 30 * 60_000 });
  });

  test("a start within a minute of the cutoff is logged as info, not a warning", async () => {
    const now = at("2026-10-06T16:00:30.000Z");
    vi.setSystemTime(now);
    await ensureRtLockJobs(now);
    expect(vi.mocked(logger.info).mock.calls.some(([m]) => m === "RT lock job created")).toBe(true);
    expect(vi.mocked(logger.warn).mock.calls.some(([m]) => m === "RT lock job created")).toBe(false);
  });

  test("7b. once the meeting day is over (18:30:30Z Wed) nothing is created for the old meeting", async () => {
    const now = at("2026-10-07T18:30:30Z");
    vi.setSystemTime(now);
    await ensureRtLockJobs(now);
    expect(rtLocks()).toHaveLength(0);
  });
});

describe("ensureRtLockJobs — eligibility (MF3: credentials, not validation state)", () => {
  const now = at("2026-10-06T16:00:00.500Z");
  beforeEach(() => vi.setSystemTime(now));

  test("8a. credentials marked unvalidated: the lock IS created and an error is logged with the reason", async () => {
    fakeDb.state.schedules = [
      kronosSchedule({}, { bniCredential: { isValidated: false, validationError: "Login failed: invalid password" } }),
    ];
    await ensureRtLockJobs(now);

    expect(rtLocks()).toHaveLength(1);
    const err = vi.mocked(logger.error).mock.calls.find(([m]) => m === "RT lock created but credentials are marked unvalidated");
    expect(err).toBeDefined();
    expect(err![1]).toMatchObject({ chapterId: KRONOS_CHAPTER.id, validationError: "Login failed: invalid password" });
  });

  test("8a'. a very long validation error is truncated to 120 characters in the log", async () => {
    fakeDb.state.schedules = [kronosSchedule({}, { bniCredential: { isValidated: false, validationError: "x".repeat(500) } })];
    await ensureRtLockJobs(now);
    const err = vi.mocked(logger.error).mock.calls.find(([m]) => m === "RT lock created but credentials are marked unvalidated");
    expect((err![1] as { validationError: string }).validationError).toHaveLength(120);
  });

  test("8b. no credential row at all: nothing is created", async () => {
    fakeDb.state.schedules = [kronosSchedule({}, { bniCredential: null })];
    await ensureRtLockJobs(now);
    expect(rtLocks()).toHaveLength(0);
  });

  test("8c. schedule disabled: nothing is created", async () => {
    fakeDb.state.schedules = [kronosSchedule({ isEnabled: false })];
    await ensureRtLockJobs(now);
    expect(rtLocks()).toHaveLength(0);
  });

  test("validated credentials produce no credential error", async () => {
    await ensureRtLockJobs(now);
    expect(vi.mocked(logger.error)).not.toHaveBeenCalled();
  });
});

describe("ensureRtLockJobs — isolation between chapters", () => {
  test("a chapter whose data cannot be evaluated does not stop the others", async () => {
    const broken = kronosSchedule({ id: "s-broken", chapterId: "chapter-broken" }, { id: "chapter-broken", timezone: "Not/AZone" });
    fakeDb.state.schedules = [broken, kronosSchedule()];
    const now = at("2026-10-06T16:00:00.500Z");
    vi.setSystemTime(now);

    await ensureRtLockJobs(now);

    expect(rtLocks().map((j) => j.chapterId)).toEqual([KRONOS_CHAPTER.id]);
    expect(vi.mocked(logger.error).mock.calls.some(([m]) => String(m).includes("RT lock"))).toBe(true);
  });

  test("a create that throws for one chapter is logged and the next iteration can retry", async () => {
    const now = at("2026-10-06T16:00:00.500Z");
    vi.setSystemTime(now);
    fakeDb.prisma.bniFetchJob.create.mockRejectedValueOnce(new Error("db blip"));

    await ensureRtLockJobs(now);
    expect(rtLocks()).toHaveLength(0);

    await ensureRtLockJobs(at("2026-10-06T16:00:01.000Z"));
    expect(rtLocks()).toHaveLength(1);
  });
});
