// @vitest-environment node
//
// R&T lock - app-side time helper. The worker has its own copy
// (worker/src/utils/rt-lock-time.ts); the fixtures here are the same instants
// as worker/src/__tests__/rt-lock-time.test.ts, pinned in UTC.
//
// T2 only needs to know WHICH meeting a deck request is for, as the chapter's own
// calendar date: that is the key the worker stamps on the lock job
// (resultData.rtLock.meetingDate).
import { describe, test, expect } from "vitest";

import {
  chapterLocalYmd,
  formatChapterTime,
  formatMeetingDay,
  getRtLockCycle,
  getRtLockCycleForMeeting,
  isInRtLockWindow,
  type RtLockChapter,
} from "../rt-lock-time";
import { computeCutoffTimestamp } from "@/lib/ppt/cutoff-timestamp";

describe("chapterLocalYmd", () => {
  test("Kronos: a UTC instant is read on the chapter's own calendar (IST is UTC+5:30)", () => {
    // Tue 04:30Z is Tue 10:00 IST.
    expect(chapterLocalYmd(new Date("2026-10-06T04:30:00Z"), "Asia/Kolkata")).toBe("2026-10-06");
    // Tue 18:29:59.999Z is still Tue 23:59:59.999 IST; the next ms is Wed 00:00 IST.
    expect(chapterLocalYmd(new Date("2026-10-06T18:29:59.999Z"), "Asia/Kolkata")).toBe("2026-10-06");
    expect(chapterLocalYmd(new Date("2026-10-06T18:30:00.000Z"), "Asia/Kolkata")).toBe("2026-10-07");
  });

  test("the UTC date is not the chapter date between 18:30Z and midnight (defect #10 shape)", () => {
    // 2026-10-07T21:30Z is Thu 8 Oct 03:00 IST while the UTC date is still the 7th.
    expect(chapterLocalYmd(new Date("2026-10-07T21:30:00Z"), "Asia/Kolkata")).toBe("2026-10-08");
  });

  test("a date-only string (UTC midnight) lands on the same chapter date for Kronos", () => {
    expect(chapterLocalYmd(new Date("2026-10-07"), "Asia/Kolkata")).toBe("2026-10-07");
  });

  test("America/New_York: 02:30Z on 4 Nov is still 3 Nov (21:30 EST), DST-aware", () => {
    expect(chapterLocalYmd(new Date("2026-11-04T02:30:00Z"), "America/New_York")).toBe("2026-11-03");
    expect(chapterLocalYmd(new Date("2026-10-31T01:30:00Z"), "America/New_York")).toBe("2026-10-30");
  });

  test("zero-pads month and day", () => {
    expect(chapterLocalYmd(new Date("2026-01-05T06:00:00Z"), "Asia/Kolkata")).toBe("2026-01-05");
  });

  test("an unknown timezone throws instead of guessing a date", () => {
    expect(() => chapterLocalYmd(new Date("2026-10-07T00:00:00Z"), "Not/AZone")).toThrow();
  });

  test("agrees with the date the existing cutoff computation derives (cutoff = M - 1 day at 21:30)", () => {
    // computeCutoffTimestamp(M) reads M with the same chapter-local rule, so for the
    // instant a deck request carries the YMD we stamp must give the same cutoff day.
    const chapter = {
      meetingDay: "WEDNESDAY" as const,
      timezone: "Asia/Kolkata",
      slipCutoffDayOffset: -1,
      slipCutoffTimeOfDay: "21:30",
    };
    for (const raw of ["2026-10-07", "2026-10-07T00:00:00.000Z", "2026-10-07T05:30:00+05:30"]) {
      const requested = new Date(raw);
      const ymd = chapterLocalYmd(requested, chapter.timezone);
      expect(ymd).toBe("2026-10-07");
      expect(computeCutoffTimestamp(requested, chapter).toISOString()).toBe("2026-10-06T16:00:00.000Z");
    }
  });
});

// ---------------------------------------------------------------------------
// T3: the app needs the lock WINDOW too (the submit guard and "Fetch now" must know whether it is
// still the chapter's lock window). These fixtures are the worker's, instant for instant
// (worker/src/__tests__/rt-lock-time.test.ts); keep the two files in step.
// ---------------------------------------------------------------------------
const KRONOS: RtLockChapter = {
  meetingDay: "WEDNESDAY",
  timezone: "Asia/Kolkata",
  slipCutoffDayOffset: -1,
  slipCutoffTimeOfDay: "21:30",
};
const iso = (d: Date) => d.toISOString();

