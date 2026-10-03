import { createHash } from "node:crypto";
import { Prisma, type PrismaClient, type CheckoutQuote as StoredQuote } from "@prisma/client";
import { z } from "zod";
import { buildCheckoutQuote, type CheckoutQuote, type CheckoutQuoteLine, type QuoteVoucher } from "./checkout-quote";
import { memberBandIdSchema, memberBandUpperBound } from "../validations/member-bands";
import { settleCheckout, type VerifiedProviderFacts } from "./settle-checkout";

export class PurchaseError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export type PurchaseActor = { chapterId: string; customerEmail: string; actorUserId?: string; pendingOnboardingId?: string; capabilityHash?: string; onboardingAccessGrantId?: string; onboardingAccessGrantHash?: string };
export type ProviderBinding = { provider: "zoho"; environment: string; accountId: string; apiBase: string };
const requestSchema = z.object({ moduleKeys: z.array(z.string().min(1)).min(1).max(30), purchaseContext: z.enum(["signup", "addon", "renewal", "seat_upgrade"]), voucherCode: z.string().trim().max(30).optional(), upgradeMemberBandId: memberBandIdSchema.optional() }).strict();
type PurchaseRequest = z.infer<typeof requestSchema>;
type Tx = Prisma.TransactionClient;
type PurchaseLine = CheckoutQuoteLine & { moduleId: string; requiresModuleKey: string | null; effectiveStart: string | null; benefitEnd: string | null; previousSubscription: string | null };
type PurchaseSnapshot = Omit<CheckoutQuote, "createdAt" | "expiresAt" | "lines"> & { createdAt: string; expiresAt: string; lines: PurchaseLine[]; request: PurchaseRequest; seatCeiling: number; previousSeatCeiling: number; voucherId?: string; voucherVersionId?: string };
export function commerceHash(value: unknown): string {
  const sorted = (input: unknown): unknown => Array.isArray(input) ? input.map(sorted) : input && typeof input === "object" ? Object.fromEntries(Object.entries(input).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, item]) => [key, sorted(item)])) : input;
  return createHash("sha256").update(JSON.stringify(sorted(JSON.parse(JSON.stringify(value))))).digest("hex");
}
function verifyPurchaseQuote(quote: StoredQuote) {
  if (quote.purchaseContext === "LEGACY_RECOVERY" || quote.tenurePolicy === "LEGACY_ACCEPTED_TERMS") {
    throw new PurchaseError(409, "Historical payment requires its audited recovery transition");
  }
  const snapshot = quote.immutablePayload as unknown as PurchaseSnapshot;
  if (!snapshot || !Array.isArray(snapshot.lines) || snapshot.immutablePayloadHash !== quote.immutablePayloadHash || commerceHash({ ...snapshot, immutablePayloadHash: undefined }) !== quote.immutablePayloadHash || snapshot.chapterId !== quote.chapterId || snapshot.currency !== quote.currency || !Number.isSafeInteger(snapshot.totalPaise) || BigInt(snapshot.totalPaise) !== quote.totalPaise) throw new PurchaseError(409, "Quote integrity verification failed; reconciliation required");
}
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
const paise = (value: Prisma.Decimal | string | number) => {
  const result = new Prisma.Decimal(value).mul(100).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP).toNumber();
  if (!Number.isSafeInteger(result) || result < 0) throw new PurchaseError(400, "Invalid catalog price");
  return result;
};
function subscriptionVersion(sub: { id: string; status: string; currentPeriodStart: Date; currentPeriodEnd: Date } | undefined) {
  return sub ? commerceHash([sub.id, sub.status, sub.currentPeriodStart.toISOString(), sub.currentPeriodEnd.toISOString()]) : null;
}
function parseRequest(input: unknown): PurchaseRequest {
  const result = requestSchema.safeParse(input);
  if (!result.success || new Set(result.data?.moduleKeys).size !== result.data?.moduleKeys.length) throw new PurchaseError(400, "Invalid purchase selection");
  return { ...result.data, moduleKeys: result.data.moduleKeys.slice().sort() };
}

