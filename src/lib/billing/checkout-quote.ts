import { createHash } from "node:crypto";
import {
  FIXED_HALF_YEAR_ACTUAL_DAYS,
  getCalendarTenure,
  getCheckoutQuoteExpiry,
  prorateTenurePaise,
} from "./calendar-tenure";

export const CHECKOUT_QUOTE_VERSION = "CHECKOUT_QUOTE_V1" as const;

export type PurchaseContext = "signup" | "addon" | "renewal" | "seat_upgrade";
export type QuoteReservationState = "NONE";
export type QuoteVoucher = {
  code: string;
  ruleVersion: string;
  type: "FIXED_TOTAL" | "PERCENTAGE" | "FLAT_DISCOUNT" | "CUSTOM_FORMULA";
  /** Integer paise for FIXED_TOTAL / FLAT_DISCOUNT, whole percent for PERCENTAGE. */
  valuePaise: number;
  /** Only for CUSTOM_FORMULA: server-evaluated eligible final total in paise. */
  customFinalPaise?: number;
  /** Empty means all recurring quote lines are eligible. Setup is never eligible. */
  applicableKeys?: string[];
};

export type ServerRecurringQuoteLine = {
  key: string;
  name: string;
  /** Catalog-derived full fixed-tenure price, already including eligible seat quantity. */
  fullTenurePaise: number;
};

export type ServerSetupQuoteLine = {
  key: string;
  name: string;
  /** One-time price; never receives a tenure or proration. */
  paise: number;
};

export type BuildCheckoutQuoteInput = {
  chapterId: string;
  customerId: string | null;
  purchaseContext: PurchaseContext;
  catalogVersion: string;
  ruleVersion: string;
  now: Date;
  recurringLines: ServerRecurringQuoteLine[];
  setupLine?: ServerSetupQuoteLine;
  voucher?: QuoteVoucher;
};

export type CheckoutQuoteLine = {
  key: string;
  name: string;
  kind: "RECURRING" | "SETUP";
  fullTenurePaise: number;
  proratedPaise: number;
  payablePaise: number;
  discountPaise: number;
  policy: typeof FIXED_HALF_YEAR_ACTUAL_DAYS | null;
  startDate: string | null;
  endExclusiveDate: string | null;
  tenureDays: number | null;
  remainingDays: number | null;
};

export type CheckoutQuote = {
  quoteVersion: typeof CHECKOUT_QUOTE_VERSION;
  chapterId: string;
  customerId: string | null;
  purchaseContext: PurchaseContext;
  catalogVersion: string;
  ruleVersion: string;
  currency: "INR";
  policy: typeof FIXED_HALF_YEAR_ACTUAL_DAYS;
  lines: CheckoutQuoteLine[];
  voucher: QuoteVoucher | null;
  totalPaise: number;
  createdAt: Date;
  expiresAt: Date;
  reservationState: QuoteReservationState;
  immutablePayloadHash: string;
};

