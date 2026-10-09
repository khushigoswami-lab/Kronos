/**
 * Default meeting date calculation for PPT generation.
 *
 * Defaults to the upcoming meeting on the chapter's calendar:
 * - On meeting day, defaults to today's meeting.
 * - At the end of the meeting day (00:00 chapter time), moves to next week.
 * - Respects the chapter's configured meetingDay and timezone, falling back
 *   to WEDNESDAY and Asia/Kolkata only when chapter is unselected or loading.
 */

import { getRtLockCycle, type RtLockMeetingDay } from "@/lib/bni-automation/rt-lock-time";

const VALID_DAYS = new Set<string>([
  "SUNDAY",
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
]);

export interface ChapterMeetingConfig {
  meetingDay?: string | null;
  timezone?: string | null;
}

export function defaultMeetingDate(
  now: Date,
  chapter?: ChapterMeetingConfig | null
): string {
  const meetingDay =
    chapter?.meetingDay && VALID_DAYS.has(chapter.meetingDay)
      ? (chapter.meetingDay as RtLockMeetingDay)
      : "WEDNESDAY";
  const timezone = chapter?.timezone?.trim() || "Asia/Kolkata";

  return getRtLockCycle(now, { meetingDay, timezone }).meetingDate;
}