async function assertCurrentPurchaseActor(tx: Tx, actor: PurchaseActor, now: Date, allowCompletedOnboarding = false) {
  if (actor.actorUserId) {
    const user = await tx.user.findUnique({ where: { id: actor.actorUserId }, include: { chapterAccesses: true } });
    if (!user || user.status !== "ACTIVE" || !["CHAPTER_ADMIN", "SUPER_ADMIN"].includes(user.role) || user.email.toLowerCase() !== actor.customerEmail || (user.role !== "SUPER_ADMIN" && user.chapterId !== actor.chapterId && !user.chapterAccesses.some(a => a.chapterId === actor.chapterId))) throw new PurchaseError(403, "Billing access denied");
  } else if (actor.pendingOnboardingId) {
    if (!!actor.onboardingAccessGrantId !== !!actor.onboardingAccessGrantHash) throw new PurchaseError(403, "Onboarding access grant is invalid");
    await tx.$queryRaw`SELECT "id" FROM "PendingOnboarding" WHERE "id" = ${actor.pendingOnboardingId} FOR UPDATE`;
    const pending = await tx.pendingOnboarding.findUnique({ where: { id: actor.pendingOnboardingId }, include: { adminUser: true } });
    if (!pending || pending.chapterId !== actor.chapterId || pending.customerEmail !== actor.customerEmail || pending.capabilityHash !== actor.capabilityHash || pending.expiresAt <= now) throw new PurchaseError(403, "Onboarding is unavailable");
    const completedReplay = allowCompletedOnboarding && pending.status === "COMPLETED";
    if (completedReplay) {
      if (pending.adminUser.status !== "ACTIVE" || pending.adminUser.activationPending) throw new PurchaseError(403, "Onboarding is unavailable");
    } else if (pending.status !== "PENDING" || !pending.adminUser.activationPending || pending.adminUser.status !== "INACTIVE") {
      throw new PurchaseError(403, "Onboarding is unavailable");
    }
    if (actor.onboardingAccessGrantId && actor.onboardingAccessGrantHash) {
      await tx.$queryRaw`SELECT "id" FROM "OnboardingAccessGrant" WHERE "id" = ${actor.onboardingAccessGrantId} FOR UPDATE`;
      const grant = await tx.onboardingAccessGrant.findUnique({ where: { id: actor.onboardingAccessGrantId } });
      if (!grant || grant.pendingOnboardingId !== pending.id || grant.userId !== pending.adminUserId || grant.capabilityHash !== actor.onboardingAccessGrantHash || grant.expiresAt <= now) throw new PurchaseError(403, "Onboarding access grant is invalid");
      if (completedReplay) {
        if (grant.revokedAt === null || grant.revocationReason !== "COMPLETED") throw new PurchaseError(403, "Onboarding access grant is invalid");
      } else if (grant.revokedAt !== null || grant.revocationReason !== null) {
        throw new PurchaseError(403, "Onboarding access grant is invalid");
      }
    }
  } else throw new PurchaseError(401, "Purchase identity required");
}

