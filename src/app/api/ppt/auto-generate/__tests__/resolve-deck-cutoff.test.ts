// @vitest-environment node
//
// T2 - the deck's effective cutoff is the R&T lock's completion time.
//
// Without a lock the deck keeps filtering rows by `importedAt < cutoff(meeting)`
// (Tue 21:30 IST for Kronos). The lock job itself runs AFTER 21:30, so the rows it
// inserts have importedAt >= the computed cutoff and a deck built on the computed
// cutoff would hide exactly the data the lock was run to capture. With an effective
// lock the cutoff moves to `lock.completedAt`: everything the lock wrote is inside,
// anything written afterwards is outside.
//
// Real `computeCutoffForRequest` / `computeCutoffTimestamp`; only the database is
// faked (an in-memory table that honours the where-shape findEffectiveRtLock sends).
import { describe, test, expect, vi } from "vitest";

import { DeckCutoffInputError, resolveDeckCutoff } from "../cutoff";

const CHAPTER_ID = "289a3115-e6a5-4836-af88-f85cf1afc58e";
const OTHER_CHAPTER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const KRONOS = {
  id: CHAPTER_ID,
  meetingDay: "WEDNESDAY" as const,
  timezone: "Asia/Kolkata",
  slipCutoffDayOffset: -1,
  slipCutoffTimeOfDay: "21:30",
};
const M = "2026-10-07";
const COMPUTED = "2026-10-06T16:00:00.000Z";

const ok = { v: 1, payloadHash: "h", result: { success: true } };
const bad = { v: 1, payloadHash: "h", result: { success: false } };

interface FakeJob {
  id: string;
  chapterId: string;
  status: string;
  triggerType: string;
  completedAt: Date | null;
  resultData: unknown;
}

function lockJob(overrides: Partial<FakeJob> & { id: string }): FakeJob {
  return {
    chapterId: CHAPTER_ID,
    status: "COMPLETED",
    triggerType: "RT_LOCK",
    completedAt: new Date("2026-10-06T16:11:00Z"),
    resultData: {
      rtLock: { v: 1, meetingDate: M, role: "LOCK", seq: 1, slipsMeetingDate: M, slipsOutcome: "IMPORTED" },
      bniWorkerSubmissionReceipts: { PALMS: ok, SLIPS_AUDIT: ok },
    },
    ...overrides,
  };
}

function fakeDb(jobs: FakeJob[]) {
  const findMany = vi.fn(async (args: any) => {
    const where = args.where ?? {};
    let rows = jobs.filter((j) => {
      if (where.chapterId !== undefined && j.chapterId !== where.chapterId) return false;
      if (where.status !== undefined && j.status !== where.status) return false;
      if (where.completedAt?.not === null && j.completedAt === null) return false;
      const path: string[] | undefined = where.resultData?.path;
      if (path) {
        let cur: any = j.resultData;
        for (const key of path) cur = cur && typeof cur === "object" ? cur[key] : undefined;
        if (cur !== where.resultData.equals) return false;
      }
      return true;
    });
    if (args.orderBy?.completedAt === "asc") {
      rows = [...rows].sort((a, b) => a.completedAt!.getTime() - b.completedAt!.getTime());
    }
    if (typeof args.take === "number") rows = rows.slice(0, args.take);
    return rows;
  });
  return { db: { bniFetchJob: { findMany } } as never, findMany };
}

