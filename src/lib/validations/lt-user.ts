import { z } from "zod";
import { normalizeAllowedPage, normalizeAllowedPages } from "@/lib/roles/allowed-pages";

// Reject invalid entries rather than silently converting a restricted list to [].
const allowedPagesSchema = z.array(z.string().refine(
  (page) => normalizeAllowedPage(page) !== null,
  "Invalid allowed page",
)).transform(normalizeAllowedPages);

const assignmentSchema = z.object({
  id: z.string().uuid("Invalid designation ID").optional(),
  roleDefinitionId: z.string().uuid("Invalid role definition ID"),
  title: z.string().max(120).nullable(),
  isPrimary: z.boolean(),
  order: z.number().int().min(0).max(10000),
}).strict();

export const createLtUserSchema = z.object({
  memberId: z.string().uuid("Invalid member ID"),
  email: z.string().email("Invalid email address"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .optional()
    .or(z.literal("")),
  phone: z.string().optional().nullable(),
  roleDefinitionIds: z
    .array(z.string().uuid("Invalid role definition ID"))
    .min(1, "At least one role designation is required"),
  allowedPages: allowedPagesSchema.optional(),
});

export const updateLtUserSchema = z.object({
  email: z.string().email("Invalid email address").optional(),
  phone: z.string().optional().nullable(),
  status: z.enum(["ACTIVE", "INACTIVE", "PENDING"]).optional(),
  roleDefinitionIds: z
    .array(z.string().uuid("Invalid role definition ID"))
    .optional(),
  assignments: z.array(assignmentSchema).max(1000).optional(),
  allowedPages: allowedPagesSchema.optional(),
}).refine((value) => !(value.assignments && value.roleDefinitionIds), { message: "Use assignment snapshots or legacy role IDs, not both" });

export const resetLtPasswordSchema = z.object({
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .optional()
    .or(z.literal("")),
});

export type CreateLtUserInput = z.infer<typeof createLtUserSchema>;
export type UpdateLtUserInput = z.infer<typeof updateLtUserSchema>;
export type ResetLtPasswordInput = z.infer<typeof resetLtPasswordSchema>;
