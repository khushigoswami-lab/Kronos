import { describe, it, expect } from "vitest";
import {
  computeCutoffTimestamp,
  type ChapterCutoffConfig,
} from "../cutoff-timestamp";

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

/**
 * Build a UTC Date representing a chapter-local calendar date (midnight in
 * the chapter's timezone). Used to construct test inputs that unambiguously
 * resolve to the intended local date.
 *
 *   chapterLocalMidnight(2026, 5, 13, "Asia/Kolkata") →
 *     UTC instant equal to 2026-05-13T00:00:00 IST = 2026-05-12T18:30:00Z
 *
 * Implementation: same inverse-format trick as in the production helper —
 * needed here so DST-sensitive timezones round-trip correctly.
 */
function chapterLocalMidnight(
  year: number,
  month: number,
  day: number,
  timezone: string,
): Date {
  const targetMs = Date.UTC(year, month - 1, day, 0, 0);
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  // Iterate twice for DST robustness (same approach as the production helper).
  let candidate = new Date(targetMs);
  for (let i = 0; i < 2; i++) {
    const parts: Record<string, string> = {};
    for (const p of fmt.formatToParts(candidate)) parts[p.type] = p.value;
    const hourRaw = parts.hour ?? "0";
    const hour = hourRaw === "24" ? 0 : parseInt(hourRaw, 10);
    const observedMs = Date.UTC(
      parseInt(parts.year, 10),
      parseInt(parts.month, 10) - 1,
      parseInt(parts.day, 10),
      hour,
      parseInt(parts.minute, 10),
    );
    const offset = observedMs - candidate.getTime();
    candidate = new Date(targetMs - offset);
  }
  return candidate;
}

// ---------------------------------------------------------------------------
// 1. Kronos default (Wed 2026-05-13, Asia/Kolkata, defaults: -1, "21:30")
// ---------------------------------------------------------------------------

describe("computeCutoffTimestamp — Kronos default (T-1 21:30 IST, Wed)", () => {
  const KRONOS: ChapterCutoffConfig = {
    meetingDay: "WEDNESDAY",
    timezone: "Asia/Kolkata",
    slipCutoffDayOffset: -1,
    slipCutoffTimeOfDay: "21:30",
  };

  it("Wed 2026-05-13 meeting → Tue 2026-05-12 21:30 IST = 16:00:00Z", () => {
    const meeting = chapterLocalMidnight(2026, 5, 13, "Asia/Kolkata");
    const cutoff = computeCutoffTimestamp(meeting, KRONOS);
    expect(cutoff.toISOString()).toBe("2026-05-12T16:00:00.000Z");
  });

  it("returns a UTC Date whose components are 16:00 UTC", () => {
    const meeting = chapterLocalMidnight(2026, 5, 13, "Asia/Kolkata");
    const cutoff = computeCutoffTimestamp(meeting, KRONOS);
    expect(cutoff.getUTCHours()).toBe(16);
    expect(cutoff.getUTCMinutes()).toBe(0);
    expect(cutoff.getUTCDate()).toBe(12);
    expect(cutoff.getUTCMonth()).toBe(4); // May = 4 (0-indexed)
    expect(cutoff.getUTCFullYear()).toBe(2026);
  });

  it("works for a different Wednesday (2026-04-29)", () => {
    const meeting = chapterLocalMidnight(2026, 4, 29, "Asia/Kolkata");
    const cutoff = computeCutoffTimestamp(meeting, KRONOS);
    expect(cutoff.toISOString()).toBe("2026-04-28T16:00:00.000Z");
  });
});

// ---------------------------------------------------------------------------
// 2. Same-day cutoff (dayOffset=0, time="07:00", Wed, IST)
// ---------------------------------------------------------------------------