function positivePaise(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${name} must be a non-negative safe integer`);
  }
  return value;
}

function quoteVoucher(voucher: QuoteVoucher | undefined): QuoteVoucher | null {
  if (!voucher) return null;
  if (!voucher.code.trim() || !voucher.ruleVersion.trim()) {
    throw new TypeError("voucher code and ruleVersion are required");
  }
  positivePaise(voucher.valuePaise, "voucher valuePaise");
  if (voucher.customFinalPaise !== undefined) positivePaise(voucher.customFinalPaise, "voucher customFinalPaise");
  return {
    ...voucher,
    code: voucher.code.trim().toUpperCase(),
    applicableKeys: voucher.applicableKeys?.slice().sort(),
  };
}

function halfUpRatio(value: number, numerator: number, denominator: number): number {
  if (!Number.isSafeInteger(value) || !Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator) || value < 0 || numerator < 0 || denominator <= 0) {
    throw new TypeError("ratio inputs must be non-negative safe integers with a positive denominator");
  }
  const result = (2n * BigInt(value) * BigInt(numerator) + BigInt(denominator)) /
    (2n * BigInt(denominator));
  if (result > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("ratio result exceeds Number.MAX_SAFE_INTEGER");
  return Number(result);
}

function finalEligiblePaise(eligibleTotal: number, voucher: QuoteVoucher): number {
  switch (voucher.type) {
    case "FIXED_TOTAL":
      return Math.min(eligibleTotal, voucher.valuePaise);
    case "PERCENTAGE": {
      const discount = Math.min(eligibleTotal, halfUpRatio(eligibleTotal, voucher.valuePaise, 100));
      return eligibleTotal - discount;
    }
    case "FLAT_DISCOUNT":
      return Math.max(0, eligibleTotal - voucher.valuePaise);
    case "CUSTOM_FORMULA":
      if (voucher.customFinalPaise === undefined) throw new TypeError("CUSTOM_FORMULA requires customFinalPaise");
      return Math.min(eligibleTotal, voucher.customFinalPaise);
  }
}

/** Allocate an exact post-voucher eligible total without fractional paise. */
function allocateLargestRemainder(
  lines: CheckoutQuoteLine[],
  eligibleIndices: number[],
  finalPaise: number,
): void {
  const total = eligibleIndices.reduce((sum, index) => sum + lines[index].proratedPaise, 0);
  if (total === 0) return;
  const final = BigInt(finalPaise);
  const denominator = BigInt(total);
  const allocations = eligibleIndices.map((index) => {
    const numerator = BigInt(lines[index].proratedPaise) * final;
    return { index, amount: Number(numerator / denominator), remainder: numerator % denominator };
  });
  let undistributed = finalPaise - allocations.reduce((sum, allocation) => sum + allocation.amount, 0);
  allocations.sort((a, b) => {
    if (a.remainder === b.remainder) return lines[a.index].key.localeCompare(lines[b.index].key);
    return a.remainder > b.remainder ? -1 : 1;
  });
  for (const allocation of allocations) {
    if (undistributed > 0) {
      allocation.amount += 1;
      undistributed -= 1;
    }
    const line = lines[allocation.index];
    line.payablePaise = allocation.amount;
    line.discountPaise = line.proratedPaise - allocation.amount;
  }
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, nested]) => [key, canonicalize(nested)]),
    );
  }
  return value;
}

function hashImmutablePayload(payload: unknown): string {
  return createHash("sha256").update(JSON.stringify(canonicalize(payload))).digest("hex");
}

/**
 * Pure server-side quote assembly. Its inputs are catalog/rule snapshots
 * supplied by a later authorized service; it accepts no browser price or
 * entitlement state and does not persist, reserve capacity, or call a provider.
 */
export function buildCheckoutQuote(input: BuildCheckoutQuoteInput): CheckoutQuote {
  if (!input.chapterId.trim() || !input.catalogVersion.trim() || !input.ruleVersion.trim()) {
    throw new TypeError("chapterId, catalogVersion and ruleVersion are required");
  }
  const recurringKeys = new Set<string>();
  for (const line of input.recurringLines) {
    if (recurringKeys.has(line.key)) throw new TypeError("recurring quote line keys must be unique");
    recurringKeys.add(line.key);
  }
  const tenure = getCalendarTenure(input.now);
  const voucher = quoteVoucher(input.voucher);
  const lines = input.recurringLines
    .slice()
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((line) => {
      if (!line.key.trim() || !line.name.trim()) throw new TypeError("recurring quote line key and name are required");
      const fullTenurePaise = positivePaise(line.fullTenurePaise, `fullTenurePaise for ${line.key}`);
      const proratedPaise = prorateTenurePaise(fullTenurePaise, tenure.remainingDays, tenure.tenureDays);
      return {
        key: line.key,
        name: line.name,
        kind: "RECURRING" as const,
        fullTenurePaise,
        proratedPaise,
        payablePaise: proratedPaise,
        discountPaise: 0,
        policy: tenure.policy,
        startDate: tenure.startDate,
        endExclusiveDate: tenure.endExclusiveDate,
        tenureDays: tenure.tenureDays,
        remainingDays: tenure.remainingDays,
      };
    });

  if (input.setupLine) {
    if (!input.setupLine.key.trim() || !input.setupLine.name.trim()) throw new TypeError("setup quote line key and name are required");
    const paise = positivePaise(input.setupLine.paise, `setup paise for ${input.setupLine.key}`);
    lines.push({
      key: input.setupLine.key,
      name: input.setupLine.name,
      kind: "SETUP",
      fullTenurePaise: paise,
      proratedPaise: paise,
      payablePaise: paise,
      discountPaise: 0,
      policy: null,
      startDate: null,
      endExclusiveDate: null,
      tenureDays: null,
      remainingDays: null,
    });
  }

  if (voucher) {
    const allowed = voucher.applicableKeys?.length ? new Set(voucher.applicableKeys) : null;
    const eligibleIndices = lines.flatMap((line, index) =>
      line.kind === "RECURRING" && (!allowed || allowed.has(line.key)) ? [index] : [],
    );
    const eligibleTotal = eligibleIndices.reduce((sum, index) => sum + lines[index].proratedPaise, 0);
    allocateLargestRemainder(lines, eligibleIndices, finalEligiblePaise(eligibleTotal, voucher));
  }

  const createdAt = new Date(input.now.getTime());
  const expiresAt = getCheckoutQuoteExpiry(input.now);
  const immutablePayload = {
    quoteVersion: CHECKOUT_QUOTE_VERSION,
    chapterId: input.chapterId,
    customerId: input.customerId,
    purchaseContext: input.purchaseContext,
    catalogVersion: input.catalogVersion,
    ruleVersion: input.ruleVersion,
    currency: "INR" as const,
    policy: tenure.policy,
    lines,
    voucher,
    totalPaise: lines.reduce((sum, line) => sum + line.payablePaise, 0),
    createdAt: createdAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
    reservationState: "NONE" as const,
  };

  return {
    ...immutablePayload,
    createdAt,
    expiresAt,
    immutablePayloadHash: hashImmutablePayload(immutablePayload),
  };
}
