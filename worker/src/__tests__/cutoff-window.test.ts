// @vitest-environment node
import { isInCutoffWindow, type ChapterScheduleInfo } from "../utils/cutoff-window";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Build a UTC Date for a chapter-local wall-clock instant in Asia/Kolkata.
 * IST is UTC+5:30 with NO DST, so the conversion is a static offset.
 *
 *   istDate(2026, 5, 5, 21, 30) → the UTC Date representing 2026-05-05 21:30 IST
 *
 * 2026-05-05 is a Tuesday; 2026-05-06 is a Wednesday (matches meeting-schedule.test.ts).
 */
function istDate(year: number, month: number, day: number, hour: number, minute: number): Date {
  // IST = UTC + 5:30 → UTC = IST - 5:30
  return new Date(Date.UTC(year, month - 1, day, hour - 5, minute - 30));
}

/**
 * Build a UTC Date for a chapter-local wall-clock instant in America/New_York.
 *
 * This wrapper picks the UTC offset based on the date — NY observes DST:
 *   EST (UTC-5): standard time, roughly November → early March
 *   EDT (UTC-4): daylight time, roughly mid-March → early November
 *
 * The exact transition dates each year vary; for the dates we test (mid-May,
 * mid-November, etc.), the offset is unambiguous and hard-coded.
 *
 * If a caller needs a moment near a DST transition, pass `tzOffsetHours`
 * explicitly to override.
 */
function nyDate(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  tzOffsetHours?: number,
): Date {
  // Default: pick EDT for March-November, EST otherwise.
  // (Crude, but sufficient for our test dates which all sit well inside one period.)
  let offset = tzOffsetHours;
  if (offset === undefined) {
    // EDT (UTC-4): mid-March to early-November
    // EST (UTC-5): early-November to mid-March
    if (month > 3 && month < 11) {
      offset = -4;
    } else if (month === 3 && day >= 15) {
      offset = -4;
    } else if (month === 11 && day < 5) {
      offset = -4;
    } else {
      offset = -5;
    }
  }
  return new Date(Date.UTC(year, month - 1, day, hour - offset, minute));
}

const KRONOS_DEFAULT: ChapterScheduleInfo = {
  meetingDay: "WEDNESDAY",
  timezone: "Asia/Kolkata",
  slipCutoffDayOffset: -1,
  slipCutoffTimeOfDay: "21:30",
};

// ---------------------------------------------------------------------------
// 1. Kronos default config (dayOffset=-1, time=21:30, Wed, IST)
// ---------------------------------------------------------------------------
// Reference week: Tue 2026-05-05 + Wed 2026-05-06. Same dates used in
// meeting-schedule.test.ts.

