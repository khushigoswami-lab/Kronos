// @vitest-environment node
//
// R&T lock quiet period (T1): from cutoff - 20 min until the lock job reaches a
// final state, the worker claims only RT_LOCK jobs. Held jobs are never
// SELECTed, so their `attempts` are untouched (defect #8). The idle sleep is
// clamped so the loop is awake at the cutoff.
import { vi, describe, test, expect, beforeEach, afterEach } from "vitest";
import { Prisma } from "@prisma/client";

// Under the root vitest config "@prisma/client" resolves to the worker's ungenerated stub,
// which has no Prisma.sql / Prisma.empty. This stub composes the fragments the way the real
// ones do (static text + "?" for values), which is all this test needs to see the SQL the
// database would receive. The real composition is exercised against Postgres separately.
vi.mock("@prisma/client", () => {
  class Sql {
    constructor(
      readonly strings: readonly string[],
      readonly values: readonly unknown[],
    ) {}
    get sql(): string {
      return this.strings.join("?");
    }
  }
  const sql = (strings: TemplateStringsArray, ...values: unknown[]) => new Sql([...strings], values);
  return { Prisma: { Sql, sql, empty: new Sql([""], []), JsonNull: Symbol("JsonNull") } };
});
vi.mock("../db/prisma", async () => ({
  prisma: (await import("./helpers/fake-job-db")).fakeDb.prisma,
}));
vi.mock("../utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { computeClaimGate, computeIdleSleepMs, resetRtLockProcessState } from "../queue/rt-lock";
import { claimNextJob } from "../queue/poller";
import { fakeDb, kronosSchedule, rtLockJob, effectiveLockJob } from "./helpers/fake-job-db";

const at = (iso: string) => new Date(iso);

beforeEach(() => {
  fakeDb.reset();
  resetRtLockProcessState();
  vi.useFakeTimers();
  fakeDb.state.schedules = [kronosSchedule()];
});
afterEach(() => {
  vi.useRealTimers();
});

describe("computeClaimGate", () => {
  test("1a. 15:39:59Z is before the quiet period: ALL", async () => {
    expect(await computeClaimGate(at("2026-10-06T15:39:59Z"))).toBe("ALL");
  });

  test("1b. 15:40:00Z (cutoff - 20 min) starts the quiet period: RT_LOCK_ONLY", async () => {
    expect(await computeClaimGate(at("2026-10-06T15:40:00Z"))).toBe("RT_LOCK_ONLY");
  });

  test("the whole quiet period up to the last millisecond before the cutoff is RT_LOCK_ONLY", async () => {
    expect(await computeClaimGate(at("2026-10-06T15:59:59.999Z"))).toBe("RT_LOCK_ONLY");
  });

  test("at the cutoff, once the lock job exists and is unfinished, it stays RT_LOCK_ONLY", async () => {
    fakeDb.state.jobs = [rtLockJob({ id: "l1", status: "PENDING" })];
    expect(await computeClaimGate(at("2026-10-06T16:00:00.500Z"))).toBe("RT_LOCK_ONLY");
  });

  test("a lock job being processed holds everything else", async () => {
    fakeDb.state.jobs = [rtLockJob({ id: "l1", status: "PROCESSING", attempts: 1 })];
    expect(await computeClaimGate(at("2026-10-06T16:03:00Z"))).toBe("RT_LOCK_ONLY");
  });

  test("1c. a lock waiting in retry backoff (PENDING, future scheduledFor, attempts left) keeps the gate closed", async () => {
    fakeDb.state.jobs = [rtLockJob({ id: "l1", status: "PENDING", attempts: 1, scheduledFor: at("2026-10-06T16:09:00Z") })];
    expect(await computeClaimGate(at("2026-10-06T16:07:00Z"))).toBe("RT_LOCK_ONLY");
  });

  test("a lock whose failed attempt is still retryable (FAILED, attempts < max) keeps the gate closed", async () => {
    fakeDb.state.jobs = [rtLockJob({ id: "l1", status: "FAILED", attempts: 2 })];
    expect(await computeClaimGate(at("2026-10-06T16:12:00Z"))).toBe("RT_LOCK_ONLY");
  });

  test("1d. a COMPLETED lock opens the gate", async () => {
    fakeDb.state.jobs = [rtLockJob({ id: "l1", status: "COMPLETED", attempts: 1, completedAt: at("2026-10-06T16:11:00Z") })];
    expect(await computeClaimGate(at("2026-10-06T16:12:00Z"))).toBe("ALL");
  });

  test("1e. a finally-FAILED lock (no attempts left) opens the gate", async () => {
    fakeDb.state.jobs = [rtLockJob({ id: "l1", status: "FAILED", attempts: 3, completedAt: at("2026-10-06T16:30:00Z") })];
    expect(await computeClaimGate(at("2026-10-06T16:31:00Z"))).toBe("ALL");
  });

  test("an old unfinished lock row (> 6 h) can no longer hold the queue", async () => {
    fakeDb.state.jobs = [rtLockJob({ id: "l1", status: "PENDING", createdAt: at("2026-10-06T16:00:00Z") })];
    expect(await computeClaimGate(at("2026-10-06T22:00:01Z"))).toBe("ALL");
  });

  test("no quiet period for a chapter whose automation is off or has no credentials", async () => {
    fakeDb.state.schedules = [kronosSchedule({ isEnabled: false })];
    expect(await computeClaimGate(at("2026-10-06T15:50:00Z"))).toBe("ALL");
    fakeDb.state.schedules = [kronosSchedule({}, { bniCredential: null })];
    expect(await computeClaimGate(at("2026-10-06T15:50:00Z"))).toBe("ALL");
  });

  describe("lock not created yet (creation failed or is about to happen)", () => {
    test("right after the cutoff, with no lock job for the meeting, the queue stays closed so held jobs cannot start before the lock", async () => {
      expect(await computeClaimGate(at("2026-10-06T16:00:00.500Z"))).toBe("RT_LOCK_ONLY");
      expect(await computeClaimGate(at("2026-10-06T16:04:59.999Z"))).toBe("RT_LOCK_ONLY");
    });

    test("...but not forever: after the 5 minute creation grace the queue reopens", async () => {
      expect(await computeClaimGate(at("2026-10-06T16:05:00.000Z"))).toBe("ALL");
    });

    test("once any lock job exists for the meeting the creation guard no longer applies (unfinished -> held by the job itself)", async () => {
      fakeDb.state.jobs = [rtLockJob({ id: "l1", status: "COMPLETED", attempts: 1, completedAt: at("2026-10-06T16:02:00Z") })];
      expect(await computeClaimGate(at("2026-10-06T16:03:00Z"))).toBe("ALL");
    });

    test("an effective (promoted) lock for the meeting also ends it", async () => {
      fakeDb.state.jobs = [
        effectiveLockJob({ id: "promoted", triggerType: "MANUAL", role: "PROMOTED", meetingDate: "2026-10-07", completedAt: at("2026-10-06T16:01:00Z") }),
      ];
      expect(await computeClaimGate(at("2026-10-06T16:03:00Z"))).toBe("ALL");
    });

    test("a lock job for a DIFFERENT meeting does not count", async () => {
      fakeDb.state.jobs = [rtLockJob({ id: "old", status: "COMPLETED", meetingDate: "2026-09-30", completedAt: at("2026-09-29T16:10:00Z") })];
      expect(await computeClaimGate(at("2026-10-06T16:01:00Z"))).toBe("RT_LOCK_ONLY");
    });

    test("does not apply to a chapter with automation off", async () => {
      fakeDb.state.schedules = [kronosSchedule({ isEnabled: false })];
      expect(await computeClaimGate(at("2026-10-06T16:01:00Z"))).toBe("ALL");
    });
  });

  test("the quiet period length follows RT_LOCK_QUIET_MS", async () => {
    const { config } = await import("../config");
    const original = config.rtLockQuietMs;
    try {
      config.rtLockQuietMs = 5 * 60_000;
      expect(await computeClaimGate(at("2026-10-06T15:54:59Z"))).toBe("ALL");
      expect(await computeClaimGate(at("2026-10-06T15:55:00Z"))).toBe("RT_LOCK_ONLY");
    } finally {
      config.rtLockQuietMs = original;
    }
  });
});

describe("claimNextJob gate", () => {
  /** Render a tagged-template call to the SQL text the database would receive. */
  function renderedSql(call: unknown[]): string {
    const [strings, ...values] = call as [readonly string[], ...unknown[]];
    return strings.reduce((acc, part, i) => {
      if (i >= values.length) return acc + part;
      const v = values[i];
      return acc + part + (v instanceof Prisma.Sql ? v.sql : "?");
    }, "");
  }

  test("2a. RT_LOCK_ONLY restricts the claim sub-SELECT to RT_LOCK jobs", async () => {
    await claimNextJob("RT_LOCK_ONLY");
    const sql = renderedSql(fakeDb.prisma.$queryRaw.mock.calls[0]);
    expect(sql).toContain(`"triggerType" = 'RT_LOCK'`);
    // The restriction is part of the candidate SELECT (inside the sub-query), so a held job
    // is never updated and never has its attempts incremented.
    expect(sql.indexOf(`"triggerType" = 'RT_LOCK'`)).toBeGreaterThan(sql.indexOf("SELECT id FROM"));
    expect(sql.indexOf(`"triggerType" = 'RT_LOCK'`)).toBeLessThan(sql.indexOf("FOR UPDATE SKIP LOCKED"));
  });

  test("2b. the default gate (and ALL) does not restrict by trigger type", async () => {
    await claimNextJob();
    await claimNextJob("ALL");
    for (const call of fakeDb.prisma.$queryRaw.mock.calls) {
      expect(renderedSql(call)).not.toContain(`"triggerType"`);
    }
  });

  test("an empty queue returns null for either gate", async () => {
    expect(await claimNextJob("RT_LOCK_ONLY")).toBeNull();
    expect(await claimNextJob("ALL")).toBeNull();
  });
});

describe("computeIdleSleepMs", () => {
  const POLL = 30_000;

  test("3a. 20 s before the cutoff the sleep ends 250 ms after the cutoff", async () => {
    expect(await computeIdleSleepMs(at("2026-10-06T15:59:40Z"), POLL)).toBe(20_250);
  });

  test("3b. 10 s before the quiet period starts the sleep ends 250 ms after it starts", async () => {
    expect(await computeIdleSleepMs(at("2026-10-06T15:39:50Z"), POLL)).toBe(10_250);
  });

  test("far from any event it is the normal poll interval", async () => {
    expect(await computeIdleSleepMs(at("2026-10-06T10:00:00Z"), POLL)).toBe(POLL);
  });

  test("never below 250 ms, so the loop cannot spin", async () => {
    expect(await computeIdleSleepMs(at("2026-10-06T15:59:59.950Z"), POLL)).toBe(300);
    expect(await computeIdleSleepMs(at("2026-10-06T15:59:59.999Z"), POLL)).toBe(251);
    // An unclaimed due lock (scheduledFor already past) must be retried quickly, not after a full poll.
    fakeDb.state.jobs = [rtLockJob({ id: "l1", status: "PENDING", scheduledFor: at("2026-10-06T16:00:00Z") })];
    expect(await computeIdleSleepMs(at("2026-10-06T16:00:00.100Z"), POLL)).toBe(250);
  });

  test("while the lock is still missing right after the cutoff the loop retries creating it after 250 ms, not a full poll", async () => {
    expect(await computeIdleSleepMs(at("2026-10-06T16:00:00.500Z"), POLL)).toBe(250);
    // grace over: nothing left to wait for
    expect(await computeIdleSleepMs(at("2026-10-06T16:05:00.000Z"), POLL)).toBe(POLL);
  });

  test("a lock waiting in retry backoff wakes the loop when its scheduledFor is due", async () => {
    fakeDb.state.jobs = [rtLockJob({ id: "l1", status: "PENDING", attempts: 1, scheduledFor: at("2026-10-06T16:05:10Z") })];
    expect(await computeIdleSleepMs(at("2026-10-06T16:05:00Z"), POLL)).toBe(10_250);
  });

  test("after the lock is done the next cutoff is a week away: normal poll interval", async () => {
    fakeDb.state.jobs = [rtLockJob({ id: "l1", status: "COMPLETED", attempts: 1, completedAt: at("2026-10-06T16:11:00Z") })];
    expect(await computeIdleSleepMs(at("2026-10-06T17:00:00Z"), POLL)).toBe(POLL);
  });

  test("a short poll interval is never lengthened", async () => {
    expect(await computeIdleSleepMs(at("2026-10-06T15:59:40Z"), 5_000)).toBe(5_000);
  });

  test("if the lookup fails it falls back to the poll interval", async () => {
    fakeDb.prisma.bniFetchSchedule.findMany.mockRejectedValueOnce(new Error("db down"));
    expect(await computeIdleSleepMs(at("2026-10-06T15:59:40Z"), POLL)).toBe(POLL);
  });
});
