import { describe, expect, it } from "vitest";
import { createVoucherRuleSnapshot } from "../voucher-rule-snapshot";

describe("createVoucherRuleSnapshot", () => {
  it("captures a canonical immutable selected-rule version", () => {
    const snapshot = createVoucherRuleSnapshot({
      voucherId: "voucher-a",
      version: 2,
      scope: "SELECTED",
      applicableModuleKeys: ["ppt", "traffic-light", "ppt"],
      applicableChapterIds: ["8f36606d-95c4-4d9f-9c3f-18e467ce4f65"],
      discountType: "CUSTOM_FORMULA",
      discountValueInr: "0",
      customFormula: "cartTotal / 2",
      formulaTarget: "FINAL_PRICE",
      voucherEligibleOnly: true,
    });

    expect(snapshot).toEqual({
      voucherId: "voucher-a",
      version: 2,
      scope: "SELECTED",
      applicableModuleKeys: ["ppt", "traffic-light"],
      applicableChapterIds: ["8f36606d-95c4-4d9f-9c3f-18e467ce4f65"],
      discountType: "CUSTOM_FORMULA",
      discountValueInr: "0",
      customFormula: "cartTotal / 2",
      formulaTarget: "FINAL_PRICE",
      voucherEligibleOnly: true,
    });
    expect(Object.isFrozen(snapshot.applicableModuleKeys)).toBe(true);
  });

  it("rejects empty selected scope and UUIDs supplied as module keys", () => {
    const base = {
      voucherId: "voucher-a",
      version: 1,
      applicableChapterIds: [],
      discountType: "FIXED_TOTAL" as const,
      discountValueInr: "1",
      voucherEligibleOnly: true,
    };

    expect(() => createVoucherRuleSnapshot({ ...base, scope: "SELECTED", applicableModuleKeys: [] })).toThrow("at least one module key");
    expect(() => createVoucherRuleSnapshot({ ...base, scope: "SELECTED", applicableModuleKeys: ["8f36606d-95c4-4d9f-9c3f-18e467ce4f65"] })).toThrow("not UUIDs");
  });
});
