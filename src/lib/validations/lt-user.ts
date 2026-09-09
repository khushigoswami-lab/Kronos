import { z } from "zod";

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
  allowedPages: z.array(z.string()).optional(),
});

export const updateLtUserSchema = z.object({
  email: z.string().email("Invalid email address").optional(),
  phone: z.string().optional().nullable(),
  status: z.enum(["ACTIVE", "INACTIVE", "PENDING"]).optional(),
  roleDefinitionIds: z
    .array(z.string().uuid("Invalid role definition ID"))
    .optional(),
  allowedPages: z.array(z.string()).optional(),
});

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
