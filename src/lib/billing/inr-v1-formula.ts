import { evaluateVoucherFormula } from "@/lib/voucher-formula";

export type InrV1FormulaTarget = "DISCOUNT" | "FINAL_PRICE";

export type InrV1FormulaInput = {
  formula: string;
  formulaTarget: InrV1FormulaTarget;
  /** Integer paise for the recurring, voucher-eligible quote lines only. */
  eligibleSubtotalPaise: number;
  moduleCount: number;
};

export type InrV1FormulaResult = {
  formulaTarget: InrV1FormulaTarget;
  /** INR decimal result from the saved formula, before converting to paise. */
  evaluatedInr: number;
  finalPaise: number;
  discountPaise: number;
};

function assertNonNegativeSafeInteger(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${name} must be a non-negative safe integer`);
  }
}

function inrToPaiseHalfUp(amountInr: number): number {
  if (!Number.isFinite(amountInr) || amountInr < 0) {
    throw new TypeError("formula result must be a non-negative finite INR amount");
  }
  const paise = Math.floor(amountInr * 100 + 0.5 + Number.EPSILON);
  if (!Number.isSafeInteger(paise)) throw new RangeError("formula result exceeds safe paise range");
  return paise;
}

/**
 * Evaluates a persisted INR_V1 voucher formula at the quote boundary.
 * Formula values and cartTotal are decimal INR; quote storage stays integer paise.
 */
export function evaluateInrV1FormulaToPaise(input: InrV1FormulaInput): InrV1FormulaResult {
  assertNonNegativeSafeInteger(input.eligibleSubtotalPaise, "eligibleSubtotalPaise");
  assertNonNegativeSafeInteger(input.moduleCount, "moduleCount");

  const eligibleSubtotalInr = input.eligibleSubtotalPaise / 100;
  const evaluated = evaluateVoucherFormula(input.formula, {
    cartTotal: eligibleSubtotalInr,
    moduleCount: input.moduleCount,
    formulaTarget: input.formulaTarget,
  });
  if (!evaluated.valid) {
    throw new TypeError(`invalid INR_V1 formula: ${evaluated.error ?? "unknown formula error"}`);
  }
  if (evaluated.computedValue < 0) {
    throw new TypeError("formula result must be non-negative");
  }

  const finalPaise = inrToPaiseHalfUp(evaluated.finalPrice);
  if (finalPaise > input.eligibleSubtotalPaise) {
    throw new RangeError("formula final total exceeds eligible subtotal");
  }

  return {
    formulaTarget: input.formulaTarget,
    evaluatedInr: evaluated.computedValue,
    finalPaise,
    discountPaise: input.eligibleSubtotalPaise - finalPaise,
  };
}