describe("resolveDeckCutoff", () => {
  test("1. no lock: the computed cutoff for 07 October 2026 is Tue 21:30 IST = 16:00:00Z (COMPUTED)", async () => {
    const { db } = fakeDb([]);
    const result = await resolveDeckCutoff({ meetingDate: "07 October 2026" }, KRONOS, db);
    expect(result.source).toBe("COMPUTED");
    expect(result.cutoff?.toISOString()).toBe(COMPUTED);
    expect(result).toMatchObject({ meetingDate: M });
  });

  test("2. an effective lock completed at 16:11Z moves the cutoff to 16:11Z (RT_LOCK) and names the job", async () => {
    const { db } = fakeDb([lockJob({ id: "lock-1", completedAt: new Date("2026-10-06T16:11:00Z") })]);
    const result = await resolveDeckCutoff({ meetingDate: "07 October 2026" }, KRONOS, db);
    expect(result.source).toBe("RT_LOCK");
    expect(result.cutoff?.toISOString()).toBe("2026-10-06T16:11:00.000Z");
    expect(result).toMatchObject({
      meetingDate: M,
      lockJobId: "lock-1",
      computedCutoff: new Date(COMPUTED),
    });
  });

  test("the lock is found for every date format the deck request can carry", async () => {
    const { db } = fakeDb([lockJob({ id: "lock-1" })]);
    for (const meetingDate of ["07 October 2026", "2026-10-07", "2026-10-07T00:00:00.000Z"]) {
      const result = await resolveDeckCutoff({ meetingDate }, KRONOS, db);
      expect(result.source).toBe("RT_LOCK");
    }
  });

  test("3. a lock for another meeting (14 Oct) does not move the 7 Oct deck", async () => {
    const { db } = fakeDb([
      lockJob({
        id: "lock-next-week",
        completedAt: new Date("2026-10-13T16:11:00Z"),
        resultData: {
          rtLock: { v: 1, meetingDate: "2026-10-14", slipsMeetingDate: "2026-10-14" },
          bniWorkerSubmissionReceipts: { PALMS: ok, SLIPS_AUDIT: ok },
        },
      }),
    ]);
    const result = await resolveDeckCutoff({ meetingDate: "2026-10-07" }, KRONOS, db);
    expect(result.source).toBe("COMPUTED");
    expect(result.cutoff?.toISOString()).toBe(COMPUTED);
  });

  test("3b. another chapter's lock for the same meeting is not this chapter's lock", async () => {
    const { db, findMany } = fakeDb([lockJob({ id: "other", chapterId: OTHER_CHAPTER_ID })]);
    const result = await resolveDeckCutoff({ meetingDate: "2026-10-07" }, KRONOS, db);
    expect(result.source).toBe("COMPUTED");
    expect(findMany.mock.calls[0][0].where.chapterId).toBe(CHAPTER_ID);
  });

  describe("4. a lock without persisted proof is not a lock (falls back to COMPUTED)", () => {
    const cases: Array<[string, FakeJob]> = [
      ["RT_LOCK FAILED", lockJob({ id: "j", status: "FAILED", completedAt: new Date("2026-10-06T16:30:00Z") })],
      ["RT_LOCK PENDING", lockJob({ id: "j", status: "PENDING", completedAt: null })],
      ["RT_LOCK PROCESSING", lockJob({ id: "j", status: "PROCESSING", completedAt: null })],
      [
        "COMPLETED without a SLIPS_AUDIT receipt",
        lockJob({
          id: "j",
          resultData: {
            rtLock: { v: 1, meetingDate: M, slipsMeetingDate: M },
            bniWorkerSubmissionReceipts: { PALMS: ok },
          },
        }),
      ],
      [
        "COMPLETED with SLIPS_AUDIT.result.success=false",
        lockJob({
          id: "j",
          resultData: {
            rtLock: { v: 1, meetingDate: M, slipsMeetingDate: M },
            bniWorkerSubmissionReceipts: { PALMS: ok, SLIPS_AUDIT: bad },
          },
        }),
      ],
      [
        "COMPLETED with slipsMeetingDate 2026-09-30",
        lockJob({
          id: "j",
          resultData: {
            rtLock: { v: 1, meetingDate: M, slipsMeetingDate: "2026-09-30" },
            bniWorkerSubmissionReceipts: { PALMS: ok, SLIPS_AUDIT: ok },
          },
        }),
      ],
      [
        "COMPLETED with PALMS.result.success=false",
        lockJob({
          id: "j",
          resultData: {
            rtLock: { v: 1, meetingDate: M, slipsMeetingDate: M },
            bniWorkerSubmissionReceipts: { PALMS: bad, SLIPS_AUDIT: ok },
          },
        }),
      ],
    ];

    test.each(cases)("%s", async (_label, job) => {
      const { db } = fakeDb([job]);
      const result = await resolveDeckCutoff({ meetingDate: "2026-10-07" }, KRONOS, db);
      expect(result.source).toBe("COMPUTED");
      expect(result.cutoff?.toISOString()).toBe(COMPUTED);
    });
  });

  test("5. a promoted MANUAL job with the proof is the lock", async () => {
    const { db } = fakeDb([
      lockJob({
        id: "manual-1",
        triggerType: "MANUAL",
        completedAt: new Date("2026-10-06T16:42:00Z"),
        resultData: {
          rtLock: { v: 1, meetingDate: M, role: "PROMOTED", promotedFromTriggerType: "MANUAL", slipsMeetingDate: M, slipsOutcome: "IMPORTED" },
          bniWorkerSubmissionReceipts: { PALMS: ok, SLIPS_AUDIT: ok },
        },
      }),
    ]);
    const result = await resolveDeckCutoff({ meetingDate: "2026-10-07" }, KRONOS, db);
    expect(result.source).toBe("RT_LOCK");
    expect(result.cutoff?.toISOString()).toBe("2026-10-06T16:42:00.000Z");
    expect(result).toMatchObject({ lockJobId: "manual-1" });
  });

  test("6. with two candidates the earliest completedAt that passes the predicate wins", async () => {
    const { db } = fakeDb([
      lockJob({ id: "late-effective", completedAt: new Date("2026-10-06T16:40:00Z") }),
      lockJob({
        id: "earlier-not-effective",
        completedAt: new Date("2026-10-06T16:05:00Z"),
        resultData: { rtLock: { v: 1, meetingDate: M, slipsMeetingDate: M }, bniWorkerSubmissionReceipts: { PALMS: ok } },
      }),
      lockJob({ id: "early-effective", completedAt: new Date("2026-10-06T16:11:00Z") }),
    ]);
    const result = await resolveDeckCutoff({ meetingDate: "2026-10-07" }, KRONOS, db);
    expect(result.source).toBe("RT_LOCK");
    expect(result).toMatchObject({ lockJobId: "early-effective" });
    expect(result.cutoff?.toISOString()).toBe("2026-10-06T16:11:00.000Z");
  });

  test("7. no meetingDate: NONE, no cutoff and no database query", async () => {
    const { db, findMany } = fakeDb([lockJob({ id: "lock-1" })]);
    for (const body of [{}, { meetingDate: "" }, { meetingDate: "   " }, { meetingDate: 20261007 as unknown as string }]) {
      const result = await resolveDeckCutoff(body, KRONOS, db);
      expect(result.source).toBe("NONE");
      expect(result.cutoff).toBeUndefined();
    }
    expect(findMany).not.toHaveBeenCalled();
  });

  test("an unparseable meetingDate is the caller's mistake: DeckCutoffInputError (400), no database query", async () => {
    const { db, findMany } = fakeDb([]);
    await expect(resolveDeckCutoff({ meetingDate: "not-a-date" }, KRONOS, db)).rejects.toBeInstanceOf(DeckCutoffInputError);
    await expect(resolveDeckCutoff({ meetingDate: "not-a-date" }, KRONOS, db)).rejects.toThrow("Invalid meeting date");
    expect(findMany).not.toHaveBeenCalled();
  });

  test("a database failure is NOT swallowed into a different deck: it propagates and is not an input error", async () => {
    const findMany = vi.fn().mockRejectedValue(new Error("connection reset"));
    const db = { bniFetchJob: { findMany } } as never;
    const failure = await resolveDeckCutoff({ meetingDate: "2026-10-07" }, KRONOS, db).catch((e) => e);
    expect(failure).toBeInstanceOf(Error);
    expect(failure).not.toBeInstanceOf(DeckCutoffInputError);
    expect(failure.message).toBe("connection reset");
  });

  test("the meeting is read on the chapter's calendar: New York 2026-11-04, no lock -> 02:30Z", async () => {
    const { db, findMany } = fakeDb([]);
    const ny = { ...KRONOS, timezone: "America/New_York" };
    const result = await resolveDeckCutoff({ meetingDate: "2026-11-04T12:00:00Z" }, ny, db);
    expect(result.source).toBe("COMPUTED");
    expect(result.cutoff?.toISOString()).toBe("2026-11-04T02:30:00.000Z");
    expect(findMany.mock.calls[0][0].where.resultData.equals).toBe("2026-11-04");
  });
});
