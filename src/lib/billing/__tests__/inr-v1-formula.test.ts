import { describe, expect, it } from "vitest";
import { evaluateInrV1FormulaToPaise } from "../inr-v1-formula";

describe("evaluateInrV1FormulaToPaise", () => {
  it("treats FINAL_PRICE literal 1 as one INR, not one paise", () => {
    expect(
      evaluateInrV1FormulaToPaise({
        formula: "1",
        formulaTarget: "FINAL_PRICE",
        eligibleSubtotalPaise: 1_500_000,
        moduleCount: 1,
      }),
    ).toEqual({
      formulaTarget: "FINAL_PRICE",
      evaluatedInr: 1,
      finalPaise: 100,
      discountPaise: 1_499_900,
    });
  });

  it("evaluates cartTotal in decimal INR and rounds the monetary result to paise", () => {
    expect(
      evaluateInrV1FormulaToPaise({
        formula: "cartTotal / 3",
        formulaTarget: "FINAL_PRICE",
        eligibleSubtotalPaise: 1_500_000,
        moduleCount: 3,
      }),
    ).toEqual({
      formulaTarget: "FINAL_PRICE",
      evaluatedInr: 5_000,
      finalPaise: 500_000,
      discountPaise: 1_000_000,
    });
  });

  it("rejects invalid and negative formula results instead of creating a negative total", () => {
    expect(() =>
      evaluateInrV1FormulaToPaise({
        formula: "-1",
        formulaTarget: "FINAL_PRICE",
        eligibleSubtotalPaise: 100,
        moduleCount: 1,
      }),
    ).toThrow("non-negative");
    expect(() =>
      evaluateInrV1FormulaToPaise({
        formula: "unknownValue",
        formulaTarget: "DISCOUNT",
        eligibleSubtotalPaise: 100,
        moduleCount: 1,
      }),
    ).toThrow("invalid");
  });
});
