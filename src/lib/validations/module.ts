import { z } from "zod";

export const createModuleSchema = z.object({
  key: z.string().min(1, "Key is required"),
  name: z.string().min(1, "Name is required"),
  description: z.string().optional(),
  pricePerMemberPerTenure: z.number().min(0, "Price cannot be negative"),
  currency: z.string().default("INR"),
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
  displayOrder: z.number().int().default(0),
  purchasableAtSignup: z.boolean().default(true),
  billingModel: z.enum(["PER_MEMBER_PER_TENURE", "ONE_TIME_PER_CHAPTER"]).default("PER_MEMBER_PER_TENURE"),
  oneTimePricePaise: z.number().int().nonnegative().nullable().optional(),
  voucherEligible: z.boolean().default(true),
  requiresModuleKey: z.string().min(1).nullable().optional(),
}).superRefine((module, context) => {
  if (module.billingModel === "ONE_TIME_PER_CHAPTER" && (module.oneTimePricePaise == null || !module.requiresModuleKey || module.voucherEligible)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "One-time services require an integer paise price, a required module, and voucher eligibility disabled" });
  }
});

export const updateModuleSchema = z.object({
  name: z.string().min(1, "Name is required").optional(),
  description: z.string().optional(),
  pricePerMemberPerTenure: z.number().min(0, "Price cannot be negative").optional(),
  currency: z.string().optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  displayOrder: z.number().int().optional(),
  purchasableAtSignup: z.boolean().optional(),
  billingModel: z.enum(["PER_MEMBER_PER_TENURE", "ONE_TIME_PER_CHAPTER"]).optional(),
  oneTimePricePaise: z.number().int().nonnegative().nullable().optional(),
  voucherEligible: z.boolean().optional(),
  requiresModuleKey: z.string().min(1).nullable().optional(),
});

export const createSubFeatureSchema = z.object({
  name: z.string().min(1, "Name is required"),
  displayOrder: z.number().int().default(0),
});

export const updateSubFeatureSchema = z.object({
  name: z.string().min(1, "Name is required").optional(),
  displayOrder: z.number().int().optional(),
  isActive: z.boolean().optional(),
});

export type CreateModuleInput = z.input<typeof createModuleSchema>;
export type UpdateModuleInput = z.input<typeof updateModuleSchema>;
export type CreateSubFeatureInput = z.input<typeof createSubFeatureSchema>;
export type UpdateSubFeatureInput = z.input<typeof updateSubFeatureSchema>;