describe("getRtLockCycle (contract fixtures, identical to the worker)", () => {
  test("1. Kronos on Tue 04:30Z: meeting 2026-10-07, cutoff Tue 21:30 IST, window ends Wed 23:59:59.999 IST", () => {
    const cycle = getRtLockCycle(new Date("2026-10-06T04:30:00Z"), KRONOS);
    expect(cycle.meetingDate).toBe("2026-10-07");
    expect(iso(cycle.cutoffAt)).toBe("2026-10-06T16:00:00.000Z");
    expect(iso(cycle.windowEndAt)).toBe("2026-10-07T18:29:59.999Z");
  });

  test("3. last millisecond of the meeting day still belongs to that meeting; the next ms rolls to the next week", () => {
    expect(getRtLockCycle(new Date("2026-10-07T18:29:59.999Z"), KRONOS).meetingDate).toBe("2026-10-07");
    const next = getRtLockCycle(new Date("2026-10-07T18:30:00.000Z"), KRONOS);
    expect(next.meetingDate).toBe("2026-10-14");
    expect(iso(next.cutoffAt)).toBe("2026-10-13T16:00:00.000Z");
  });

  test("4. Thu 03:00 IST (still Wed in UTC) resolves the NEXT meeting in the chapter calendar (defect #10)", () => {
    expect(getRtLockCycle(new Date("2026-10-07T21:30:00Z"), KRONOS).meetingDate).toBe("2026-10-14");
  });

  test("5. America/New_York meeting 2026-11-04: cutoff Tue 21:30 EST = 02:30Z on the 4th", () => {
    const ny: RtLockChapter = { ...KRONOS, timezone: "America/New_York" };
    const cycle = getRtLockCycle(new Date("2026-11-03T12:00:00Z"), ny);
    expect(cycle.meetingDate).toBe("2026-11-04");
    expect(iso(cycle.cutoffAt)).toBe("2026-11-04T02:30:00.000Z");
    expect(iso(cycle.windowEndAt)).toBe("2026-11-05T04:59:59.999Z");
  });

  test("DST is evaluated at the cutoff instant: cutoff on the EDT side of a fall-back", () => {
    const ny: RtLockChapter = { ...KRONOS, timezone: "America/New_York", slipCutoffDayOffset: -5 };
    const cycle = getRtLockCycle(new Date("2026-10-29T12:00:00Z"), ny);
    expect(cycle.meetingDate).toBe("2026-11-04");
    expect(iso(cycle.cutoffAt)).toBe("2026-10-31T01:30:00.000Z");
  });

  test("a malformed cutoff time falls back to 21:30 and a missing offset to -1", () => {
    const now = new Date("2026-10-06T04:30:00Z");
    expect(iso(getRtLockCycle(now, { ...KRONOS, slipCutoffTimeOfDay: "nonsense" }).cutoffAt)).toBe("2026-10-06T16:00:00.000Z");
    expect(iso(getRtLockCycle(now, { meetingDay: "WEDNESDAY", timezone: "Asia/Kolkata" }).cutoffAt)).toBe("2026-10-06T16:00:00.000Z");
  });

  test("an unknown timezone throws instead of guessing", () => {
    expect(() => getRtLockCycle(new Date("2026-10-06T04:30:00Z"), { ...KRONOS, timezone: "Not/AZone" })).toThrow();
  });
});

describe("getRtLockCycleForMeeting", () => {
  test("a named meeting keeps its own window whatever today is", () => {
    const named = getRtLockCycleForMeeting("2026-10-07", KRONOS);
    expect(named.meetingDate).toBe("2026-10-07");
    expect(iso(named.cutoffAt)).toBe("2026-10-06T16:00:00.000Z");
    expect(iso(named.windowEndAt)).toBe("2026-10-07T18:29:59.999Z");
    expect(() => getRtLockCycleForMeeting("07/10/2026", KRONOS)).toThrow();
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

describe("formatChapterTime / formatMeetingDay (the words the owner reads)", () => {
  test("7. Asia/Kolkata renders with the IST suffix", () => {
    expect(formatChapterTime(new Date("2026-10-06T16:11:00Z"), "Asia/Kolkata")).toBe("Tue 6 Oct, 21:41 IST");
  });

  test("midnight renders as 00:xx, never 24:xx", () => {
    expect(formatChapterTime(new Date("2026-10-07T18:30:00Z"), "Asia/Kolkata")).toBe("Thu 8 Oct, 00:00 IST");
  });

  test("September is abbreviated Sep", () => {
    expect(formatChapterTime(new Date("2026-09-29T16:00:00Z"), "Asia/Kolkata")).toBe("Tue 29 Sep, 21:30 IST");
  });

  test("a meeting date is named by its weekday: 2026-10-07 is Wed 7 Oct", () => {
    expect(formatMeetingDay("2026-10-07")).toBe("Wed 7 Oct");
    expect(formatMeetingDay("2026-11-04")).toBe("Wed 4 Nov");
  });
});