describe("isInCutoffWindow — Kronos default (T-1 21:30 IST, Wed meeting)", () => {
  test("Tuesday 21:30 IST (cutoff start) → true", () => {
    expect(isInCutoffWindow(istDate(2026, 5, 5, 21, 30), KRONOS_DEFAULT)).toBe(true);
  });

  test("Tuesday 21:29 IST (one minute before cutoff) → false", () => {
    expect(isInCutoffWindow(istDate(2026, 5, 5, 21, 29), KRONOS_DEFAULT)).toBe(false);
  });

  test("Tuesday 22:00 IST (after cutoff) → true", () => {
    expect(isInCutoffWindow(istDate(2026, 5, 5, 22, 0), KRONOS_DEFAULT)).toBe(true);
  });

  test("Wednesday 00:01 IST (just after midnight, meeting day) → true", () => {
    expect(isInCutoffWindow(istDate(2026, 5, 6, 0, 1), KRONOS_DEFAULT)).toBe(true);
  });

  test("Wednesday 14:00 IST (meeting day, daytime) → true", () => {
    expect(isInCutoffWindow(istDate(2026, 5, 6, 14, 0), KRONOS_DEFAULT)).toBe(true);
  });

  test("Wednesday 23:59 IST (end of meeting day) → true", () => {
    expect(isInCutoffWindow(istDate(2026, 5, 6, 23, 59), KRONOS_DEFAULT)).toBe(true);
  });

  test("Thursday 00:01 IST (after meeting day, window closed) → false", () => {
    expect(isInCutoffWindow(istDate(2026, 5, 7, 0, 1), KRONOS_DEFAULT)).toBe(false);
  });

  test("Tuesday 14:00 IST (before cutoff time on cutoff day) → false", () => {
    expect(isInCutoffWindow(istDate(2026, 5, 5, 14, 0), KRONOS_DEFAULT)).toBe(false);
  });

  test("Monday 21:30 IST (cutoff time, but T-2 — not the cutoff day) → false", () => {
    expect(isInCutoffWindow(istDate(2026, 5, 4, 21, 30), KRONOS_DEFAULT)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 2. Same-day cutoff (dayOffset=0, time="07:00", Wed meeting, IST)
// ---------------------------------------------------------------------------

describe("isInCutoffWindow — same-day cutoff (dayOffset=0, 07:00 IST, Wed)", () => {
  const SAME_DAY_CUTOFF: ChapterScheduleInfo = {
    meetingDay: "WEDNESDAY",
    timezone: "Asia/Kolkata",
    slipCutoffDayOffset: 0,
    slipCutoffTimeOfDay: "07:00",
  };

  test("Wednesday 07:00 IST (cutoff start) → true", () => {
    expect(isInCutoffWindow(istDate(2026, 5, 6, 7, 0), SAME_DAY_CUTOFF)).toBe(true);
  });

  test("Wednesday 06:59 IST (one minute before cutoff) → false", () => {
    expect(isInCutoffWindow(istDate(2026, 5, 6, 6, 59), SAME_DAY_CUTOFF)).toBe(false);
  });

  test("Wednesday 23:59 IST (end of meeting day) → true", () => {
    expect(isInCutoffWindow(istDate(2026, 5, 6, 23, 59), SAME_DAY_CUTOFF)).toBe(true);
  });

  test("Tuesday 21:30 IST (no longer T-1 anchor for same-day cutoff) → false", () => {
    expect(isInCutoffWindow(istDate(2026, 5, 5, 21, 30), SAME_DAY_CUTOFF)).toBe(false);
  });

  test("Thursday 00:01 IST (after meeting day) → false", () => {
    expect(isInCutoffWindow(istDate(2026, 5, 7, 0, 1), SAME_DAY_CUTOFF)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 3. Custom time (dayOffset=-1, time="18:00", Wed meeting, IST)
// ---------------------------------------------------------------------------

describe("isInCutoffWindow — custom time (dayOffset=-1, 18:00 IST, Wed)", () => {
  const CUSTOM_TIME: ChapterScheduleInfo = {
    meetingDay: "WEDNESDAY",
    timezone: "Asia/Kolkata",
    slipCutoffDayOffset: -1,
    slipCutoffTimeOfDay: "18:00",
  };

  test("Tuesday 18:00 IST (cutoff start) → true", () => {
    expect(isInCutoffWindow(istDate(2026, 5, 5, 18, 0), CUSTOM_TIME)).toBe(true);
  });

  test("Tuesday 17:59 IST (one minute before cutoff) → false", () => {
    expect(isInCutoffWindow(istDate(2026, 5, 5, 17, 59), CUSTOM_TIME)).toBe(false);
  });

  test("Wednesday 23:59 IST (window persists till end of meeting day) → true", () => {
    expect(isInCutoffWindow(istDate(2026, 5, 6, 23, 59), CUSTOM_TIME)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 4. Week-long window (dayOffset=-7, time="09:00", Wed meeting, IST)
// ---------------------------------------------------------------------------
//
// SEMANTIC NOTE on dayOffset=-7: the window for a given meeting M is
//   [M - 7d at 09:00, M at 23:59:59]
// which spans 7 full days + the final 15 hours of the meeting day, i.e.
// just over a week. Consecutive weekly windows OVERLAP (each one starts a
// week before the meeting; the previous meeting's window also covered that
// same instant). So at any instant whose chapter-local day-of-week is
// Wednesday, we are inside the window of TODAY'S meeting (which extends
// back a week). And on any post-meeting Thursday morning, we are inside
// the window of NEXT week's meeting (whose cutoff fired this Wednesday at
// 09:00).
//
// This is an unavoidable consequence of letting `dayOffset = -7`: the
// window length exceeds the cycle period, so the function reports "in
// window" continuously. In practice no real chapter sets dayOffset=-7,
// but we test it for boundary behavior and to confirm the math holds.
//
// The tests below verify behavior that follows directly from the
// contract semantics (`[next-meeting + dayOffset days @ cutoffTime,
// next-meeting @ 23:59:59]`), without imposing an ad-hoc "post-meeting
// cooldown" that would muddy the spec.

describe("isInCutoffWindow — week-long window (dayOffset=-7, 09:00 IST, Wed)", () => {
  const WEEK_LONG: ChapterScheduleInfo = {
    meetingDay: "WEDNESDAY",
    timezone: "Asia/Kolkata",
    slipCutoffDayOffset: -7,
    slipCutoffTimeOfDay: "09:00",
  };

  test("Last Wednesday 09:00 IST (exactly one full week before meeting @09:00) → true", () => {
    // Reference meeting = Wed 2026-05-06; one week earlier = Wed 2026-04-29.
    // From that instant's perspective, today is a Wednesday and "upcoming meeting"
    // is today (2026-04-29); the window for today (with dayOffset=-7) extends
    // back to 2026-04-22 09:00, so 2026-04-29 09:00 is mid-window.
    expect(isInCutoffWindow(istDate(2026, 4, 29, 9, 0), WEEK_LONG)).toBe(true);
  });

  test("This Tuesday 14:00 IST (1 day before meeting, well inside the week-long window) → true", () => {
    expect(isInCutoffWindow(istDate(2026, 5, 5, 14, 0), WEEK_LONG)).toBe(true);
  });

  test("This Wednesday 23:59 IST (end of meeting day) → true", () => {
    expect(isInCutoffWindow(istDate(2026, 5, 6, 23, 59), WEEK_LONG)).toBe(true);
  });

  test("This Wednesday 08:59 IST (before cutoff on a meeting day) → true (window for today's meeting opened a week ago)", () => {
    // With dayOffset=-7, today's meeting's cutoff fired 7 days ago at 09:00 — we're
    // well inside today's meeting window regardless of today's time-of-day.
    expect(isInCutoffWindow(istDate(2026, 5, 6, 8, 59), WEEK_LONG)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 5. Non-IST chapter: Monday meeting, America/New_York, dayOffset=-1, time=20:00
// ---------------------------------------------------------------------------
//
// DST awareness: this test set picks dates in mid-May (EDT, UTC-4) where the
// offset is stable and unambiguous. The internal implementation uses
// minute-of-week arithmetic in CHAPTER-LOCAL time, derived from
// `Intl.DateTimeFormat` with `timeZone: "America/New_York"`. Because we never
// construct an absolute UTC instant from a chapter-local datetime ourselves
// — we only EXTRACT chapter-local clock fields from a known UTC `now` — the
// implementation is automatically DST-correct: Intl handles the offset.
//
// To prove this concretely, the final test pumps a moment three days before
// a NY "spring forward" transition (2026-03-08 02:00 → 03:00) and confirms
// the result is unaffected.

describe("isInCutoffWindow — Monday meeting, America/New_York", () => {
  const NY_MONDAY: ChapterScheduleInfo = {
    meetingDay: "MONDAY",
    timezone: "America/New_York",
    slipCutoffDayOffset: -1,
    slipCutoffTimeOfDay: "20:00",
  };

  // Reference: Monday 2026-05-04 (NY meeting day). Day before = Sunday 2026-05-03.

  test("Sunday 20:00 NY (cutoff start) → true", () => {
    expect(isInCutoffWindow(nyDate(2026, 5, 3, 20, 0), NY_MONDAY)).toBe(true);
  });

  test("Sunday 19:59 NY (one minute before cutoff) → false", () => {
    expect(isInCutoffWindow(nyDate(2026, 5, 3, 19, 59), NY_MONDAY)).toBe(false);
  });

  test("Monday 23:59 NY (end of meeting day) → true", () => {
    expect(isInCutoffWindow(nyDate(2026, 5, 4, 23, 59), NY_MONDAY)).toBe(true);
  });

  test("Tuesday 00:01 NY (after meeting day) → false", () => {
    expect(isInCutoffWindow(nyDate(2026, 5, 5, 0, 1), NY_MONDAY)).toBe(false);
  });

  test("DST boundary: March 5 2026 evening (just before spring-forward weekend) → cutoff start logic unchanged", () => {
    // 2026 NY DST starts Sunday March 8 at 02:00 (skipping to 03:00 EDT). We
    // pick the immediately prior Sunday (March 1) as a stable EST date and
    // verify cutoff anchoring still resolves correctly.
    //
    // Monday meeting: March 2 2026. Cutoff start = Sunday March 1, 20:00 EST.
    // We pass the UTC instant for "Sunday March 1 2026 20:00 EST" (= UTC-5).
    const inst = nyDate(2026, 3, 1, 20, 0, -5);
    expect(isInCutoffWindow(inst, NY_MONDAY)).toBe(true);

    // One minute earlier on the same day → still EST, before cutoff → false
    const inst2 = nyDate(2026, 3, 1, 19, 59, -5);
    expect(isInCutoffWindow(inst2, NY_MONDAY)).toBe(false);

    // After spring-forward weekend: Sunday March 8 2026 at 20:00 EDT (UTC-4)
    // — different UTC offset, but same chapter-local clock semantics.
    const inst3 = nyDate(2026, 3, 8, 20, 0, -4);
    expect(isInCutoffWindow(inst3, NY_MONDAY)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 6. Missing/malformed config falls back to defaults (T-1 21:30)
// ---------------------------------------------------------------------------

describe("isInCutoffWindow — defaults fallback", () => {
  const NO_CONFIG: ChapterScheduleInfo = {
    meetingDay: "WEDNESDAY",
    timezone: "Asia/Kolkata",
    // both cutoff fields omitted → defaults: -1, "21:30"
  };

  test("Tuesday 21:30 IST → true (matches Kronos default)", () => {
    expect(isInCutoffWindow(istDate(2026, 5, 5, 21, 30), NO_CONFIG)).toBe(true);
  });

  test("Tuesday 21:29 IST → false", () => {
    expect(isInCutoffWindow(istDate(2026, 5, 5, 21, 29), NO_CONFIG)).toBe(false);
  });

  test("Wednesday 23:59 IST → true", () => {
    expect(isInCutoffWindow(istDate(2026, 5, 6, 23, 59), NO_CONFIG)).toBe(true);
  });

  test("Thursday 00:01 IST → false", () => {
    expect(isInCutoffWindow(istDate(2026, 5, 7, 0, 1), NO_CONFIG)).toBe(false);
  });

  test("Monday 21:30 IST → false (T-2, not cutoff day)", () => {
    expect(isInCutoffWindow(istDate(2026, 5, 4, 21, 30), NO_CONFIG)).toBe(false);
  });

  test("malformed time string falls back to 21:30", () => {
    const malformed: ChapterScheduleInfo = {
      meetingDay: "WEDNESDAY",
      timezone: "Asia/Kolkata",
      slipCutoffTimeOfDay: "not a time",
    };
    expect(isInCutoffWindow(istDate(2026, 5, 5, 21, 30), malformed)).toBe(true);
    expect(isInCutoffWindow(istDate(2026, 5, 5, 21, 29), malformed)).toBe(false);
  });
});
