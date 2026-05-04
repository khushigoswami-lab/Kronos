// @vitest-environment node
import {
  getNextMeeting,
  getSchedulingPhase,
  getMeetingDaysInRange,
  getMeetingDaysInMonth,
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