async function assemble(tx: Tx, actor: PurchaseActor, request: PurchaseRequest, now: Date): Promise<PurchaseSnapshot> {
  await assertCurrentPurchaseActor(tx, actor, now);
  const chapter = await tx.chapter.findUnique({ where: { id: actor.chapterId }, include: { moduleSubscriptions: { include: { module: true } }, servicePurchases: true } });
  if (!chapter) throw new PurchaseError(404, "Chapter not found");
  const modules = await tx.module.findMany({ where: { key: { in: request.moduleKeys } }, orderBy: { key: "asc" } });
  if (modules.length !== request.moduleKeys.length || modules.some(m => m.status !== "ACTIVE" || m.currency !== "INR" || (request.purchaseContext === "signup" && !m.purchasableAtSignup))) throw new PurchaseError(400, "Unavailable module selection");
  if (!!actor.pendingOnboardingId !== (request.purchaseContext === "signup")) throw new PurchaseError(403, "Purchase context does not match actor");
  const seatCeiling = request.purchaseContext === "seat_upgrade" && request.upgradeMemberBandId ? memberBandUpperBound(request.upgradeMemberBandId) : chapter.seatCeiling ?? 0;
  const seats = request.purchaseContext === "seat_upgrade" ? seatCeiling - (chapter.seatCeiling ?? 0) : seatCeiling;
  if (seats < 1 && modules.some(m => m.billingModel === "PER_MEMBER_PER_TENURE")) throw new PurchaseError(400, "A valid member band is required");
  const service = modules.filter(m => m.billingModel === "ONE_TIME_PER_CHAPTER");
  if (service.length > 1 || (service.length && ["renewal", "seat_upgrade"].includes(request.purchaseContext))) throw new PurchaseError(400, "Services cannot be renewed or upgraded");
  for (const mod of modules) {
    const sub = chapter.moduleSubscriptions.find(s => s.moduleId === mod.id);
    const active = sub?.status === "ACTIVE" && sub.currentPeriodEnd > now;
    if (mod.billingModel === "ONE_TIME_PER_CHAPTER") {
      if (chapter.servicePurchases.some(s => s.moduleId === mod.id)) throw new PurchaseError(400, "Service already purchased");
      if (!mod.requiresModuleKey || (!request.moduleKeys.includes(mod.requiresModuleKey) && !chapter.moduleSubscriptions.some(s => s.module.key === mod.requiresModuleKey && s.status === "ACTIVE" && (s.currentPeriodEnd > now || chapter.isReferenceChapter)))) throw new PurchaseError(400, "Service requires its active module");
      if (mod.oneTimePricePaise === null) throw new PurchaseError(400, "Service price is unavailable");
    } else if (["signup", "addon"].includes(request.purchaseContext) && active) throw new PurchaseError(400, "Module already active; use renewal");
    else if (request.purchaseContext === "seat_upgrade" && !active) throw new PurchaseError(400, "Only active modules can receive a seat upgrade");
    else if (request.purchaseContext === "renewal" && !sub) throw new PurchaseError(400, "Module has no period to renew");
  }
  if (request.purchaseContext === "seat_upgrade") {
    const activeKeys = chapter.moduleSubscriptions.filter(s => s.status === "ACTIVE" && s.currentPeriodEnd > now && s.module.billingModel === "PER_MEMBER_PER_TENURE").map(s => s.module.key).sort();
    if (JSON.stringify(activeKeys) !== JSON.stringify(request.moduleKeys)) throw new PurchaseError(400, "Seat upgrade must cover all active recurring modules");
    const members = await tx.member.count({ where: { chapterId: actor.chapterId, status: "ACTIVE" } });
    if (seatCeiling < members) throw new PurchaseError(400, "Member band is below active membership");
  }
  let voucher: QuoteVoucher | undefined;
  let voucherId: string | undefined;
  let voucherVersionId: string | undefined;
  let ruleVersion = "NO_VOUCHER";
  let voucherRecord: Awaited<ReturnType<typeof tx.voucher.findUnique>> = null;
  if (request.voucherCode) {
    voucherRecord = await tx.voucher.findUnique({ where: { code: request.voucherCode.toUpperCase() } });
    if (!voucherRecord || !voucherRecord.isActive || (voucherRecord.validFrom && voucherRecord.validFrom > now) || (voucherRecord.validUntil && voucherRecord.validUntil < now)) throw new PurchaseError(400, "Voucher unavailable");
    const allowedChapters = voucherRecord.applicableChapterIds.length ? voucherRecord.applicableChapterIds : voucherRecord.applicableChapters;
    if (allowedChapters.length && !allowedChapters.includes(actor.chapterId)) throw new PurchaseError(403, "Voucher not available for this chapter");
    const legacyKeys = voucherRecord.applicableModuleKeys.length ? voucherRecord.applicableModuleKeys : voucherRecord.applicableModules;
    const catalog = legacyKeys.length ? await tx.module.findMany({ where: { OR: [{ key: { in: legacyKeys } }, { id: { in: legacyKeys } }] } }) : [];
    if (catalog.length !== new Set(legacyKeys).size || (voucherRecord.scope === "SELECTED" && !catalog.length)) throw new PurchaseError(400, "Voucher scope needs administrator correction");
    const keys = modules.filter(m => m.billingModel === "PER_MEMBER_PER_TENURE" && m.voucherEligible && (!legacyKeys.length || catalog.some(c => c.key === m.key))).map(m => m.key);
    if (!keys.length) throw new PurchaseError(400, "Voucher has no eligible selected module");
    ruleVersion = commerceHash([voucherRecord.updatedAt.toISOString(), voucherRecord.discountType, voucherRecord.discountValue.toString(), voucherRecord.customFormula, keys]);
    voucherId = voucherRecord.id;
    voucher = { code: voucherRecord.code, ruleVersion, type: voucherRecord.discountType, valuePaise: voucherRecord.discountType === "PERCENTAGE" ? Number(voucherRecord.discountValue) : paise(voucherRecord.discountValue), applicableKeys: keys, ...(voucherRecord.discountType === "CUSTOM_FORMULA" ? { customFormula: voucherRecord.customFormula ?? "", formulaTarget: voucherRecord.formulaTarget === "FINAL_PRICE" ? "FINAL_PRICE" as const : "DISCOUNT" as const } : {}) };
    const latest = await tx.voucherRuleVersion.findFirst({ where: { voucherId }, orderBy: { version: "desc" } });
    // Admin writes create immutable versions; old vouchers get their first snapshot under the voucher lock.
    if (latest && latest.createdAt >= voucherRecord.updatedAt) voucherVersionId = latest.id;
    else {
      await tx.$queryRaw`SELECT "id" FROM "Voucher" WHERE "id" = ${voucherId} FOR UPDATE`;
      const current = await tx.voucherRuleVersion.findFirst({ where: { voucherId }, orderBy: { version: "desc" } });
      voucherVersionId = current && current.createdAt >= voucherRecord.updatedAt ? current.id : (await tx.voucherRuleVersion.create({ data: { voucherId, version: (current?.version ?? 0) + 1, scope: legacyKeys.length ? "SELECTED" : "ALL_ELIGIBLE", applicableModuleKeys: catalog.map(m => m.key), applicableChapterIds: allowedChapters, discountType: voucherRecord.discountType, discountValue: voucherRecord.discountValue, customFormula: voucherRecord.customFormula, formulaTarget: voucherRecord.formulaTarget, minOrderValue: voucherRecord.minOrderValue, maxDiscountCap: voucherRecord.maxDiscountCap, minModuleCount: voucherRecord.minModuleCount, trialTenureMonths: voucherRecord.trialTenureMonths, validFrom: voucherRecord.validFrom, validUntil: voucherRecord.validUntil } })).id;
    }
  }
  const effective = new Map(modules.map(m => {
    const sub = chapter.moduleSubscriptions.find(s => s.moduleId === m.id);
    return [m.key, request.purchaseContext === "renewal" && sub && sub.currentPeriodEnd > now ? sub.currentPeriodEnd : now];
  }));
  const catalogVersion = commerceHash([chapter.seatCeiling, modules.map(m => [m.id, m.updatedAt.toISOString(), subscriptionVersion(chapter.moduleSubscriptions.find(s => s.moduleId === m.id))]), chapter.servicePurchases.map(s => s.id).sort()]);
  const quote = buildCheckoutQuote({ chapterId: actor.chapterId, customerId: actor.actorUserId ?? actor.pendingOnboardingId ?? null, purchaseContext: request.purchaseContext, catalogVersion, ruleVersion, now, recurringLines: modules.filter(m => m.billingModel === "PER_MEMBER_PER_TENURE").map(m => ({ key: m.key, name: m.name, fullTenurePaise: paise(m.pricePerMemberPerTenure.mul(seats)), effectiveAt: effective.get(m.key) })), ...(service[0] ? { setupLine: { key: service[0].key, name: service[0].name, paise: service[0].oneTimePricePaise! } } : {}), voucher });
  if (voucherRecord) {
    const eligible = quote.lines.filter(l => voucher?.applicableKeys?.includes(l.key));
    const subtotal = eligible.reduce((s, l) => s + l.proratedPaise, 0);
    if ((voucherRecord.minOrderValue && subtotal < paise(voucherRecord.minOrderValue)) || (voucherRecord.minModuleCount && eligible.length < voucherRecord.minModuleCount)) throw new PurchaseError(400, "Voucher minimum not met");
    if (voucherRecord.maxDiscountCap && eligible.reduce((s, l) => s + l.discountPaise, 0) > paise(voucherRecord.maxDiscountCap)) {
      const discount = paise(voucherRecord.maxDiscountCap);
      let remainder = discount;
      eligible.forEach((line, i) => { const value = i === eligible.length - 1 ? remainder : Number(BigInt(discount) * BigInt(line.proratedPaise) / BigInt(subtotal)); line.discountPaise = value; line.payablePaise = line.proratedPaise - value; remainder -= value; });
      quote.totalPaise = quote.lines.reduce((s, l) => s + l.payablePaise, 0);
    }
  }
  const lines = quote.lines.map(line => {
    const mod = modules.find(m => m.key === line.key)!;
    const sub = chapter.moduleSubscriptions.find(s => s.moduleId === mod.id);
    let benefitEnd = line.endExclusiveDate ? new Date(`${line.endExclusiveDate}T00:00:00+05:30`) : null;
    if (line.kind === "RECURRING" && voucherRecord?.trialTenureMonths && voucher?.applicableKeys?.includes(line.key)) {
      benefitEnd = new Date(effective.get(line.key)!);
      const day = benefitEnd.getUTCDate(); benefitEnd.setUTCDate(1); benefitEnd.setUTCMonth(benefitEnd.getUTCMonth() + voucherRecord.trialTenureMonths);
      const last = new Date(Date.UTC(benefitEnd.getUTCFullYear(), benefitEnd.getUTCMonth() + 1, 0)).getUTCDate(); benefitEnd.setUTCDate(Math.min(day, last));
    }
    return { ...line, moduleId: mod.id, requiresModuleKey: mod.requiresModuleKey, effectiveStart: line.kind === "SETUP" ? null : effective.get(line.key)!.toISOString(), benefitEnd: benefitEnd?.toISOString() ?? null, previousSubscription: subscriptionVersion(sub) };
  });
  const snapshot = { ...quote, createdAt: now.toISOString(), expiresAt: quote.expiresAt.toISOString(), lines, request, seatCeiling, previousSeatCeiling: chapter.seatCeiling ?? 0, ...(voucherId ? { voucherId, voucherVersionId } : {}) };
  snapshot.immutablePayloadHash = commerceHash({ ...snapshot, immutablePayloadHash: undefined });
  return snapshot;
}

