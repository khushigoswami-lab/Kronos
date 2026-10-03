import { z } from "zod";
import { parseCalendarDate } from "@/lib/dates/calendar-date";

export const meetingDateSchema = z
  .string()
  .refine((value) => parseCalendarDate(value) !== null, "meetingDate must be a valid calendar date (YYYY-MM-DD)");

export const completeMeetingSchema = z.object({
  meetingDate: meetingDateSchema,
});
