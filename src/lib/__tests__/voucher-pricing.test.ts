import { describe, expect, it } from "vitest";
import {
  allocateVoucherModulePrices,
  computeVoucherCartTotal,
} from "../voucher-pricing";

describe("computeVoucherCartTotal", () => {
  it("applies FIXED_TOTAL only to Traffic Lights and keeps PPT full price", () => {
    const result = computeVoucherCartTotal({
      lineItems: [
        { key: "traffic-lights", totalCost: 800 },
        { key: "ppt", totalCost: 1000 },
      ],
      discountType: "FIXED_TOTAL",
      discountValue: 1,
      applicableModules: ["traffic-lights"],
    });

    expect(result.discountedEligibleTotal).toBe(1);
    expect(result.ineligibleTotal).toBe(1000);
    expect(result.effectiveTotal).toBe(1001);
  });

  it("discounts the whole cart when applicableModules is empty", () => {
    const result = computeVoucherCartTotal({
      lineItems: [
        { key: "traffic-lights", totalCost: 800 },
        { key: "ppt", totalCost: 1000 },
      ],
      discountType: "FIXED_TOTAL",
      discountValue: 1,
      applicableModules: [],
    });
    expect(result.effectiveTotal).toBe(1);
  });
});

describe("allocateVoucherModulePrices", () => {
  it("assigns voucher amount to first eligible module and full price to PPT", () => {
    const rows = allocateVoucherModulePrices({
      modules: [
        { key: "traffic-lights", fullPrice: 800 },
        { key: "ppt", fullPrice: 1000 },
      ],
      discountType: "FIXED_TOTAL",
      discountValue: 1,
      applicableModules: ["traffic-lights"],
    });
    expect(rows).toEqual([
      { key: "traffic-lights", amount: 1 },
      { key: "ppt", amount: 1000 },
    ]);
  });
});