export async function createPurchaseQuote(db: PrismaClient, actor: PurchaseActor, input: unknown, now = new Date()) {
  const request = parseRequest(input);
  return db.$transaction(async tx => {
    const snapshot = await assemble(tx, actor, request, now);
    const row = await tx.checkoutQuote.create({ data: { chapterId: actor.chapterId, actorUserId: actor.actorUserId, pendingOnboardingId: actor.pendingOnboardingId, onboardingCapabilityHash: actor.capabilityHash, customerEmail: actor.customerEmail, purchaseContext: request.purchaseContext.toUpperCase() as "SIGNUP" | "ADDON" | "RENEWAL" | "SEAT_UPGRADE", tenurePolicy: "FIXED_HALF_YEAR_ACTUAL_DAYS", immutablePayload: json(snapshot), immutablePayloadHash: snapshot.immutablePayloadHash, catalogVersion: snapshot.catalogVersion, ruleVersion: snapshot.ruleVersion, voucherRuleVersion: snapshot.voucherVersionId, preVoucherPaise: BigInt(snapshot.lines.reduce((s, l) => s + l.proratedPaise, 0)), totalPaise: BigInt(snapshot.totalPaise), expiresAt: new Date(snapshot.expiresAt) } });
    return { ...snapshot, id: row.id };
  });
}

