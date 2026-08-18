import { z } from "zod";

export const meetingRegistrationResponseSchema = z.enum([
  "ATTENDING",
  "MAYBE",
  "NOT_ATTENDING",
]);

export const submitMeetingRegistrationSchema = z.object({
  meetingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  response: meetingRegistrationResponseSchema,
});
