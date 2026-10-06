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

import { chapterLocalYmd } from "../rt-lock-time";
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
