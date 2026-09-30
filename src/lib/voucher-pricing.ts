/**
 * Split cart pricing so vouchers only discount eligible modules.
 * Ineligible modules (e.g. Presentation Suite / ppt) stay at full price.
 */

export type VoucherDiscountType =
  | "FIXED_TOTAL"
  | "PERCENTAGE"
  | "FLAT_DISCOUNT"
  | "CUSTOM_FORMULA";

export type CartLine = {
  key: string;
  totalCost: number;
};

export type VoucherPricingInput = {
  lineItems: CartLine[];
  discountType: VoucherDiscountType;
  discountValue: number;
  maxDiscountCap?: number | null;
  /** Empty / undefined = applies to entire cart (legacy). */
  applicableModules?: string[] | null;
  customFormulaFinalPrice?: number | null;
};

export type VoucherPricingResult = {
  eligibleTotal: number;
  ineligibleTotal: number;
  discountedEligibleTotal: number;
  effectiveTotal: number;
  eligibleKeys: string[];
  ineligibleKeys: string[];
};

function splitLines(
  lineItems: CartLine[],
  applicableModules?: string[] | null
): { eligible: CartLine[]; ineligible: CartLine[] } {
  if (!applicableModules || applicableModules.length === 0) {
    return { eligible: lineItems, ineligible: [] };
  }
  const allow = new Set(applicableModules);
  const eligible: CartLine[] = [];
  const ineligible: CartLine[] = [];
  for (const item of lineItems) {
    if (allow.has(item.key)) eligible.push(item);
    else ineligible.push(item);
  }
  return { eligible, ineligible };
}

function sum(lines: CartLine[]): number {
  return lines.reduce((acc, item) => acc + item.totalCost, 0);
}

export function computeVoucherCartTotal(input: VoucherPricingInput): VoucherPricingResult {
  const { eligible, ineligible } = splitLines(input.lineItems, input.applicableModules);
  const eligibleTotal = sum(eligible);
  const ineligibleTotal = sum(ineligible);

  let discountedEligibleTotal = eligibleTotal;
  if (eligible.length > 0) {
    if (input.discountType === "FIXED_TOTAL") {
      discountedEligibleTotal = input.discountValue;
    } else if (input.discountType === "PERCENTAGE") {
      let discount = Math.round((eligibleTotal * input.discountValue) / 100);
      if (input.maxDiscountCap != null) {
        discount = Math.min(discount, input.maxDiscountCap);
      }
      discountedEligibleTotal = Math.max(0, eligibleTotal - discount);
    } else if (input.discountType === "FLAT_DISCOUNT") {
      discountedEligibleTotal = Math.max(0, eligibleTotal - input.discountValue);
    } else if (
      input.discountType === "CUSTOM_FORMULA" &&
      typeof input.customFormulaFinalPrice === "number"
    ) {
      // Formula is evaluated on eligible cart only by callers.
      discountedEligibleTotal = Math.max(0, input.customFormulaFinalPrice);
    }
  }

  return {
    eligibleTotal,
    ineligibleTotal,
    discountedEligibleTotal,
    effectiveTotal: discountedEligibleTotal + ineligibleTotal,
    eligibleKeys: eligible.map((l) => l.key),
    ineligibleKeys: ineligible.map((l) => l.key),
  };
}

/** Per-module payment amounts after voucher (for verify/audit). */
export function allocateVoucherModulePrices(params: {
  modules: Array<{ key: string; fullPrice: number }>;
  discountType: VoucherDiscountType;
  discountValue: number;
  applicableModules?: string[] | null;
}): Array<{ key: string; amount: number }> {
  const lines = params.modules.map((m) => ({ key: m.key, totalCost: m.fullPrice }));
  const split = computeVoucherCartTotal({
    lineItems: lines,
    discountType: params.discountType,
    discountValue: params.discountValue,
    applicableModules: params.applicableModules,
  });

  const eligibleSet = new Set(split.eligibleKeys);
  let firstEligibleAssigned = false;

  return params.modules.map((m) => {
    if (!eligibleSet.has(m.key)) {
      return { key: m.key, amount: m.fullPrice };
    }
    if (params.discountType === "FIXED_TOTAL") {
      if (!firstEligibleAssigned) {
        firstEligibleAssigned = true;
        return { key: m.key, amount: params.discountValue };
      }
      return { key: m.key, amount: 0 };
    }
    // For percentage/flat, proportionally leave full on each eligible after discount
    // is already baked into effectiveTotal — use proportional share of discounted total.
    const share =
      split.eligibleTotal > 0 ? m.fullPrice / split.eligibleTotal : 1 / Math.max(1, split.eligibleKeys.length);
    return {
      key: m.key,
      amount: Math.round(split.discountedEligibleTotal * share),
    };
  });
}

export const PPT_MODULE_KEY = "ppt";
export const TRAFFIC_LIGHTS_MODULE_KEY = "traffic-lights";

export const DEFAULT_TRIAL_APPLICABLE_MODULES = [TRAFFIC_LIGHTS_MODULE_KEY] as const;
