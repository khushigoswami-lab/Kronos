// @vitest-environment node
import {
  getNextMeeting,
  getNextMeetingDay,
  getSchedulingPhase,
  getMeetingDaysInRange,
  getMeetingDaysInMonth,
  isAtT1EveningAnchor,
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
