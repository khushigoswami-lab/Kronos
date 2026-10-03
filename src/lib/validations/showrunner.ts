import { z } from "zod";
import { parseCalendarDate } from "@/lib/dates/calendar-date";

// ============================================================================
// Showrunner module validation schemas.
// ============================================================================

export const meetingDateSchema = z
  .string()
  .refine((value) => parseCalendarDate(value) !== null, "meetingDate must be a valid calendar date (YYYY-MM-DD)");

export const createMeetingBuildSchema = z.object({
  meetingDate: meetingDateSchema,
});

/** Allowed forward transitions for a meeting build. */
export const MEETING_BUILD_TRANSITIONS: Record<string, string[]> = {
  PLANNED: ["BUILDING"],
  BUILDING: ["READY"],
  READY: ["REVIEWED"],
  REVIEWED: [],
};

export const transitionMeetingBuildSchema = z.object({
  status: z.enum(["BUILDING", "READY", "REVIEWED"]),
});

export const suggestedChangeSchema = z.object({
  action: z.enum(["create", "update", "complete", "uncomplete"]),
  title: z.string().min(1).max(200).optional(),
  notes: z.string().max(2000).nullable().optional(),
  visibility: z.enum(["ALL_MEMBERS", "ROLE_HOLDERS"]).optional(),
  content: z.string().max(10000).optional(),
});

export const createPresidentUpdateProposalSchema = z.object({
  targetType: z.enum(["PRESIDENT_TODO", "MEETING_SCRIPT"]),
  targetId: z.string().min(1).optional().nullable(),
  title: z.string().min(1).max(200),
  description: z.string().max(2000).optional().nullable(),
  suggestedChanges: suggestedChangeSchema,
});

export const reviewPresidentUpdateProposalSchema = z.object({
  status: z.enum(["APPROVED", "REJECTED"]),
  reviewNote: z.string().max(2000).optional().nullable(),
});

export type CreateMeetingBuildInput = z.infer<typeof createMeetingBuildSchema>;
export type CreatePresidentUpdateProposalInput = z.infer<
  typeof createPresidentUpdateProposalSchema
>;
