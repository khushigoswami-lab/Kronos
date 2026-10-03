import { z } from "zod";
import { parseCalendarDate } from "@/lib/dates/calendar-date";

export const meetingRegistrationResponseSchema = z.enum([
  "ATTENDING",
  "MAYBE",
  "NOT_ATTENDING",
]);

export const submitMeetingRegistrationSchema = z.object({
  meetingDate: z.string().refine((value) => parseCalendarDate(value) !== null, "Invalid calendar date (YYYY-MM-DD)"),
  response: meetingRegistrationResponseSchema,
  substituteName: z.string().optional(),
  oneToOnes: z.coerce.number().min(0).optional(),
  referrals: z.coerce.number().min(0).optional(),
  tyfcb: z.coerce.number().min(0).optional(),
  visitors: z.coerce.number().min(0).optional(),
  paymentMethod: z.enum(["VENUE", "ONLINE", "NONE"]).optional(),
});
