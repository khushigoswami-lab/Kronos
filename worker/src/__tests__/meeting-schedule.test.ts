// @vitest-environment node
import {
  getNextMeeting,
  getNextMeetingDay,
  getSchedulingPhase,
  getMeetingDaysInRange,
  getMeetingDaysInMonth,
  isAtT1EveningAnchor,
  formatMeetingDateForPicker,
  type MeetingDayInfo,
} from "../utils/meeting-schedule";

// 2026-05-06 is a confirmed Wednesday (next meeting after today 2026-05-04)
const WED_2026_05_06 = new Date(2026, 4, 6); // month is 0-indexed

function makeWednesday(hour = 10): Date {
  const d = new Date(WED_2026_05_06);
  d.setHours(hour, 0, 0, 0);
  return d;
}

function wedMeetingsThisMonth(): MeetingDayInfo[] {
  return getMeetingDaysInMonth(2026, 5, "WEDNESDAY");
}

// ---------------------------------------------------------------------------
// getNextMeeting
// ---------------------------------------------------------------------------

describe("getNextMeeting", () => {
  test("returns today's meeting when called on the meeting day itself", () => {
    const now = makeWednesday(10); // 10 AM on meeting day
    const meetings = wedMeetingsThisMonth();
    const result = getNextMeeting(now, meetings);

    expect(result).not.toBeNull();
    // Should return the May-6 meeting, not the May-13 one
    expect(result!.date.getDate()).toBe(6);
    expect(result!.date.getMonth()).toBe(4); // May
  });

  test("returns today's meeting even when called in the afternoon on meeting day", () => {
    const now = makeWednesday(17); // 5 PM on meeting day
    const meetings = wedMeetingsThisMonth();
    const result = getNextMeeting(now, meetings);

    expect(result).not.toBeNull();
    expect(result!.date.getDate()).toBe(6);
  });

  test("returns next week's meeting the day after", () => {
    const thursday = new Date(2026, 4, 7, 10, 0, 0); // Thursday after the meeting
    const meetings = getMeetingDaysInRange(thursday, "WEDNESDAY");
    const result = getNextMeeting(thursday, meetings);

    expect(result).not.toBeNull();
    expect(result!.date.getDate()).toBe(13); // next Wednesday
  });

  test("returns null when no future meetings are in the list", () => {
    const now = makeWednesday(10);
    // Pass only past meetings
    const pastOnly: MeetingDayInfo[] = [
      { date: new Date(2026, 3, 29), weekNumber: 4, isLastMeeting: true }, // last April Wed
    ];
    const result = getNextMeeting(now, pastOnly);
    expect(result).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// getSchedulingPhase — meeting day must be t_minus_1, not default
// ---------------------------------------------------------------------------

describe("getSchedulingPhase", () => {
  test("returns t_minus_1 when called on the meeting day itself", () => {
    const now = makeWednesday(10);
    const meetings = getMeetingDaysInRange(now, "WEDNESDAY");
    const phase = getSchedulingPhase(now, meetings);

    // Meeting day = 0 days until meeting → should be t_minus_1 (<=1 day)
    expect(phase).toBe("t_minus_1");
  });

  test("returns t_minus_1 one day before meeting (Tuesday)", () => {
    const tuesday = new Date(2026, 4, 5, 10, 0, 0); // Tuesday
    const meetings = getMeetingDaysInRange(tuesday, "WEDNESDAY");
    const phase = getSchedulingPhase(tuesday, meetings);
    expect(phase).toBe("t_minus_1");
  });

  test("returns t_minus_2 two days before meeting (Monday)", () => {
    const monday = new Date(2026, 4, 4, 10, 0, 0); // Monday (today in context)
    const meetings = getMeetingDaysInRange(monday, "WEDNESDAY");
    const phase = getSchedulingPhase(monday, meetings);
    expect(phase).toBe("t_minus_2");
  });

  test("returns t_minus_3 three days before meeting (Sunday)", () => {
    const sunday = new Date(2026, 4, 3, 10, 0, 0); // Sunday
    const meetings = getMeetingDaysInRange(sunday, "WEDNESDAY");
    const phase = getSchedulingPhase(sunday, meetings);
    expect(phase).toBe("t_minus_3");
  });

  test("returns default four or more days before meeting (Saturday)", () => {
    const saturday = new Date(2026, 4, 2, 10, 0, 0); // Saturday, 4 days before
    const meetings = getMeetingDaysInRange(saturday, "WEDNESDAY");
    const phase = getSchedulingPhase(saturday, meetings);
    expect(phase).toBe("default");
  });

  test("returns default the day after the meeting (Thursday)", () => {
    const thursday = new Date(2026, 4, 7, 10, 0, 0); // Thursday after meeting
    const meetings = getMeetingDaysInRange(thursday, "WEDNESDAY");
    const phase = getSchedulingPhase(thursday, meetings);
    expect(phase).toBe("default");
  });
});

// ---------------------------------------------------------------------------
// getNextMeetingDay — returns the upcoming meeting date (for SLIPS_AUDIT)
// ---------------------------------------------------------------------------

describe("getNextMeetingDay", () => {
  test("returns this Wednesday when called on Monday (2 days before)", () => {
    const monday = new Date(2026, 4, 4, 10, 0, 0); // May 4
    const result = getNextMeetingDay("WEDNESDAY", monday);
    expect(result.getDate()).toBe(6); // May 6
    expect(result.getMonth()).toBe(4);
  });

  test("returns this Wednesday when called on Tuesday (1 day before)", () => {
    const tuesday = new Date(2026, 4, 5, 10, 0, 0); // May 5
    const result = getNextMeetingDay("WEDNESDAY", tuesday);
    expect(result.getDate()).toBe(6); // May 6
  });

  test("returns today when called on the meeting day itself (Wednesday)", () => {
    const wednesday = new Date(2026, 4, 6, 10, 0, 0); // May 6
    const result = getNextMeetingDay("WEDNESDAY", wednesday);
    expect(result.getDate()).toBe(6); // same day
  });

  test("returns NEXT Wednesday when called the day after the meeting (Thursday)", () => {
    const thursday = new Date(2026, 4, 7, 10, 0, 0); // May 7
    const result = getNextMeetingDay("WEDNESDAY", thursday);
    expect(result.getDate()).toBe(13); // May 13
  });

  test("result is midnight-normalised (no time component)", () => {
    const monday = new Date(2026, 4, 4, 15, 30, 0); // afternoon
    const result = getNextMeetingDay("WEDNESDAY", monday);
    expect(result.getHours()).toBe(0);
    expect(result.getMinutes()).toBe(0);
    expect(result.getSeconds()).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// formatMeetingDateForPicker — DD/MM/YYYY string typed into the BNI Connect
// "Select Date" field for SLIPS_AUDIT. Must encode month + year, NOT just the
// day-of-month — the calendar always opens on the current month, so a bare
// day-number click selected the wrong day when the meeting fell in an adjacent
// month (the month-boundary fetch-failure bug).
// ---------------------------------------------------------------------------

describe("formatMeetingDateForPicker", () => {
  test("formats a date as zero-padded DD/MM/YYYY", () => {
    expect(formatMeetingDateForPicker(new Date(2026, 0, 5))).toBe("05/01/2026"); // Jan 5
  });

  test("uses two-digit month for double-digit months", () => {
    expect(formatMeetingDateForPicker(new Date(2026, 11, 30))).toBe("30/12/2026"); // Dec 30
  });

  test("month-boundary regression: late-June asOf yields the FULL July-1 date, not bare '1'", () => {
    // 2026-06-30 is a Tuesday; the next Wednesday meeting is 2026-07-01 (next month).
    // The old code clicked calendar link "1" on the June calendar (= June 1, wrong).
    // The picker string must carry the month (07) and year so July 1 is selected.
    const lateJune = new Date(2026, 5, 30, 9, 0, 0);
    const nextMeeting = getNextMeetingDay("WEDNESDAY", lateJune);
    expect(formatMeetingDateForPicker(nextMeeting)).toBe("01/07/2026");
  });
});

// ---------------------------------------------------------------------------
// isAtT1EveningAnchor — guaranteed-fetch window the evening before a meeting
// ---------------------------------------------------------------------------

describe("isAtT1EveningAnchor", () => {
  // For Asia/Kolkata (UTC+5:30), 21:30 IST = 16:00 UTC.
  // 2026-05-12 is a Tuesday — i.e., T-1 for a Wednesday-meeting chapter.

  test("returns true at 21:30 IST on Tuesday (T-1 for Wednesday meeting)", () => {
    const at2130Ist = new Date("2026-05-12T16:00:00Z"); // 21:30 IST
    expect(isAtT1EveningAnchor(at2130Ist, "WEDNESDAY", "Asia/Kolkata")).toBe(true);
  });

  test("returns true at 23:00 IST on Tuesday (still T-1 evening)", () => {
    const at2300Ist = new Date("2026-05-12T17:30:00Z"); // 23:00 IST
    expect(isAtT1EveningAnchor(at2300Ist, "WEDNESDAY", "Asia/Kolkata")).toBe(true);
  });

  test("returns false at 21:29 IST on Tuesday (1 minute before anchor)", () => {
    const at2129Ist = new Date("2026-05-12T15:59:00Z"); // 21:29 IST
    expect(isAtT1EveningAnchor(at2129Ist, "WEDNESDAY", "Asia/Kolkata")).toBe(false);
  });

  test("returns false at 14:00 IST on Tuesday (T-1 but well before anchor)", () => {
    const at1400Ist = new Date("2026-05-12T08:30:00Z"); // 14:00 IST
    expect(isAtT1EveningAnchor(at1400Ist, "WEDNESDAY", "Asia/Kolkata")).toBe(false);
  });

  test("returns false on Wednesday (the meeting day itself, not T-1)", () => {
    const at2130OnMeetingDay = new Date("2026-05-13T16:00:00Z"); // 21:30 IST Wed
    expect(isAtT1EveningAnchor(at2130OnMeetingDay, "WEDNESDAY", "Asia/Kolkata")).toBe(false);
  });

  test("returns false on Monday (T-2 day, not T-1)", () => {
    const at2200Mon = new Date("2026-05-11T16:30:00Z"); // 22:00 IST Mon
    expect(isAtT1EveningAnchor(at2200Mon, "WEDNESDAY", "Asia/Kolkata")).toBe(false);
  });

  test("correctly anchors per chapter timezone — 21:30 New York != 21:30 Kolkata", () => {
    // 2026-05-12 21:30 America/New_York = 2026-05-13 01:30 UTC.
    // For a Wednesday-meeting chapter in NY: Tuesday 21:30 local IS T-1 anchor.
    const at2130Ny = new Date("2026-05-13T01:30:00Z");
    expect(isAtT1EveningAnchor(at2130Ny, "WEDNESDAY", "America/New_York")).toBe(true);
    // Same instant evaluated in Kolkata is already 07:00 IST Wednesday —
    // that's the meeting day, NOT T-1.
    expect(isAtT1EveningAnchor(at2130Ny, "WEDNESDAY", "Asia/Kolkata")).toBe(false);
  });

  test("matches different chapter meeting days correctly", () => {
    // Sunday 21:30 IST is T-1 for a Monday-meeting chapter
    const sun2130 = new Date("2026-05-10T16:00:00Z");
    expect(isAtT1EveningAnchor(sun2130, "MONDAY", "Asia/Kolkata")).toBe(true);
    // Same Sunday 21:30 IST is NOT T-1 for a Wednesday-meeting chapter
    expect(isAtT1EveningAnchor(sun2130, "WEDNESDAY", "Asia/Kolkata")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// isAtT1EveningAnchor — custom cutoff config (per-chapter R14 settings)
// ---------------------------------------------------------------------------

describe("isAtT1EveningAnchor — custom cutoff config", () => {
  // For Asia/Kolkata (UTC+5:30), 21:30 IST = 16:00 UTC.
  // For America/New_York in May 2026 (EDT, UTC-4), 09:00 NY = 13:00 UTC.

  test("custom dayOffset = -2 with default time: Monday 21:30 IST true, Tuesday 21:30 IST false", () => {
    // Wednesday meeting; chapter set cutoff to 2 days before at default 21:30.
    const cfg = { slipCutoffDayOffset: -2 };
    // Monday 2026-05-11 21:30 IST → 16:00 UTC. T-2 day for Wed meeting → true.
    const mon2130Ist = new Date("2026-05-11T16:00:00Z");
    expect(isAtT1EveningAnchor(mon2130Ist, "WEDNESDAY", "Asia/Kolkata", cfg)).toBe(true);
    // Tuesday 2026-05-12 21:30 IST → 16:00 UTC. Now T-1 (not T-2) → false.
    const tue2130Ist = new Date("2026-05-12T16:00:00Z");
    expect(isAtT1EveningAnchor(tue2130Ist, "WEDNESDAY", "Asia/Kolkata", cfg)).toBe(false);
  });

  test("custom timeOfDay = '18:00' with default day: Tuesday 18:00 IST true, 17:59 false, 21:30 still true", () => {
    // Wednesday meeting; chapter set cutoff to T-1 at 18:00 IST.
    const cfg = { slipCutoffTimeOfDay: "18:00" };
    // Tuesday 2026-05-12 18:00 IST → 12:30 UTC.
    const tue1800Ist = new Date("2026-05-12T12:30:00Z");
    expect(isAtT1EveningAnchor(tue1800Ist, "WEDNESDAY", "Asia/Kolkata", cfg)).toBe(true);
    // Tuesday 2026-05-12 17:59 IST → 12:29 UTC.
    const tue1759Ist = new Date("2026-05-12T12:29:00Z");
    expect(isAtT1EveningAnchor(tue1759Ist, "WEDNESDAY", "Asia/Kolkata", cfg)).toBe(false);
    // Tuesday 2026-05-12 21:30 IST → 16:00 UTC — still after 18:00 → true.
    const tue2130Ist = new Date("2026-05-12T16:00:00Z");
    expect(isAtT1EveningAnchor(tue2130Ist, "WEDNESDAY", "Asia/Kolkata", cfg)).toBe(true);
  });

  test("both customized for Monday-meeting NY chapter: dayOffset = -3, time '09:00'", () => {
    // Monday 2026-05-11 meeting in America/New_York (EDT, UTC-4).
    // Cutoff: 3 days before (Friday) at 09:00 NY.
    const cfg = { slipCutoffDayOffset: -3, slipCutoffTimeOfDay: "09:00" };
    // Friday 2026-05-08 09:00 NY → 13:00 UTC.
    const fri0900Ny = new Date("2026-05-08T13:00:00Z");
    expect(isAtT1EveningAnchor(fri0900Ny, "MONDAY", "America/New_York", cfg)).toBe(true);
    // Friday 2026-05-08 08:59 NY → 12:59 UTC.
    const fri0859Ny = new Date("2026-05-08T12:59:00Z");
    expect(isAtT1EveningAnchor(fri0859Ny, "MONDAY", "America/New_York", cfg)).toBe(false);
    // Saturday 2026-05-09 09:00 NY → 13:00 UTC. T-2 (not T-3) → false.
    const sat0900Ny = new Date("2026-05-09T13:00:00Z");
    expect(isAtT1EveningAnchor(sat0900Ny, "MONDAY", "America/New_York", cfg)).toBe(false);
  });

  test("dayOffset = 0 (same-day cutoff): Wed 07:00 IST true, 06:59 false, Tue 21:30 false", () => {
    // Wednesday meeting; chapter set cutoff to meeting day at 07:00 IST.
    const cfg = { slipCutoffDayOffset: 0, slipCutoffTimeOfDay: "07:00" };
    // Wednesday 2026-05-13 07:00 IST → 01:30 UTC.
    const wed0700Ist = new Date("2026-05-13T01:30:00Z");
    expect(isAtT1EveningAnchor(wed0700Ist, "WEDNESDAY", "Asia/Kolkata", cfg)).toBe(true);
    // Wednesday 2026-05-13 06:59 IST → 01:29 UTC.
    const wed0659Ist = new Date("2026-05-13T01:29:00Z");
    expect(isAtT1EveningAnchor(wed0659Ist, "WEDNESDAY", "Asia/Kolkata", cfg)).toBe(false);
    // Tuesday 2026-05-12 21:30 IST → 16:00 UTC. T-1 (not T-0) → false.
    const tue2130Ist = new Date("2026-05-12T16:00:00Z");
    expect(isAtT1EveningAnchor(tue2130Ist, "WEDNESDAY", "Asia/Kolkata", cfg)).toBe(false);
  });
});
