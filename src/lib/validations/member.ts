import { z } from "zod";

export const createMemberSchema = z.object({
  firstName: z
    .string()
    .min(1, "First name is required")
    .max(50, "First name must be less than 50 characters"),
  lastName: z
    .string()
    .min(1, "Last name is required")
    .max(50, "Last name must be less than 50 characters"),
  email: z
    .string()
    .email("Invalid email address"),
  company: z
    .string()
    .min(1, "Company is required")
    .max(100, "Company must be less than 100 characters"),
  category: z
    .string()
    .min(1, "Category is required")
    .max(100, "Category must be less than 100 characters"),
  joinDate: z
    .string()
    .or(z.date())
    .transform((val) => typeof val === "string" ? new Date(val) : val),
  bniConnectId: z
    .string()
    .optional(),
});

export const updateMemberSchema = z.object({
  firstName: z
    .string()
    .min(1, "First name is required")
    .max(50, "First name must be less than 50 characters")
    .optional(),
  lastName: z
    .string()
    .min(1, "Last name is required")
    .max(50, "Last name must be less than 50 characters")
    .optional(),
  email: z
    .string()
    .email("Invalid email address")
    .optional(),
  company: z
    .string()
    .min(1, "Company is required")
    .max(100, "Company must be less than 100 characters")
    .optional(),
  category: z
    .string()
    .min(1, "Category is required")
    .max(100, "Category must be less than 100 characters")
    .optional(),
  joinDate: z
    .string()
    .or(z.date())
    .transform((val) => typeof val === "string" ? new Date(val) : val)
    .optional(),
  status: z
    .enum(["ACTIVE", "INACTIVE", "ON_LEAVE"])
    .optional(),
  bniConnectId: z
    .string()
    .optional(),
  chapterRole: z
    .string()
    .max(50, "Role must be less than 50 characters")
    .optional()
    .nullable(),
  photoUrl: z
    .string()
    .optional()
    .nullable(),
});

export const memberQuerySchema = z.object({
  status: z.enum(["ACTIVE", "INACTIVE", "ON_LEAVE"]).optional(),
  search: z.string().optional(),
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
});

export type CreateMemberInput = z.input<typeof createMemberSchema>;
export type UpdateMemberInput = z.input<typeof updateMemberSchema>;
export type MemberQueryInput = z.infer<typeof memberQuerySchema>;
