import { describe, it, expect } from "vitest";
import { defaultMeetingDate } from "../default-meeting-date";

describe("Task N09 - defaultMeetingDate", () => {
  const wednesdayChapter = {
    meetingDay: "WEDNESDAY",
    timezone: "Asia/Kolkata",
  };

  it("case 1: Tue 13 Oct 10:00 IST gives 2026-10-14", () => {
    // 10:00 IST = 04:30 UTC
    const now = new Date("2026-10-13T04:30:00.000Z");
    expect(defaultMeetingDate(now, wednesdayChapter)).toBe("2026-10-14");
  });

  it("case 2: Wed 14 Oct 07:00 IST gives 2026-10-14 (meeting morning defaults to today)", () => {
    // 07:00 IST = 01:30 UTC
    const now = new Date("2026-10-14T01:30:00.000Z");
    expect(defaultMeetingDate(now, wednesdayChapter)).toBe("2026-10-14");
  });

  it("case 3: Wed 14 Oct 23:30 IST gives 2026-10-14", () => {
    // 23:30 IST = 18:00 UTC
    const now = new Date("2026-10-14T18:00:00.000Z");
    expect(defaultMeetingDate(now, wednesdayChapter)).toBe("2026-10-14");
  });

  it("case 4: Thu 15 Oct 00:30 IST gives 2026-10-21 (after midnight rolls to next week)", () => {
    // 00:30 IST = 19:00 UTC on 14 Oct
    const now = new Date("2026-10-14T19:00:00.000Z");
    expect(defaultMeetingDate(now, wednesdayChapter)).toBe("2026-10-21");
  });

  it("case 5: UTC browser clock at Wed 20:00 UTC (Thu 01:30 IST) gives 2026-10-21", () => {
    const now = new Date("2026-10-14T20:00:00.000Z");
    expect(defaultMeetingDate(now, wednesdayChapter)).toBe("2026-10-21");
  });

  it("case 6: Thursday-meeting chapter on its meeting day gives that day", () => {
    const thursdayChapter = {
      meetingDay: "THURSDAY",
      timezone: "Asia/Kolkata",
    };
    // Thu 15 Oct 10:00 IST = 04:30 UTC
    const now = new Date("2026-10-15T04:30:00.000Z");
    expect(defaultMeetingDate(now, thursdayChapter)).toBe("2026-10-15");
  });

  it("falls back to WEDNESDAY and Asia/Kolkata when chapter is null/undefined", () => {
    // Wed 14 Oct 10:00 IST = 04:30 UTC
    const now = new Date("2026-10-14T04:30:00.000Z");
    expect(defaultMeetingDate(now, null)).toBe("2026-10-14");
  });
});