export async function acceptPurchaseQuote(db: PrismaClient, actor: PurchaseActor, input: unknown, now = new Date(), providerBinding?: ProviderBinding) {
  const parsed = z.object({ quoteId: z.string().min(1), idempotencyKey: z.string().min(16).max(128) }).strict().safeParse(input);
  if (!parsed.success) throw new PurchaseError(400, "quoteId and idempotencyKey are required");
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT "id" FROM "CheckoutQuote" WHERE "id" = ${parsed.data.quoteId} FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "Chapter" WHERE "id" = ${actor.chapterId} FOR UPDATE`;
    const quote = await tx.checkoutQuote.findUnique({ where: { id: parsed.data.quoteId } });
    if (!quote || quote.chapterId !== actor.chapterId || quote.actorUserId !== (actor.actorUserId ?? null) || quote.pendingOnboardingId !== (actor.pendingOnboardingId ?? null) || quote.customerEmail !== actor.customerEmail || quote.onboardingCapabilityHash !== (actor.capabilityHash ?? null)) throw new PurchaseError(404, "Quote not found");
    verifyPurchaseQuote(quote);
    const referenceId = `ORD-${commerceHash([actor.chapterId, actor.actorUserId ?? actor.pendingOnboardingId, parsed.data.idempotencyKey]).slice(0, 32).toUpperCase()}`;
    if (quote.acceptedCheckoutReferenceId) {
      if (quote.acceptedCheckoutReferenceId !== referenceId) throw new PurchaseError(409, "Quote already accepted");
      await assertCurrentPurchaseActor(tx, actor, now, true);
      return tx.pendingCheckout.findUniqueOrThrow({ where: { referenceId } });
    }
    if (quote.status !== "QUOTED" || quote.expiresAt <= now) throw new PurchaseError(409, "Quote expired; refresh pricing");
    const snapshot = quote.immutablePayload as unknown as PurchaseSnapshot;
    const fresh = await assemble(tx, actor, snapshot.request, now);
    if (fresh.catalogVersion !== quote.catalogVersion || fresh.ruleVersion !== quote.ruleVersion || fresh.totalPaise !== Number(quote.totalPaise)) throw new PurchaseError(409, "Purchase changed; refresh pricing");
    if (actor.pendingOnboardingId) {
      const pending = await tx.pendingOnboarding.findUniqueOrThrow({ where: { id: actor.pendingOnboardingId }, include: { adminUser: true } });
      if (pending.status !== "PENDING" || !pending.adminUser.activationPending || pending.adminUser.status !== "INACTIVE" || pending.expiresAt <= now || pending.pendingCheckoutReferenceId) throw new PurchaseError(409, "Initial checkout already exists or is no longer pending");
    }
    const existingKey = await tx.pendingCheckout.findUnique({ where: { referenceId } });
    if (existingKey) throw new PurchaseError(409, "Idempotency key belongs to another quote");
    const order = await tx.pendingCheckout.create({ data: { referenceId, chapterId: actor.chapterId, customerEmail: actor.customerEmail, totalAmount: new Prisma.Decimal(quote.totalPaise.toString()).div(100), quoteId: quote.id, payload: json({ purchase: snapshot, providerBinding: providerBinding ?? null }) } });
    await tx.checkoutQuote.update({ where: { id: quote.id }, data: { status: "ACCEPTED", acceptedAt: now, acceptedCheckoutReferenceId: referenceId } });
    if (actor.pendingOnboardingId) await tx.pendingOnboarding.update({ where: { id: actor.pendingOnboardingId }, data: { pendingCheckoutReferenceId: referenceId } });
    if (snapshot.voucherId && snapshot.voucherVersionId) {
      await tx.$queryRaw`SELECT "id" FROM "Voucher" WHERE "id" = ${snapshot.voucherId} FOR UPDATE`;
      const rule = await tx.voucher.findUniqueOrThrow({ where: { id: snapshot.voucherId } });
      // Reserve until provider session is authoritatively closed. Clock expiry alone cannot release an active session.
      const where = { voucherId: rule.id, status: { in: ["RESERVED", "REDEEMED"] as ("RESERVED" | "REDEEMED")[] } };
      const [reserved, chapterUsed, legacy] = await Promise.all([tx.voucherReservation.count({ where: { voucherId: rule.id, status: "RESERVED" } }), tx.voucherReservation.count({ where: { ...where, chapterId: actor.chapterId } }), tx.pendingCheckout.count({ where: { chapterId: actor.chapterId, status: "completed", quoteId: null, payload: { path: ["appliedVoucher"], equals: rule.code } } })]);
      if ((rule.maxUses !== null && reserved + rule.usedCount >= rule.maxUses) || (rule.maxUsesPerChapter !== null && chapterUsed + legacy >= rule.maxUsesPerChapter)) throw new PurchaseError(409, "Voucher capacity unavailable");
      await tx.voucherReservation.create({ data: { voucherId: rule.id, voucherRuleVersionId: snapshot.voucherVersionId, chapterId: actor.chapterId, quoteId: quote.id, pendingCheckoutReferenceId: referenceId, expiresAt: new Date(now.getTime() + 24 * 3600_000) } });
    }
    await tx.checkoutEvent.create({ data: { checkoutReferenceId: referenceId, type: "QUOTE_ACCEPTED", actorUserId: actor.actorUserId, details: { quoteId: quote.id } } });
    return order;
  });
}

export async function settlePurchase(db: PrismaClient, referenceId: string, facts?: VerifiedProviderFacts, now = new Date()) {
  return settleCheckout({ prisma: db, checkoutReferenceId: referenceId, providerFacts: facts, verifiedZero: !facts, validateQuote: verifyPurchaseQuote, fulfill: async (tx, order) => {
    await tx.$queryRaw`SELECT "id" FROM "Chapter" WHERE "id" = ${order.chapterId} FOR UPDATE`;
    const snapshot = order.quote.immutablePayload as unknown as PurchaseSnapshot;
    if (!Array.isArray(snapshot.lines) || !snapshot.request) return false;
    const chapter = await tx.chapter.findUniqueOrThrow({ where: { id: order.chapterId }, include: { moduleSubscriptions: { include: { module: true } }, servicePurchases: true } });
    if (chapter.status !== "ACTIVE" || (chapter.seatCeiling ?? 0) !== snapshot.previousSeatCeiling) return false;
    const selectedModules = await tx.module.findMany({ where: { id: { in: snapshot.lines.map(l => l.moduleId) } } });
    if (selectedModules.length !== snapshot.lines.length || selectedModules.some(m => m.status !== "ACTIVE")) return false;
    if (order.quote.pendingOnboardingId) await tx.$queryRaw`SELECT u."id" FROM "User" u JOIN "PendingOnboarding" p ON p."adminUserId" = u."id" WHERE p."id" = ${order.quote.pendingOnboardingId} FOR UPDATE OF u`;
    const onboarding = order.quote.pendingOnboardingId ? await tx.pendingOnboarding.findUnique({ where: { id: order.quote.pendingOnboardingId }, include: { adminUser: true } }) : null;
    if (order.quote.purchaseContext === "SIGNUP" && (!onboarding || onboarding.status !== "PENDING" || onboarding.pendingCheckoutReferenceId !== referenceId || !onboarding.adminUser.activationPending || onboarding.adminUser.status !== "INACTIVE")) return false;
    for (const line of snapshot.lines) {
      if (line.benefitEnd && (facts?.processedAt ?? now) >= new Date(line.benefitEnd)) return false;
      if (line.kind === "SETUP" && chapter.servicePurchases.some(s => s.moduleId === line.moduleId)) return false;
      if (line.kind === "SETUP" && line.requiresModuleKey && !snapshot.lines.some(l => l.kind === "RECURRING" && l.key === line.requiresModuleKey) && !chapter.moduleSubscriptions.some(s => s.module.key === line.requiresModuleKey && s.status === "ACTIVE" && (s.currentPeriodEnd > now || chapter.isReferenceChapter))) return false;
      if (line.kind === "RECURRING" && subscriptionVersion(chapter.moduleSubscriptions.find(s => s.moduleId === line.moduleId)) !== line.previousSubscription) return false;
    }
    const reservation = await tx.voucherReservation.findUnique({ where: { pendingCheckoutReferenceId: referenceId } });
    if (snapshot.voucherId && (!reservation || reservation.status !== "RESERVED" || reservation.voucherId !== snapshot.voucherId || reservation.quoteId !== order.quoteId)) return false;
    for (const line of snapshot.lines) {
      if (line.kind === "SETUP") {
        await tx.chapterServicePurchase.create({ data: { chapterId: order.chapterId, moduleId: line.moduleId, checkoutReferenceId: referenceId, providerPaymentId: facts?.providerPaymentId, paidAmountPaise: BigInt(line.payablePaise), currency: order.currency, paidAt: facts?.processedAt ?? now, fulfillmentAudits: { create: { status: "REQUESTED", note: "Paid service awaiting fulfillment" } } } });
        continue;
      }
      const previous = chapter.moduleSubscriptions.find(s => s.moduleId === line.moduleId);
      const start = previous && snapshot.request.purchaseContext === "renewal" && previous.currentPeriodEnd > now ? previous.currentPeriodStart : new Date(line.effectiveStart!);
      const period = snapshot.request.purchaseContext === "seat_upgrade" && previous ? { currentPeriodStart: previous.currentPeriodStart, currentPeriodEnd: previous.currentPeriodEnd } : { currentPeriodStart: start, currentPeriodEnd: new Date(line.benefitEnd!) };
      const subscription = await tx.chapterModuleSubscription.upsert({ where: { chapterId_moduleId: { chapterId: order.chapterId, moduleId: line.moduleId } }, create: { chapterId: order.chapterId, moduleId: line.moduleId, status: "ACTIVE", ...period }, update: { status: "ACTIVE", ...period } });
      await tx.subscriptionPayment.create({ data: { subscriptionId: subscription.id, amount: new Prisma.Decimal(line.payablePaise).div(100), currency: order.currency, paidAt: facts?.processedAt ?? now, gatewayPaymentId: `${facts?.providerPaymentId ?? referenceId}_${line.key}`, status: "SUCCESS" } });
      await tx.subscriptionEntitlementAudit.create({ data: { subscriptionId: subscription.id, chapterId: order.chapterId, moduleId: line.moduleId, provenance: facts ? "PAYMENT" : "VERIFIED_ZERO", state: "ACTIVE", sourceReference: referenceId, evidenceHash: order.quote.immutablePayloadHash, evidence: json({ quoteId: order.quoteId, line }) } });
    }
    if (reservation) await tx.voucher.update({ where: { id: reservation.voucherId }, data: { usedCount: { increment: 1 } } });
    if (onboarding) {
      await tx.user.update({ where: { id: onboarding.adminUserId }, data: { status: "ACTIVE", activationPending: false } });
      await tx.pendingOnboarding.update({ where: { id: onboarding.id }, data: { status: "COMPLETED" } });
      await tx.onboardingAccessGrant.updateMany({ where: { pendingOnboardingId: onboarding.id, revokedAt: null, revocationReason: null }, data: { revokedAt: now, revocationReason: "COMPLETED" } });
    }
    const next = await tx.chapterModuleSubscription.aggregate({ where: { chapterId: order.chapterId, status: "ACTIVE", currentPeriodEnd: { gt: now }, module: { billingModel: "PER_MEMBER_PER_TENURE" } }, _min: { currentPeriodEnd: true } });
    await tx.chapter.update({ where: { id: order.chapterId }, data: { subscriptionRenewalDate: chapter.isReferenceChapter ? null : next._min.currentPeriodEnd, ...(snapshot.request.purchaseContext === "seat_upgrade" ? { seatCeiling: snapshot.seatCeiling } : {}) } });
    return true;
  } });
}
