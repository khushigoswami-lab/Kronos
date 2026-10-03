import { nextDay, type Day } from "date-fns";
import type { MeetingDay } from "@prisma/client";
import { parseCalendarDate } from "@/lib/dates/calendar-date";

const MEETING_DAY_INDEX: Record<MeetingDay, number> = {
  SUNDAY: 0,
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6,
};

export function toDateOnlyIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function parseMeetingDate(value: string): Date {
  const d = parseCalendarDate(value);
  if (!d) throw new Error("Invalid date");
  return d;
}

/** Upcoming occurrence of the chapter meeting day (inclusive of today). */
export function getNextMeetingDate(meetingDay: MeetingDay, from = new Date()): string {
  const next = nextDay(from, MEETING_DAY_INDEX[meetingDay] as Day);
  return toDateOnlyIso(next);
}
