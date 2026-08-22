import { z } from "zod";

export const meetingRegistrationResponseSchema = z.enum([
  "ATTENDING",
  "MAYBE",
  "NOT_ATTENDING",
]);

export const submitMeetingRegistrationSchema = z.object({
  meetingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  response: meetingRegistrationResponseSchema,
  substituteName: z.string().optional(),
  oneToOnes: z.coerce.number().min(0).optional(),
  referrals: z.coerce.number().min(0).optional(),
  tyfcb: z.coerce.number().min(0).optional(),
  visitors: z.coerce.number().min(0).optional(),
  paymentMethod: z.enum(["VENUE", "ONLINE", "NONE"]).optional(),
});
