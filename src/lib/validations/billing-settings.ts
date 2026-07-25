import { z } from "zod";

export const updateBillingSettingsSchema = z.object({
  tenureMonths: z.number().int().min(1, "Tenure must be at least 1 month").optional(),
  gracePeriodDays: z.number().int().min(0, "Grace period cannot be negative").optional(),
});

export type UpdateBillingSettingsInput = z.infer<typeof updateBillingSettingsSchema>;
