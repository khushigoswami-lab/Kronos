import { z } from "zod";
import { memberBandIdSchema } from "@/lib/validations/member-bands";

export const meetingDays = [
  "SUNDAY",
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
] as const;

export const selectableMeetingDays = [
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
] as const;

export type MeetingDayType = (typeof meetingDays)[number];
export type SelectableMeetingDay = (typeof selectableMeetingDays)[number];

export function isSelectableMeetingDay(
  day: string | null | undefined,
): day is SelectableMeetingDay {
  return selectableMeetingDays.includes(day as SelectableMeetingDay);
}

export const createChapterSchema = z.object({
  name: z
    .string()
    .min(3, "Chapter name must be at least 3 characters")
    .max(100, "Chapter name must be less than 100 characters"),
  membershipFee: z
    .number()
    .min(0, "Membership fee cannot be negative")
    .default(0),
  currency: z
    .enum(["USD", "INR", "GBP", "EUR", "AUD", "CAD"])
    .default("USD"),
  timezone: z
    .string()
    .default("UTC"),
  meetingDay: z
    .enum(selectableMeetingDays)
    .default("WEDNESDAY"),
  /** Required so admin-created chapters get a seatCeiling (signup already sets this). */
  memberBandId: memberBandIdSchema,
  settings: z
    .record(z.string(), z.unknown())
    .optional()
    .default({}),
});

export const updateChapterSchema = z.object({
  name: z
    .string()
    .min(3, "Chapter name must be at least 3 characters")
    .max(100, "Chapter name must be less than 100 characters")
    .optional(),
  membershipFee: z
    .number()
    .min(0, "Membership fee cannot be negative")
    .optional(),
  currency: z
    .enum(["USD", "INR", "GBP", "EUR", "AUD", "CAD"])
    .optional(),
  timezone: z
    .string()
    .optional(),
  meetingDay: z
    .enum(selectableMeetingDays)
    .optional(),
  status: z
    .enum(["ACTIVE", "INACTIVE"])
    .optional(),
  settings: z
    .record(z.string(), z.unknown())
    .optional(),
  tagline: z
    .string()
    .max(200, "Tagline must be 200 characters or fewer")
    .nullable()
    .optional()
    .transform((value) => (value === "" ? null : value)),
  publicPin: z
    .string()
    .max(20, "PIN must be 20 characters or fewer")
    .nullable()
    .optional()
    .transform((value) => (value === "" ? null : value)),
  /** SUPER_ADMIN only — enables baked kronos_theme.pptx chrome path. */
  isReferenceChapter: z.boolean().optional(),
});

export const chapterQuerySchema = z.object({
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  search: z.string().optional(),
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
});

export type CreateChapterInput = z.input<typeof createChapterSchema>;
export type UpdateChapterInput = z.input<typeof updateChapterSchema>;
export type ChapterQueryInput = z.infer<typeof chapterQuerySchema>;
