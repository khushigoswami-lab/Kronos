import { z } from "zod";

// Validation for report month format (YYYY-MM)
const reportMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, {
  message: "Must be in YYYY-MM format",
});

// Single activity data entry
export const createActivityDataSchema = z.object({
  memberId: z.string().uuid("Invalid member ID"),
  reportMonth: reportMonthSchema,
  reportType: z.enum(["MONTHLY", "CURRENT_MONTH"]).default("MONTHLY"),
  attendanceRate: z.number().min(0).max(100),
  attendanceCount: z.number().int().min(0),
  totalMeetings: z.number().int().min(0),
  referralsGiven: z.number().int().min(0),
  referralsReceived: z.number().int().min(0).default(0),
  oneToOnes: z.number().int().min(0),
  weeksInPeriod: z.number().int().min(1),
  ceus: z.number().min(0),
  visitorsInvited: z.number().int().min(0),
  tyfcbValue: z.number().min(0),
  tyfcbCurrency: z.string().default("USD"),
  sponsorships: z.number().int().min(0),
});

export type CreateActivityDataInput = z.input<typeof createActivityDataSchema>;

// Batch activity data entry (for CSV import)
export const batchActivityDataSchema = z.object({
  reportMonth: reportMonthSchema,
  reportType: z.enum(["MONTHLY", "CURRENT_MONTH"]).default("MONTHLY"),
  data: z.array(
    z.object({
      memberId: z.string().uuid("Invalid member ID"),
      attendanceRate: z.number().min(0).max(100),
      attendanceCount: z.number().int().min(0),
      totalMeetings: z.number().int().min(0),
      referralsGiven: z.number().int().min(0),
      referralsReceived: z.number().int().min(0).default(0),
      oneToOnes: z.number().int().min(0),
      weeksInPeriod: z.number().int().min(1),
      ceus: z.number().min(0),
      visitorsInvited: z.number().int().min(0),
      tyfcbValue: z.number().min(0),
      tyfcbCurrency: z.string().default("USD"),
      sponsorships: z.number().int().min(0),
    })
  ),
});

export type BatchActivityDataInput = z.input<typeof batchActivityDataSchema>;

// Query params for fetching activity data
export const activityDataQuerySchema = z.object({
  memberId: z.string().uuid().optional(),
  startMonth: reportMonthSchema.optional(),
  endMonth: reportMonthSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type ActivityDataQueryParams = z.input<typeof activityDataQuerySchema>;
