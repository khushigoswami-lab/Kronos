// @vitest-environment node
//
// R&T lock - app-side effective-lock predicate and lookup.
//
// The predicate table below is the contract shared with the worker
// (worker/src/__tests__/rt-lock-time.test.ts, "isEffectiveRtLockRow (8. predicate
// fixture table)"). Keep the two tables identical: the worker WRITES the proof
// (rtLock.slipsMeetingDate / slipsOutcome next to the import receipts) and the app
// READS it, so a drift between the two predicates silently disables the lock.
import { describe, test, expect, vi } from "vitest";

import { findEffectiveRtLock, isEffectiveRtLockRow, rtLockGaps } from "../rt-lock";

const M = "2026-10-07";
const ok = { v: 1, payloadHash: "h", result: { success: true } };
const bad = { v: 1, payloadHash: "h", result: { success: false } };

describe("isEffectiveRtLockRow (contract fixture table, identical to the worker)", () => {
  const cases: Array<[string, unknown, boolean]> = [
    [
      "both receipts true and slips meeting date = M",
      {
        rtLock: { meetingDate: M, slipsMeetingDate: M },
        bniWorkerSubmissionReceipts: { PALMS: ok, SLIPS_AUDIT: ok },
      },
      true,
    ],
    [
      "PALMS receipt false",
      {
        rtLock: { meetingDate: M, slipsMeetingDate: M },
        bniWorkerSubmissionReceipts: { PALMS: bad, SLIPS_AUDIT: ok },
      },
      false,
    ],
    [
      "no SLIPS receipt but MEETING_COMPLETE for M",
      {
        rtLock: { meetingDate: M, slipsMeetingDate: M, slipsOutcome: "MEETING_COMPLETE" },
        bniWorkerSubmissionReceipts: { PALMS: ok },
      },
      true,
    ],
    [
      "SLIPS receipt true but slips meeting date is another meeting",
      {
        rtLock: { meetingDate: M, slipsMeetingDate: "2026-09-30" },
        bniWorkerSubmissionReceipts: { PALMS: ok, SLIPS_AUDIT: ok },
      },
      false,
    ],
    [
      "no slipsMeetingDate at all",
      {
        rtLock: { meetingDate: M },
        bniWorkerSubmissionReceipts: { PALMS: ok, SLIPS_AUDIT: ok },
      },
      false,
    ],
    [
      "rtLock marker is for another meeting",
      {
        rtLock: { meetingDate: "2026-10-14", slipsMeetingDate: "2026-10-14" },
        bniWorkerSubmissionReceipts: { PALMS: ok, SLIPS_AUDIT: ok },
      },
      false,
    ],
    [
      "SLIPS receipt false and no MEETING_COMPLETE",
      {
        rtLock: { meetingDate: M, slipsMeetingDate: M },
        bniWorkerSubmissionReceipts: { PALMS: ok, SLIPS_AUDIT: bad },
      },
      false,
    ],
    [
      "PROMOTED job that did not import PALMS (palmsRequired false) and has a SLIPS receipt: effective (the DECISION: the first successful run with SLIPS_AUDIT becomes the lock)",
      {
        rtLock: { meetingDate: M, slipsMeetingDate: M, slipsOutcome: "IMPORTED", role: "PROMOTED", palmsRequired: false },
        bniWorkerSubmissionReceipts: { SLIPS_AUDIT: ok },
      },
      true,
    ],
    [
      "PROMOTED job that did not import PALMS and read a Complete meeting: effective",
      {
        rtLock: { meetingDate: M, slipsMeetingDate: M, slipsOutcome: "MEETING_COMPLETE", role: "PROMOTED", palmsRequired: false },
      },
      true,
    ],
    [
      "PROMOTED job without PALMS but SLIPS receipt false and not Complete",
      {
        rtLock: { meetingDate: M, slipsMeetingDate: M, slipsOutcome: "IMPORTED", role: "PROMOTED", palmsRequired: false },
        bniWorkerSubmissionReceipts: { SLIPS_AUDIT: bad },
      },
      false,
    ],
    [
      "PROMOTED job without PALMS but the slips date is another meeting",
      {
        rtLock: { meetingDate: M, slipsMeetingDate: "2026-09-30", role: "PROMOTED", palmsRequired: false },
        bniWorkerSubmissionReceipts: { SLIPS_AUDIT: ok },
      },
      false,
    ],
    [
      "PROMOTED job that DID include PALMS (palmsRequired true) but has no PALMS receipt",
      {
        rtLock: { meetingDate: M, slipsMeetingDate: M, slipsOutcome: "IMPORTED", role: "PROMOTED", palmsRequired: true },
        bniWorkerSubmissionReceipts: { SLIPS_AUDIT: ok },
      },
      false,
    ],
    [
      "PROMOTED job, flag absent: PALMS is required (the default)",
      {
        rtLock: { meetingDate: M, slipsMeetingDate: M, slipsOutcome: "IMPORTED", role: "PROMOTED" },
        bniWorkerSubmissionReceipts: { SLIPS_AUDIT: ok },
      },
      false,
    ],
    [
      "palmsRequired false on a LOCK job does not waive PALMS (only a promoted job can skip it)",
      {
        rtLock: { meetingDate: M, slipsMeetingDate: M, slipsOutcome: "IMPORTED", role: "LOCK", palmsRequired: false },
        bniWorkerSubmissionReceipts: { SLIPS_AUDIT: ok },
      },
      false,
    ],
    ["no receipts at all", { rtLock: { meetingDate: M, slipsMeetingDate: M } }, false],
    ["no rtLock marker (a receipt row)", { bniWorkerSubmissionReceipts: { PALMS: ok, SLIPS_AUDIT: ok } }, false],
    ["resultData null", null, false],
    ["resultData scalar", "legacy", false],
    ["resultData array", [], false],
  ];

  test.each(cases)("%s -> %s", (_label, resultData, expected) => {
    expect(isEffectiveRtLockRow(resultData, M)).toBe(expected);
  });

  test("MEETING_COMPLETE for ANOTHER meeting does not stand in for the Slips Audit import", () => {
    expect(
      isEffectiveRtLockRow(
        {
          rtLock: { meetingDate: M, slipsMeetingDate: "2026-09-30", slipsOutcome: "MEETING_COMPLETE" },
          bniWorkerSubmissionReceipts: { PALMS: ok },
        },
        M,
      ),
    ).toBe(false);
  });

  test("a receipt with success missing or not strictly true is not an import", () => {
    expect(
      isEffectiveRtLockRow(
        {
          rtLock: { meetingDate: M, slipsMeetingDate: M },
          bniWorkerSubmissionReceipts: {
            PALMS: { result: { success: "true" } },
            SLIPS_AUDIT: { result: {} },
          },
        },
        M,
      ),
    ).toBe(false);
  });
});