describe("computeCutoffTimestamp — same-day cutoff (dayOffset=0, 07:00 IST)", () => {
  const SAME_DAY: ChapterCutoffConfig = {
    meetingDay: "WEDNESDAY",
    timezone: "Asia/Kolkata",
    slipCutoffDayOffset: 0,
    slipCutoffTimeOfDay: "07:00",
  };

  it("Wed 2026-05-13 meeting → Wed 2026-05-13 07:00 IST = 01:30:00Z", () => {
    const meeting = chapterLocalMidnight(2026, 5, 13, "Asia/Kolkata");
    const cutoff = computeCutoffTimestamp(meeting, SAME_DAY);
    expect(cutoff.toISOString()).toBe("2026-05-13T01:30:00.000Z");
  });
});

// ---------------------------------------------------------------------------
// 3. Custom time (dayOffset=-1, time="18:00", Wed, IST)
// ---------------------------------------------------------------------------

describe("computeCutoffTimestamp — custom time (dayOffset=-1, 18:00 IST)", () => {
  const CUSTOM: ChapterCutoffConfig = {
    meetingDay: "WEDNESDAY",
    timezone: "Asia/Kolkata",
    slipCutoffDayOffset: -1,
    slipCutoffTimeOfDay: "18:00",
  };

  it("Wed 2026-05-13 meeting → Tue 2026-05-12 18:00 IST = 12:30:00Z", () => {
    const meeting = chapterLocalMidnight(2026, 5, 13, "Asia/Kolkata");
    const cutoff = computeCutoffTimestamp(meeting, CUSTOM);
    expect(cutoff.toISOString()).toBe("2026-05-12T12:30:00.000Z");
  });
});

// ---------------------------------------------------------------------------
// 4. Week-long offset (dayOffset=-7, time="21:30", Wed, IST)
// ---------------------------------------------------------------------------

describe("computeCutoffTimestamp — week offset (dayOffset=-7)", () => {
  const WEEK_BACK: ChapterCutoffConfig = {
    meetingDay: "WEDNESDAY",
    timezone: "Asia/Kolkata",
    slipCutoffDayOffset: -7,
    slipCutoffTimeOfDay: "21:30",
  };

  it("Wed 2026-05-13 meeting → Wed 2026-05-06 21:30 IST = 16:00:00Z", () => {
    const meeting = chapterLocalMidnight(2026, 5, 13, "Asia/Kolkata");
    const cutoff = computeCutoffTimestamp(meeting, WEEK_BACK);
    expect(cutoff.toISOString()).toBe("2026-05-06T16:00:00.000Z");
  });

  it("rolls across month boundary cleanly: Wed 2026-06-03 meeting → Wed 2026-05-27 21:30 IST", () => {
    const meeting = chapterLocalMidnight(2026, 6, 3, "Asia/Kolkata");
    const cutoff = computeCutoffTimestamp(meeting, WEEK_BACK);
    expect(cutoff.toISOString()).toBe("2026-05-27T16:00:00.000Z");
  });
});

// ---------------------------------------------------------------------------
// 5. Non-IST chapter: America/New_York Monday meeting (EDT in May)
// ---------------------------------------------------------------------------

describe("computeCutoffTimestamp — America/New_York Monday meeting", () => {
  const NY_MONDAY: ChapterCutoffConfig = {
    meetingDay: "MONDAY",
    timezone: "America/New_York",
    slipCutoffDayOffset: -1,
    slipCutoffTimeOfDay: "20:00",
  };

  // 2026-05-11 is a Monday. In May, NY observes EDT (UTC-4).
  // Cutoff = Sunday 2026-05-10 20:00 EDT = 2026-05-11 00:00:00Z.
  it("Mon 2026-05-11 meeting → Sun 2026-05-10 20:00 EDT = 2026-05-11T00:00:00Z", () => {
    const meeting = chapterLocalMidnight(2026, 5, 11, "America/New_York");
    const cutoff = computeCutoffTimestamp(meeting, NY_MONDAY);
    expect(cutoff.toISOString()).toBe("2026-05-11T00:00:00.000Z");
  });
});

