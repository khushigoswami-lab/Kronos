// @vitest-environment node
//
// R&T lock — shared time helpers and the effective-lock predicate.
//
// The fixtures below are the contract the app side must reproduce
// (src/lib/bni-automation/__tests__/rt-lock-time.test.ts). Every instant is
// pinned in UTC; Kronos is Asia/Kolkata (UTC+5:30, no DST), WEDNESDAY, cutoff
// offset -1 at "21:30", so for the Wed 2026-10-07 meeting:
//   cutoffAt    = Tue 2026-10-06 21:30 IST = 2026-10-06T16:00:00.000Z
//   windowEndAt = Wed 2026-10-07 23:59:59.999 IST = 2026-10-07T18:29:59.999Z
import { vi, describe, test, expect } from "vitest";

vi.mock("../db/prisma", async () => ({
  prisma: (await import("./helpers/fake-job-db")).fakeDb.prisma,
}));
vi.mock("../utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  getRtLockCycle,
  getRtLockCycleForMeeting,
  isInRtLockWindow,
  nextRtLockCutoff,
  quietStartAt,
  formatChapterTime,
  ymdToLocalDate,
  type RtLockChapter,
} from "../utils/rt-lock-time";
import { isEffectiveRtLockRow } from "../queue/rt-lock";

const KRONOS: RtLockChapter = {
  meetingDay: "WEDNESDAY",
  timezone: "Asia/Kolkata",
  slipCutoffDayOffset: -1,
  slipCutoffTimeOfDay: "21:30",
};

const iso = (d: Date) => d.toISOString();

describe("getRtLockCycle", () => {
  test("1. Kronos on Tue 04:30Z: meeting 2026-10-07, cutoff Tue 21:30 IST, window ends Wed 23:59:59.999 IST", () => {
    const cycle = getRtLockCycle(new Date("2026-10-06T04:30:00Z"), KRONOS);
    expect(cycle.meetingDate).toBe("2026-10-07");
    expect(iso(cycle.cutoffAt)).toBe("2026-10-06T16:00:00.000Z");
    expect(iso(cycle.windowEndAt)).toBe("2026-10-07T18:29:59.999Z");
  });

  test("3. last millisecond of the meeting day still belongs to that meeting; the next ms rolls to the next week", () => {
    const last = getRtLockCycle(new Date("2026-10-07T18:29:59.999Z"), KRONOS);
    expect(last.meetingDate).toBe("2026-10-07");
    const next = getRtLockCycle(new Date("2026-10-07T18:30:00.000Z"), KRONOS);
    expect(next.meetingDate).toBe("2026-10-14");
    expect(iso(next.cutoffAt)).toBe("2026-10-13T16:00:00.000Z");
  });

  test("4. Thu 03:00 IST (still Wed in UTC) resolves the NEXT meeting in the chapter calendar (defect #10)", () => {
    // 2026-10-07T21:30Z is Thu 8 Oct 03:00 IST; the UTC date is still the 7th.
    const cycle = getRtLockCycle(new Date("2026-10-07T21:30:00Z"), KRONOS);
    expect(cycle.meetingDate).toBe("2026-10-14");
  });

  test("on the meeting day itself the meeting is today", () => {
    expect(getRtLockCycle(new Date("2026-10-07T04:30:00Z"), KRONOS).meetingDate).toBe("2026-10-07");
  });

  test("5. America/New_York meeting 2026-11-04: cutoff Tue 21:30 EST = 02:30Z on the 4th", () => {
    const ny: RtLockChapter = { ...KRONOS, timezone: "America/New_York" };
    const cycle = getRtLockCycle(new Date("2026-11-03T12:00:00Z"), ny);
    expect(cycle.meetingDate).toBe("2026-11-04");
    expect(iso(cycle.cutoffAt)).toBe("2026-11-04T02:30:00.000Z");
    // Window end is local midnight after the meeting: Thu 5 Nov 00:00 EST = 05:00Z.
    expect(iso(cycle.windowEndAt)).toBe("2026-11-05T04:59:59.999Z");
  });

  test("DST is evaluated at the cutoff instant, not at the meeting: cutoff on the EDT side of a fall-back", () => {
    // DST ends Sun 2026-11-01. Meeting Wed 11-04 with offset -5 puts the cutoff
    // on Fri 10-30 21:30 EDT (UTC-4) = 2026-10-31T01:30:00Z.
    const ny: RtLockChapter = { ...KRONOS, timezone: "America/New_York", slipCutoffDayOffset: -5 };
    const cycle = getRtLockCycle(new Date("2026-10-29T12:00:00Z"), ny);
    expect(cycle.meetingDate).toBe("2026-11-04");
    expect(iso(cycle.cutoffAt)).toBe("2026-10-31T01:30:00.000Z");
  });

  test("a malformed cutoff time falls back to the 21:30 default", () => {
    const cycle = getRtLockCycle(new Date("2026-10-06T04:30:00Z"), { ...KRONOS, slipCutoffTimeOfDay: "nonsense" });
    expect(iso(cycle.cutoffAt)).toBe("2026-10-06T16:00:00.000Z");
  });

  test("a missing offset falls back to -1 (T-1)", () => {
    const cycle = getRtLockCycle(new Date("2026-10-06T04:30:00Z"), {
      meetingDay: "WEDNESDAY",
      timezone: "Asia/Kolkata",
    });
    expect(iso(cycle.cutoffAt)).toBe("2026-10-06T16:00:00.000Z");
  });
});

