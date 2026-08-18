import { z } from "zod";

export const meetingDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "meetingDate must be YYYY-MM-DD");

export const completeMeetingSchema = z.object({
  meetingDate: meetingDateSchema,
});