// ---------------------------------------------------------------------------
// 6. DST transition: spring-forward weekend, US/Eastern
// ---------------------------------------------------------------------------
//
// 2026 US DST starts Sunday 2026-03-08 at 02:00 EST (clocks jump to 03:00
// EDT). We pick a Monday meeting straddling that boundary:
//   - Meeting Mon 2026-03-09 (EDT, UTC-4)
//   - Cutoff: Sun 2026-03-08 03:00 NY local
//
// Sunday 2026-03-08 03:00 NY is the moment immediately after spring-forward
// — so it's 03:00 EDT (UTC-4). Expected UTC: 03:00 + 4 = 07:00.
//   → 2026-03-08T07:00:00Z

describe("computeCutoffTimestamp — DST transition (NY spring-forward 2026-03-08)", () => {
  const NY_MONDAY_DST: ChapterCutoffConfig = {
    meetingDay: "MONDAY",
    timezone: "America/New_York",
    slipCutoffDayOffset: -1,
    slipCutoffTimeOfDay: "03:00",
  };

  it("Mon 2026-03-09 meeting → Sun 2026-03-08 03:00 EDT (just after spring-forward) = 2026-03-08T07:00:00Z", () => {
    const meeting = chapterLocalMidnight(2026, 3, 9, "America/New_York");
    const cutoff = computeCutoffTimestamp(meeting, NY_MONDAY_DST);
    expect(cutoff.toISOString()).toBe("2026-03-08T07:00:00.000Z");
  });

  it("a comparable non-DST week (Mon 2026-03-02 → Sun 2026-03-01 03:00 EST) uses UTC-5", () => {
    // Sanity: one week earlier, NY is still on EST. 03:00 EST = 08:00 UTC.
    const meeting = chapterLocalMidnight(2026, 3, 2, "America/New_York");
    const cutoff = computeCutoffTimestamp(meeting, NY_MONDAY_DST);
    expect(cutoff.toISOString()).toBe("2026-03-01T08:00:00.000Z");
  });

  it("fall-back weekend: Mon 2026-11-02 meeting → Sun 2026-11-01 03:00 EST (post fall-back) = 2026-11-01T08:00:00Z", () => {
    // 2026-11-01 is the fall-back Sunday: 02:00 EDT → 01:00 EST. At 03:00
    // NY-local that morning, the wall-clock is unambiguous and EST (UTC-5).
    const meeting = chapterLocalMidnight(2026, 11, 2, "America/New_York");
    const cutoff = computeCutoffTimestamp(meeting, NY_MONDAY_DST);
    expect(cutoff.toISOString()).toBe("2026-11-01T08:00:00.000Z");
  });
});

// ---------------------------------------------------------------------------
// 7. Mismatched meetingDate / meetingDay throws a clear error
// ---------------------------------------------------------------------------

describe("computeCutoffTimestamp — defensive weekday validation", () => {
  it("throws when meetingDate weekday does not match chapter.meetingDay", () => {
    // 2026-05-12 is a Tuesday in Asia/Kolkata.
    const tuesdayMeeting = chapterLocalMidnight(2026, 5, 12, "Asia/Kolkata");
    expect(() =>
      computeCutoffTimestamp(tuesdayMeeting, {
        meetingDay: "WEDNESDAY",
        timezone: "Asia/Kolkata",
      }),
    ).toThrow(/weekday/i);
  });

  it("error message includes both the expected and actual weekday", () => {
    const tuesdayMeeting = chapterLocalMidnight(2026, 5, 12, "Asia/Kolkata");
    expect(() =>
      computeCutoffTimestamp(tuesdayMeeting, {
        meetingDay: "WEDNESDAY",
        timezone: "Asia/Kolkata",
      }),
    ).toThrow(/WEDNESDAY/);
    expect(() =>
      computeCutoffTimestamp(tuesdayMeeting, {
        meetingDay: "WEDNESDAY",
        timezone: "Asia/Kolkata",
      }),
    ).toThrow(/TUESDAY/);
  });
});

// ---------------------------------------------------------------------------
// 8. Malformed timeOfDay falls back to default "21:30"
// ---------------------------------------------------------------------------

