import { describe, it, expect } from "vitest";
import { updateBillingSettingsSchema } from "../billing-settings";

describe("updateBillingSettingsSchema", () => {
  it("accepts a valid partial update", () => {
    const result = updateBillingSettingsSchema.safeParse({ gracePeriodDays: 5 });
    expect(result.success).toBe(true);
  });

  it("rejects a negative gracePeriodDays", () => {
    const result = updateBillingSettingsSchema.safeParse({ gracePeriodDays: -1 });
    expect(result.success).toBe(false);
  });

  it("rejects tenureMonths of 0", () => {
    const result = updateBillingSettingsSchema.safeParse({ tenureMonths: 0 });
    expect(result.success).toBe(false);
  });

  it("accepts an empty object (no fields changed)", () => {
    const result = updateBillingSettingsSchema.safeParse({});
    expect(result.success).toBe(true);
  });
});
