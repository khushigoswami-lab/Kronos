import { describe, it, expect } from "vitest";
import {
  createModuleSchema,
  updateModuleSchema,
  createSubFeatureSchema,
  updateSubFeatureSchema,
} from "./module";

describe("createModuleSchema", () => {
  it("accepts a valid module payload", () => {
    const result = createModuleSchema.safeParse({
      key: "traffic-lights",
      name: "Traffic Lights",
      description: "Weekly scoring",
      pricePerMemberPerTenure: 20,
      currency: "INR",
      status: "ACTIVE",
      displayOrder: 1,
    });
    expect(result.success).toBe(true);
  });

  it("rejects a missing key", () => {
    const result = createModuleSchema.safeParse({ name: "Traffic Lights", pricePerMemberPerTenure: 20 });
    expect(result.success).toBe(false);
  });

  it("rejects a negative price", () => {
    const result = createModuleSchema.safeParse({
      key: "traffic-lights",
      name: "Traffic Lights",
      pricePerMemberPerTenure: -5,
    });
    expect(result.success).toBe(false);
  });
});

describe("updateModuleSchema", () => {
  it("accepts a partial update", () => {
    const result = updateModuleSchema.safeParse({ pricePerMemberPerTenure: 25 });
    expect(result.success).toBe(true);
  });

  it("rejects an invalid status", () => {
    const result = updateModuleSchema.safeParse({ status: "PAUSED" });
    expect(result.success).toBe(false);
  });
});

describe("createSubFeatureSchema", () => {
  it("accepts a valid sub-feature payload", () => {
    const result = createSubFeatureSchema.safeParse({ name: "Evolution", displayOrder: 0 });
    expect(result.success).toBe(true);
  });

  it("rejects an empty name", () => {
    const result = createSubFeatureSchema.safeParse({ name: "" });
    expect(result.success).toBe(false);
  });
});

describe("updateSubFeatureSchema", () => {
  it("accepts a partial update", () => {
    const result = updateSubFeatureSchema.safeParse({ isActive: false });
    expect(result.success).toBe(true);
  });
});