describe("computeCutoffTimestamp — malformed time falls back to default", () => {
  it("garbage time string yields the default 21:30 cutoff", () => {
    const meeting = chapterLocalMidnight(2026, 5, 13, "Asia/Kolkata");
    const cutoff = computeCutoffTimestamp(meeting, {
      meetingDay: "WEDNESDAY",
      timezone: "Asia/Kolkata",
      slipCutoffDayOffset: -1,
      slipCutoffTimeOfDay: "not a time",
    });
    expect(cutoff.toISOString()).toBe("2026-05-12T16:00:00.000Z");
  });

  it("out-of-range hour also falls back", () => {
    const meeting = chapterLocalMidnight(2026, 5, 13, "Asia/Kolkata");
    const cutoff = computeCutoffTimestamp(meeting, {
      meetingDay: "WEDNESDAY",
      timezone: "Asia/Kolkata",
      slipCutoffDayOffset: -1,
      slipCutoffTimeOfDay: "25:99",
    });
    expect(cutoff.toISOString()).toBe("2026-05-12T16:00:00.000Z");
  });
});

// ---------------------------------------------------------------------------
// 9. Missing optional config fields produce defaults
// ---------------------------------------------------------------------------

describe("computeCutoffTimestamp — missing optional config uses defaults", () => {
  it("no offset or time fields → identical to Kronos default (T-1 21:30)", () => {
    const meeting = chapterLocalMidnight(2026, 5, 13, "Asia/Kolkata");
    const cutoff = computeCutoffTimestamp(meeting, {
      meetingDay: "WEDNESDAY",
      timezone: "Asia/Kolkata",
    });
    expect(cutoff.toISOString()).toBe("2026-05-12T16:00:00.000Z");
  });

  it("only offset omitted → defaults to -1", () => {
    const meeting = chapterLocalMidnight(2026, 5, 13, "Asia/Kolkata");
    const cutoff = computeCutoffTimestamp(meeting, {
      meetingDay: "WEDNESDAY",
      timezone: "Asia/Kolkata",
      slipCutoffTimeOfDay: "18:00",
    });
    // -1 day at 18:00 IST = 2026-05-12 18:00 IST = 12:30 UTC
    expect(cutoff.toISOString()).toBe("2026-05-12T12:30:00.000Z");
  });

  it("only time omitted → defaults to 21:30", () => {
    const meeting = chapterLocalMidnight(2026, 5, 13, "Asia/Kolkata");
    const cutoff = computeCutoffTimestamp(meeting, {
      meetingDay: "WEDNESDAY",
      timezone: "Asia/Kolkata",
      slipCutoffDayOffset: -2,
    });
    // -2 days at 21:30 IST = 2026-05-11 21:30 IST = 16:00 UTC
    expect(cutoff.toISOString()).toBe("2026-05-11T16:00:00.000Z");
  });
});

// ---------------------------------------------------------------------------
// 10. Purity: function does not consult Date.now or wall-clock state
// ---------------------------------------------------------------------------

describe("computeCutoffTimestamp — purity", () => {
  it("yields the same result for the same inputs regardless of `now`", () => {
    const meeting = chapterLocalMidnight(2026, 5, 13, "Asia/Kolkata");
    const cfg: ChapterCutoffConfig = {
      meetingDay: "WEDNESDAY",
      timezone: "Asia/Kolkata",
      slipCutoffDayOffset: -1,
      slipCutoffTimeOfDay: "21:30",
    };
    const a = computeCutoffTimestamp(meeting, cfg);
    const b = computeCutoffTimestamp(meeting, cfg);
    expect(a.getTime()).toBe(b.getTime());
  });

  it("does not mutate the input meetingDate", () => {
    const meeting = chapterLocalMidnight(2026, 5, 13, "Asia/Kolkata");
    const before = meeting.getTime();
    computeCutoffTimestamp(meeting, {
      meetingDay: "WEDNESDAY",
      timezone: "Asia/Kolkata",
    });
    expect(meeting.getTime()).toBe(before);
  });
});
