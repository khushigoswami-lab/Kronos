import { describe, it, expect } from "vitest";
import { evaluateVoucherFormula, validateFormulaSyntax } from "./voucher-formula";

describe("evaluateVoucherFormula", () => {
  it("evaluates simple arithmetic with variables", () => {
    // ₹250 off per module
    const res = evaluateVoucherFormula("moduleCount * 250", {
      cartTotal: 3000,
      moduleCount: 3,
    });
    expect(res.valid).toBe(true);
    expect(res.computedValue).toBe(750);
    expect(res.discountAmount).toBe(750);
    expect(res.finalPrice).toBe(2250);
  });

  it("evaluates percentage formulas", () => {
    // 30% off cartTotal
    const res = evaluateVoucherFormula("cartTotal * 0.3", {
      cartTotal: 2000,
      moduleCount: 1,
    });
    expect(res.valid).toBe(true);
    expect(res.computedValue).toBe(600);
    expect(res.discountAmount).toBe(600);
    expect(res.finalPrice).toBe(1400);
  });

  it("evaluates conditional ternary rules (tiered discounts)", () => {
    // If 3 or more modules: 40% off, else 20% off
    const formula = "moduleCount >= 3 ? cartTotal * 0.4 : cartTotal * 0.2";

    const res2 = evaluateVoucherFormula(formula, {
      cartTotal: 2000,
      moduleCount: 2,
    });
    expect(res2.valid).toBe(true);
    expect(res2.discountAmount).toBe(400); // 20% of 2000

    const res3 = evaluateVoucherFormula(formula, {
      cartTotal: 3000,
      moduleCount: 3,
    });
    expect(res3.valid).toBe(true);
    expect(res3.discountAmount).toBe(1200); // 40% of 3000
  });

  it("evaluates math functions: min() and max()", () => {
    // 50% off capped at ₹1,000
    const res = evaluateVoucherFormula("min(cartTotal * 0.5, 1000)", {
      cartTotal: 3000,
      moduleCount: 2,
    });
    expect(res.valid).toBe(true);
    expect(res.discountAmount).toBe(1000);
    expect(res.finalPrice).toBe(2000);
  });

  it("supports FINAL_PRICE target mode", () => {
    // Charge ₹99 per module
    const res = evaluateVoucherFormula("moduleCount * 99", {
      cartTotal: 3000,
      moduleCount: 2,
      formulaTarget: "FINAL_PRICE",
    });
    expect(res.valid).toBe(true);
    expect(res.computedValue).toBe(198);
    expect(res.finalPrice).toBe(198);
    expect(res.discountAmount).toBe(2802);
  });

  it("handles syntax errors gracefully without crashing", () => {
    const res = evaluateVoucherFormula("cartTotal * +++", {
      cartTotal: 1000,
      moduleCount: 1,
    });
    expect(res.valid).toBe(false);
    expect(res.error).toBeDefined();
  });

  it("rejects malicious or unknown tokens", () => {
    const res = evaluateVoucherFormula("process.exit()", {
      cartTotal: 1000,
      moduleCount: 1,
    });
    expect(res.valid).toBe(false);
    expect(res.error).toContain("Unexpected character '.'");
  });

  it("validates formula syntax correctly", () => {
    expect(validateFormulaSyntax("moduleCount * 100").valid).toBe(true);
    expect(validateFormulaSyntax("moduleCount >= 2 ? 500 : 0").valid).toBe(true);
    expect(validateFormulaSyntax("badVariable * 10").valid).toBe(false);
  });
});
