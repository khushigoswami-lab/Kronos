import { Prisma, type PrismaClient, type Voucher } from "@prisma/client";
import { z } from "zod";
import { PurchaseError } from "./purchase-service";
import { validateFormulaSyntax } from "../voucher-formula";
export type VoucherScope = "ALL_ELIGIBLE" | "SELECTED";
export type VoucherDiscountKind = "FIXED_TOTAL" | "PERCENTAGE" | "FLAT_DISCOUNT" | "CUSTOM_FORMULA";
export type VoucherFormulaTarget = "DISCOUNT" | "FINAL_PRICE";

export function serializeVoucherRule(voucher: Voucher) {
  return { ...voucher, discountValue: Number(voucher.discountValue), minOrderValue: voucher.minOrderValue === null ? null : Number(voucher.minOrderValue), maxDiscountCap: voucher.maxDiscountCap === null ? null : Number(voucher.maxDiscountCap) };
}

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

const optionalMoney = z.number().nonnegative().nullable().optional();
const editSchema = z.object({ code: z.string().trim().min(2).max(30).regex(/^[a-z\d_-]+$/i).optional(), description: z.string().max(255).nullable().optional(), discountType: z.enum(["FIXED_TOTAL", "PERCENTAGE", "FLAT_DISCOUNT", "CUSTOM_FORMULA"]).optional(), discountValue: z.number().nonnegative().optional(), customFormula: z.string().max(500).nullable().optional(), formulaTarget: z.enum(["DISCOUNT", "FINAL_PRICE"]).nullable().optional(), isActive: z.boolean().optional(), minOrderValue: optionalMoney, maxDiscountCap: optionalMoney, minModuleCount: z.number().int().nonnegative().nullable().optional(), scope: z.enum(["ALL_ELIGIBLE", "SELECTED"]).optional(), applicableModuleKeys: z.array(z.string()).optional(), applicableChapterIds: z.array(z.string().uuid()).optional(), applicableModules: z.array(z.string()).optional(), applicableChapters: z.array(z.string().uuid()).optional(), maxUsesPerChapter: z.number().int().nonnegative().nullable().optional(), maxUses: z.number().int().nonnegative().nullable().optional(), trialTenureMonths: z.number().int().min(1).max(12).nullable().optional(), validFrom: z.string().datetime().nullable().optional(), validUntil: z.string().datetime().nullable().optional() }).strict();

/** Canonical admin writes and the immutable rule version commit together. */
export async function saveVoucherRule(db: PrismaClient, id: string | null, input: unknown, actorUserId: string) {
  const parsed = editSchema.safeParse(input);
  if (!parsed.success) throw new PurchaseError(400, "Invalid voucher rule");
  return db.$transaction(async tx => {
    if (id) await tx.$queryRaw`SELECT "id" FROM "Voucher" WHERE "id" = ${id} FOR UPDATE`;
    const existing = id ? await tx.voucher.findUnique({ where: { id } }) : null;
    if (id && !existing) throw new PurchaseError(404, "Voucher not found");
    const data = parsed.data;
    if (!id && !data.code) throw new PurchaseError(400, "Voucher code is required");
    const canonical = data.applicableModuleKeys;
    if (canonical?.some(key => UUID.test(key))) throw new PurchaseError(400, "Module keys must not be UUIDs");
    const rawKeys = canonical ?? data.applicableModules ?? (existing?.applicableModuleKeys.length ? existing.applicableModuleKeys : existing?.applicableModules) ?? [];
    const found = rawKeys.length ? await tx.module.findMany({ where: { OR: [{ key: { in: rawKeys } }, ...(canonical ? [] : [{ id: { in: rawKeys } }])] } }) : [];
    if (found.length !== new Set(rawKeys).size) throw new PurchaseError(400, "Unknown voucher module");
    const keys = found.map(m => m.key).sort();
    const chapterIds = [...new Set(data.applicableChapterIds ?? data.applicableChapters ?? (existing?.applicableChapterIds.length ? existing.applicableChapterIds : existing?.applicableChapters) ?? [])].sort();
    if (await tx.chapter.count({ where: { id: { in: chapterIds } } }) !== chapterIds.length) throw new PurchaseError(400, "Unknown voucher chapter");
    const scope = data.scope ?? (keys.length ? "SELECTED" : "ALL_ELIGIBLE");
    if (scope === "SELECTED" && !keys.length) throw new PurchaseError(400, "Selected scope needs at least one module");
    if (scope === "ALL_ELIGIBLE") keys.length = 0;
    const type = data.discountType ?? existing?.discountType ?? "FIXED_TOTAL";
    const discountValue = data.discountValue ?? Number(existing?.discountValue ?? 1);
    const formula = data.customFormula === undefined ? existing?.customFormula : data.customFormula;
    if (type === "PERCENTAGE" && (!Number.isInteger(discountValue) || discountValue > 100)) throw new PurchaseError(400, "Percentage must be a whole number from 0 to 100");
    if (type === "CUSTOM_FORMULA" && (!formula || !validateFormulaSyntax(formula).valid)) throw new PurchaseError(400, "Invalid voucher formula");
    const from = data.validFrom === undefined ? existing?.validFrom : data.validFrom ? new Date(data.validFrom) : null;
    const until = data.validUntil === undefined ? existing?.validUntil : data.validUntil ? new Date(data.validUntil) : null;
    if (from && until && from > until) throw new PurchaseError(400, "Voucher date range is invalid");
    const rest = { ...data };
    delete rest.applicableModules; delete rest.applicableChapters; delete rest.validFrom; delete rest.validUntil;
    const fields = { ...rest, code: data.code?.toUpperCase() ?? existing!.code, discountType: type, discountValue: new Prisma.Decimal(discountValue), customFormula: type === "CUSTOM_FORMULA" ? formula : null, formulaTarget: data.formulaTarget ?? existing?.formulaTarget ?? "DISCOUNT", scope, applicableModuleKeys: keys, applicableChapterIds: chapterIds, applicableModules: keys, applicableChapters: chapterIds, validFrom: from ?? null, validUntil: until ?? null };
    const saved = id ? await tx.voucher.update({ where: { id }, data: fields }) : await tx.voucher.create({ data: { ...fields, createdBy: actorUserId } });
    const latest = await tx.voucherRuleVersion.findFirst({ where: { voucherId: saved.id }, orderBy: { version: "desc" } });
    await tx.voucherRuleVersion.create({ data: { voucherId: saved.id, version: (latest?.version ?? 0) + 1, scope, applicableModuleKeys: keys, applicableChapterIds: chapterIds, discountType: saved.discountType, discountValue: saved.discountValue, customFormula: saved.customFormula, formulaTarget: saved.formulaTarget, minOrderValue: saved.minOrderValue, maxDiscountCap: saved.maxDiscountCap, minModuleCount: saved.minModuleCount, trialTenureMonths: saved.trialTenureMonths, validFrom: saved.validFrom, validUntil: saved.validUntil, createdBy: actorUserId } });
    return saved;
  });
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
