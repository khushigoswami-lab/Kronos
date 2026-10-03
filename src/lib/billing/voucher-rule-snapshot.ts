export type VoucherScope = "ALL_ELIGIBLE" | "SELECTED";
export type VoucherDiscountKind = "FIXED_TOTAL" | "PERCENTAGE" | "FLAT_DISCOUNT" | "CUSTOM_FORMULA";
export type VoucherFormulaTarget = "DISCOUNT" | "FINAL_PRICE";

export type VoucherRuleSnapshotInput = {
  voucherId: string;
  version: number;
  scope: VoucherScope;
  applicableModuleKeys: string[];
  applicableChapterIds: string[];
  discountType: VoucherDiscountKind;
  /** Decimal INR as saved by the established voucher model. */
  discountValueInr: string;
  customFormula?: string | null;
  formulaTarget?: VoucherFormulaTarget | null;
  voucherEligibleOnly: boolean;
};

export type VoucherRuleSnapshot = Readonly<{
  voucherId: string;
  version: number;
  scope: VoucherScope;
  applicableModuleKeys: readonly string[];
  applicableChapterIds: readonly string[];
  discountType: VoucherDiscountKind;
  discountValueInr: string;
  customFormula: string | null;
  formulaTarget: VoucherFormulaTarget | null;
  voucherEligibleOnly: boolean;
}>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MODULE_KEY = /^[a-z0-9][a-z0-9-]*$/;

function canonicalStrings(values: string[], name: string): string[] {
  if (!Array.isArray(values)) throw new TypeError(`${name} must be an array`);
  const normalized = values.map((value) => value.trim()).filter(Boolean);
  if (normalized.length !== values.length) throw new TypeError(`${name} cannot contain blank values`);
  return [...new Set(normalized)].sort((left, right) => left.localeCompare(right));
}

/**
 * Creates the immutable configuration copied to a persisted VoucherRuleVersion.
 * Catalog existence/authorization is intentionally checked by the later quote service.
 */
export function createVoucherRuleSnapshot(input: VoucherRuleSnapshotInput): VoucherRuleSnapshot {
  if (!input.voucherId.trim()) throw new TypeError("voucherId is required");
  if (!Number.isSafeInteger(input.version) || input.version < 1) throw new TypeError("version must be a positive integer");
  if (!/^\d+(?:\.\d{1,2})?$/.test(input.discountValueInr.trim())) throw new TypeError("discountValueInr must be a non-negative INR decimal");

  const moduleKeys = canonicalStrings(input.applicableModuleKeys, "applicableModuleKeys");
  if (moduleKeys.some((key) => UUID.test(key))) throw new TypeError("applicableModuleKeys must be module keys, not UUIDs");
  if (moduleKeys.some((key) => !MODULE_KEY.test(key))) throw new TypeError("applicableModuleKeys contain an invalid module key");
  if (input.scope === "SELECTED" && moduleKeys.length === 0) throw new TypeError("SELECTED scope requires at least one module key");

  const chapterIds = canonicalStrings(input.applicableChapterIds, "applicableChapterIds");
  if (chapterIds.some((chapterId) => !UUID.test(chapterId))) throw new TypeError("applicableChapterIds must be UUIDs");
  if (input.discountType === "CUSTOM_FORMULA" && !input.customFormula?.trim()) throw new TypeError("CUSTOM_FORMULA requires customFormula");

  return Object.freeze({
    voucherId: input.voucherId.trim(),
    version: input.version,
    scope: input.scope,
    applicableModuleKeys: Object.freeze(moduleKeys),
    applicableChapterIds: Object.freeze(chapterIds),
    discountType: input.discountType,
    discountValueInr: input.discountValueInr.trim(),
    customFormula: input.customFormula?.trim() || null,
    formulaTarget: input.formulaTarget ?? null,
    voucherEligibleOnly: input.voucherEligibleOnly,
  });
}