describe("getRtLockCycleForMeeting (T3: the lock job names its meeting, the claim filter needs that meeting's window)", () => {
  test("Kronos 2026-10-07 gives the same instants getRtLockCycle derives on the Tuesday before", () => {
    const named = getRtLockCycleForMeeting("2026-10-07", KRONOS);
    expect(named.meetingDate).toBe("2026-10-07");
    expect(iso(named.cutoffAt)).toBe("2026-10-06T16:00:00.000Z");
    expect(iso(named.windowEndAt)).toBe("2026-10-07T18:29:59.999Z");
    const derived = getRtLockCycle(new Date("2026-10-06T04:30:00Z"), KRONOS);
    expect(iso(named.cutoffAt)).toBe(iso(derived.cutoffAt));
    expect(iso(named.windowEndAt)).toBe(iso(derived.windowEndAt));
  });

  test("it does not depend on today: a past meeting keeps its own window (an RT_LOCK claimed a week late can be recognised as expired)", () => {
    const named = getRtLockCycleForMeeting("2026-09-30", KRONOS);
    expect(iso(named.cutoffAt)).toBe("2026-09-29T16:00:00.000Z");
    expect(iso(named.windowEndAt)).toBe("2026-09-30T18:29:59.999Z");
  });

  test("America/New_York 2026-11-04 matches the cycle fixture (cutoff 02:30Z on the 4th)", () => {
    const ny: RtLockChapter = { ...KRONOS, timezone: "America/New_York" };
    const named = getRtLockCycleForMeeting("2026-11-04", ny);
    expect(iso(named.cutoffAt)).toBe("2026-11-04T02:30:00.000Z");
    expect(iso(named.windowEndAt)).toBe("2026-11-05T04:59:59.999Z");
  });

  test("rejects anything that is not YYYY-MM-DD", () => {
    expect(() => getRtLockCycleForMeeting("07/10/2026", KRONOS)).toThrow();
    expect(() => getRtLockCycleForMeeting("", KRONOS)).toThrow();
  });
});

describe("isInRtLockWindow", () => {
  const cycle = getRtLockCycle(new Date("2026-10-06T04:30:00Z"), KRONOS);

  test("2. 15:59:59.999Z is outside the window; 16:00:00.000Z is inside", () => {
    expect(isInRtLockWindow(new Date("2026-10-06T15:59:59.999Z"), cycle)).toBe(false);
    expect(isInRtLockWindow(new Date("2026-10-06T16:00:00.000Z"), cycle)).toBe(true);
  });

  test("3. 18:29:59.999Z on the meeting day is inside; 18:30:00.000Z is outside", () => {
    expect(isInRtLockWindow(new Date("2026-10-07T18:29:59.999Z"), cycle)).toBe(true);
    expect(isInRtLockWindow(new Date("2026-10-07T18:30:00.000Z"), cycle)).toBe(false);
  });
});

describe("nextRtLockCutoff", () => {
  test("before the cutoff it is this week's cutoff", () => {
    expect(iso(nextRtLockCutoff(new Date("2026-10-06T04:30:00Z"), KRONOS))).toBe("2026-10-06T16:00:00.000Z");
  });

  test("exactly at the cutoff it is already next week's (strictly after now)", () => {
    expect(iso(nextRtLockCutoff(new Date("2026-10-06T16:00:00.000Z"), KRONOS))).toBe("2026-10-13T16:00:00.000Z");
  });

  test("6. one millisecond after the cutoff it is next week's cutoff", () => {
    expect(iso(nextRtLockCutoff(new Date("2026-10-06T16:00:00.001Z"), KRONOS))).toBe("2026-10-13T16:00:00.000Z");
  });

  test("on the meeting day (inside the window) it is next week's cutoff", () => {
    expect(iso(nextRtLockCutoff(new Date("2026-10-07T08:00:00Z"), KRONOS))).toBe("2026-10-13T16:00:00.000Z");
  });
});

describe("quietStartAt", () => {
  test("is the cutoff minus the quiet period", () => {
    const cycle = getRtLockCycle(new Date("2026-10-06T04:30:00Z"), KRONOS);
    expect(iso(quietStartAt(cycle, 20 * 60_000))).toBe("2026-10-06T15:40:00.000Z");
  });
});

describe("formatChapterTime", () => {
  test("7. Asia/Kolkata renders with the IST suffix", () => {
    expect(formatChapterTime(new Date("2026-10-06T16:11:00Z"), "Asia/Kolkata")).toBe("Tue 6 Oct, 21:41 IST");
  });

  test("midnight renders as 00:xx, never 24:xx", () => {
    expect(formatChapterTime(new Date("2026-10-07T18:30:00Z"), "Asia/Kolkata")).toBe("Thu 8 Oct, 00:00 IST");
  });

  test("September is abbreviated Sep regardless of locale quirks", () => {
    expect(formatChapterTime(new Date("2026-09-29T16:00:00Z"), "Asia/Kolkata")).toBe("Tue 29 Sep, 21:30 IST");
  });
});

describe("ymdToLocalDate", () => {
  test("returns a host-local midnight on that calendar day, whatever the host offset", () => {
    const d = ymdToLocalDate("2026-10-07");
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 9, 7]);
    expect([d.getHours(), d.getMinutes()]).toEqual([0, 0]);
  });

  test("rejects anything that is not YYYY-MM-DD", () => {
    expect(() => ymdToLocalDate("07/10/2026")).toThrow();
  });
});

describe("isEffectiveRtLockRow (8. predicate fixture table)", () => {
  const M = "2026-10-07";
  const ok = { v: 1, payloadHash: "h", result: { success: true } };
  const bad = { v: 1, payloadHash: "h", result: { success: false } };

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
});
