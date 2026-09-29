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
});

export const updateModuleSchema = z.object({
  name: z.string().min(1, "Name is required").optional(),
  description: z.string().optional(),
  pricePerMemberPerTenure: z.number().min(0, "Price cannot be negative").optional(),
  currency: z.string().optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  displayOrder: z.number().int().optional(),
  purchasableAtSignup: z.boolean().optional(),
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