describe("rtLockGaps", () => {
  test("is empty exactly when the row is effective", () => {
    const row = {
      rtLock: { meetingDate: M, slipsMeetingDate: M },
      bniWorkerSubmissionReceipts: { PALMS: ok, SLIPS_AUDIT: ok },
    };
    expect(rtLockGaps(row, M)).toEqual([]);
  });

  test("names every missing piece of proof", () => {
    const gaps = rtLockGaps({ rtLock: { meetingDate: M, slipsMeetingDate: "2026-09-30" } }, M);
    expect(gaps).toEqual([
      "no successful PALMS import receipt",
      "Slips Audit was read for 2026-09-30, not 2026-10-07",
    ]);
  });
});

describe("findEffectiveRtLock", () => {
  const CHAPTER = "289a3115-e6a5-4836-af88-f85cf1afc58e";
  const effective = {
    rtLock: { meetingDate: M, slipsMeetingDate: M },
    bniWorkerSubmissionReceipts: { PALMS: ok, SLIPS_AUDIT: ok },
  };

  function dbReturning(rows: unknown[]) {
    const findMany = vi.fn().mockResolvedValue(rows);
    return { db: { bniFetchJob: { findMany } } as never, findMany };
  }

  test("asks only for this chapter's COMPLETED jobs marked for this meeting, earliest first", async () => {
    const { db, findMany } = dbReturning([]);
    await findEffectiveRtLock(db, CHAPTER, M);
    expect(findMany).toHaveBeenCalledTimes(1);
    expect(findMany.mock.calls[0][0]).toMatchObject({
      where: {
        chapterId: CHAPTER,
        status: "COMPLETED",
        completedAt: { not: null },
        resultData: { path: ["rtLock", "meetingDate"], equals: M },
      },
      orderBy: { completedAt: "asc" },
    });
  });

  test("returns the earliest row that passes the predicate, skipping earlier rows that do not", async () => {
    const { db } = dbReturning([
      { id: "early-not-effective", completedAt: new Date("2026-10-06T16:05:00Z"), triggerType: "RT_LOCK", resultData: { rtLock: { meetingDate: M } } },
      { id: "first-effective", completedAt: new Date("2026-10-06T16:11:00Z"), triggerType: "RT_LOCK", resultData: effective },
      { id: "second-effective", completedAt: new Date("2026-10-06T16:40:00Z"), triggerType: "MANUAL", resultData: effective },
    ]);
    const lock = await findEffectiveRtLock(db, CHAPTER, M);
    expect(lock).toEqual({
      id: "first-effective",
      completedAt: new Date("2026-10-06T16:11:00Z"),
      triggerType: "RT_LOCK",
    });
  });

  test("returns null when no candidate passes the predicate", async () => {
    const { db } = dbReturning([
      { id: "a", completedAt: new Date("2026-10-06T16:11:00Z"), triggerType: "RT_LOCK", resultData: { rtLock: { meetingDate: M, slipsMeetingDate: M } } },
    ]);
    expect(await findEffectiveRtLock(db, CHAPTER, M)).toBeNull();
  });

  test("returns null when there are no candidates", async () => {
    const { db } = dbReturning([]);
    expect(await findEffectiveRtLock(db, CHAPTER, M)).toBeNull();
  });

  test("a row without a completion time is never a lock", async () => {
    const { db } = dbReturning([{ id: "a", completedAt: null, triggerType: "RT_LOCK", resultData: effective }]);
    expect(await findEffectiveRtLock(db, CHAPTER, M)).toBeNull();
  });
});
