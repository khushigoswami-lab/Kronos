import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { createPurchaseQuote, acceptPurchaseQuote, settlePurchase } from "../purchase-service";
import { saveVoucherRule } from "../voucher-rule-snapshot";
import { createOnboardingCapability } from "../onboarding-capability";
import { createOnboardingAccessGrant } from "../onboarding-access-grant";

const url = process.env.K_COMMERCE_TEST_DATABASE_URL;
const db = new PrismaClient(url ? { datasources: { db: { url } } } : undefined);
const suite = url ? describe : describe.skip;
const now = new Date("2026-11-01T06:00:00Z");
afterAll(() => db.$disconnect());
async function fixture() {
  const id = randomUUID();
  const chapter = await db.chapter.create({ data: { name: "L fixture", slug: `l-${id}`, seatCeiling: 1 } });
  const user = await db.user.create({ data: { email: `${id}@example.test`, passwordHash: "fixture", firstName: "L", lastName: "Fixture", role: "CHAPTER_ADMIN", chapterId: chapter.id } });
  const catalogModule = await db.module.create({ data: { key: `l-${id}`, name: "Module", pricePerMemberPerTenure: "15000" } });
  const actor = { chapterId: chapter.id, customerEmail: user.email, actorUserId: user.id };
  return { chapter, user, module: catalogModule, actor };
}
suite("atomic purchase service", () => {
  it("counts historical redemptions together with outstanding reservations", async () => {
    const a = await fixture(); const b = await fixture();
    const voucher = await saveVoucherRule(db, null, { code: `L${randomUUID().replace(/-/g, "").slice(0, 20)}`, discountType: "FIXED_TOTAL", discountValue: 1, maxUses: 2, maxUsesPerChapter: null, scope: "ALL_ELIGIBLE" }, a.user.id);
    await db.voucher.update({ where: { id: voucher.id }, data: { usedCount: 1 } });
    const qa = await createPurchaseQuote(db, a.actor, { moduleKeys: [a.module.key], purchaseContext: "addon", voucherCode: voucher.code }, now);
    const qb = await createPurchaseQuote(db, b.actor, { moduleKeys: [b.module.key], purchaseContext: "addon", voucherCode: voucher.code }, now);
    await acceptPurchaseQuote(db, a.actor, { quoteId: qa.id, idempotencyKey: randomUUID() }, now);
    await expect(acceptPurchaseQuote(db, b.actor, { quoteId: qb.id, idempotencyKey: randomUUID() }, now)).rejects.toMatchObject({ status: 409 });
  });
  it("serializes the last voucher use across chapters and retains accepted rule allocations after edits", async () => {
    const a = await fixture(); const b = await fixture();
    const voucher = await saveVoucherRule(db, null, { code: `L${randomUUID().replace(/-/g, "").slice(0, 20)}`, discountType: "FIXED_TOTAL", discountValue: 1, maxUses: 1, maxUsesPerChapter: null, scope: "ALL_ELIGIBLE" }, a.user.id);
    const qa = await createPurchaseQuote(db, a.actor, { moduleKeys: [a.module.key], purchaseContext: "addon", voucherCode: voucher.code }, now);
    const qb = await createPurchaseQuote(db, b.actor, { moduleKeys: [b.module.key], purchaseContext: "addon", voucherCode: voucher.code }, now);
    const orders = await Promise.allSettled([acceptPurchaseQuote(db, a.actor, { quoteId: qa.id, idempotencyKey: randomUUID() }, now), acceptPurchaseQuote(db, b.actor, { quoteId: qb.id, idempotencyKey: randomUUID() }, now)]);
    expect(orders.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(await db.voucherReservation.count({ where: { voucherId: voucher.id } })).toBe(1);
    await saveVoucherRule(db, voucher.id, { discountValue: 10 }, a.user.id);
    const order = orders.find(r => r.status === "fulfilled")! as PromiseFulfilledResult<Awaited<ReturnType<typeof acceptPurchaseQuote>>>;
    const f = order.value.chapterId === a.chapter.id ? a : b;
    expect(Number(order.value.totalAmount)).toBe(1);
    expect(await settlePurchase(db, order.value.referenceId, { provider: "fixture", environment: "sandbox", providerPaymentId: randomUUID(), providerSessionId: null, status: "succeeded", amountPaise: 100, currency: "INR", chapterId: f.chapter.id, customerEmail: f.user.email, processedAt: now }, now)).toEqual({ state: "COMPLETED" });
    expect((await db.voucher.findUniqueOrThrow({ where: { id: voucher.id } })).usedCount).toBe(1);
  });
  it("excludes setup from vouchers and records one requested service under concurrent collection", async () => {
    const f = await fixture();
    const setup = await db.module.create({ data: { key: `setup-${randomUUID()}`, name: "Setup", billingModel: "ONE_TIME_PER_CHAPTER", oneTimePricePaise: 500000, voucherEligible: false, requiresModuleKey: f.module.key } });
    const voucher = await saveVoucherRule(db, null, { code: `L${randomUUID().replace(/-/g, "").slice(0, 20)}`, discountType: "FIXED_TOTAL", discountValue: 1, scope: "ALL_ELIGIBLE" }, f.user.id);
    const combined = await createPurchaseQuote(db, f.actor, { moduleKeys: [f.module.key, setup.key], purchaseContext: "addon", voucherCode: voucher.code }, now);
    expect(combined.totalPaise).toBe(500100);
    expect(combined.lines.find(l => l.key === setup.key)).toMatchObject({ payablePaise: 500000, discountPaise: 0 });
    await db.chapterModuleSubscription.create({ data: { chapterId: f.chapter.id, moduleId: f.module.id, currentPeriodStart: new Date("2026-10-01"), currentPeriodEnd: new Date("2027-04-01") } });
    const qa = await createPurchaseQuote(db, f.actor, { moduleKeys: [setup.key], purchaseContext: "addon" }, now);
    const qb = await createPurchaseQuote(db, f.actor, { moduleKeys: [setup.key], purchaseContext: "addon" }, now);
    expect(qa.totalPaise).toBe(500000); expect(qa.lines[0].endExclusiveDate).toBeNull();
    const oa = await acceptPurchaseQuote(db, f.actor, { quoteId: qa.id, idempotencyKey: randomUUID() }, now);
    const ob = await acceptPurchaseQuote(db, f.actor, { quoteId: qb.id, idempotencyKey: randomUUID() }, now);
    const facts = { provider: "fixture", environment: "sandbox", providerSessionId: null, status: "succeeded" as const, amountPaise: 500000, currency: "INR", chapterId: f.chapter.id, customerEmail: f.user.email, processedAt: now };
    const results = await Promise.all([settlePurchase(db, oa.referenceId, { ...facts, providerPaymentId: randomUUID() }, now), settlePurchase(db, ob.referenceId, { ...facts, providerPaymentId: randomUUID() }, now)]);
    expect(results.map(r => r.state).sort()).toEqual(["COMPLETED", "PAID_REVIEW"]);
    const service = await db.chapterServicePurchase.findMany({ where: { chapterId: f.chapter.id }, include: { fulfillmentAudits: true } });
    expect(service).toHaveLength(1); expect(service[0].fulfillmentStatus).toBe("REQUESTED"); expect(service[0].fulfillmentAudits).toHaveLength(1); expect(service[0].paidAt).toEqual(now);
    expect(await db.chapterModuleSubscription.count({ where: { moduleId: setup.id } })).toBe(0);
  });
  it("cannot reactivate an explicitly revoked initial administrator after collection", async () => {
    const f = await fixture();
    await db.user.update({ where: { id: f.user.id }, data: { status: "INACTIVE", activationPending: true } });
    const capability = createOnboardingCapability({ id: randomUUID(), chapterId: f.chapter.id, customerEmail: f.user.email, acceptedPlanHash: "a".repeat(64), purpose: "INITIAL_PURCHASE", now });
    await db.pendingOnboarding.create({ data: { ...capability.record, adminUserId: f.user.id } });
    const actor = { chapterId: f.chapter.id, customerEmail: f.user.email, pendingOnboardingId: capability.record.id, capabilityHash: capability.record.capabilityHash };
    const q = await createPurchaseQuote(db, actor, { moduleKeys: [f.module.key], purchaseContext: "signup" }, now);
    const order = await acceptPurchaseQuote(db, actor, { quoteId: q.id, idempotencyKey: randomUUID() }, now);
    await db.user.update({ where: { id: f.user.id }, data: { activationPending: false } });
    expect(await settlePurchase(db, order.referenceId, { provider: "fixture", environment: "sandbox", providerPaymentId: randomUUID(), providerSessionId: null, status: "succeeded", amountPaise: q.totalPaise, currency: "INR", chapterId: f.chapter.id, customerEmail: f.user.email, processedAt: now }, now)).toEqual({ state: "PAID_REVIEW" });
    expect((await db.user.findUniqueOrThrow({ where: { id: f.user.id } })).status).toBe("INACTIVE");
    expect(await db.chapterModuleSubscription.count({ where: { chapterId: f.chapter.id } })).toBe(0);
  });
  it("locks a paired alternate grant before quoting and revokes it as completed with the initial purchase", async () => {
    const f = await fixture();
    const at = new Date();
    await db.user.update({ where: { id: f.user.id }, data: { status: "INACTIVE", activationPending: true } });
    const capability = createOnboardingCapability({ id: randomUUID(), chapterId: f.chapter.id, customerEmail: f.user.email, acceptedPlanHash: "b".repeat(64), purpose: "INITIAL_PURCHASE", now: at });
    const pending = await db.pendingOnboarding.create({ data: { ...capability.record, adminUserId: f.user.id } });
    const issued = createOnboardingAccessGrant({ pendingOnboardingId: pending.id, userId: f.user.id, pendingExpiresAt: pending.expiresAt, now: at });
    const grant = await db.onboardingAccessGrant.create({ data: issued.record });
    const actor = { chapterId: f.chapter.id, customerEmail: f.user.email, pendingOnboardingId: pending.id, capabilityHash: pending.capabilityHash, onboardingAccessGrantId: grant.id, onboardingAccessGrantHash: grant.capabilityHash };
    await expect(createPurchaseQuote(db, { ...actor, onboardingAccessGrantHash: "0".repeat(64) }, { moduleKeys: [f.module.key], purchaseContext: "signup" }, at)).rejects.toMatchObject({ status: 403 });
    const quote = await createPurchaseQuote(db, actor, { moduleKeys: [f.module.key], purchaseContext: "signup" }, at);
    const input = { quoteId: quote.id, idempotencyKey: randomUUID() };
    const order = await acceptPurchaseQuote(db, actor, input, at);
    const settledAt = new Date();
    expect(await settlePurchase(db, order.referenceId, { provider: "fixture", environment: "sandbox", providerPaymentId: randomUUID(), providerSessionId: null, status: "succeeded", amountPaise: quote.totalPaise, currency: "INR", chapterId: f.chapter.id, customerEmail: f.user.email, processedAt: settledAt }, settledAt)).toEqual({ state: "COMPLETED" });
    expect(await db.onboardingAccessGrant.findUniqueOrThrow({ where: { id: grant.id } })).toMatchObject({ revokedAt: settledAt, revocationReason: "COMPLETED" });
    await expect(acceptPurchaseQuote(db, actor, input, settledAt)).resolves.toMatchObject({ referenceId: order.referenceId });
  });
  it("rejects an explicitly revoked alternate grant when replaying an already accepted quote", async () => {
    const f = await fixture();
    const at = new Date();
    await db.user.update({ where: { id: f.user.id }, data: { status: "INACTIVE", activationPending: true } });
    const capability = createOnboardingCapability({ id: randomUUID(), chapterId: f.chapter.id, customerEmail: f.user.email, acceptedPlanHash: "c".repeat(64), purpose: "INITIAL_PURCHASE", now: at });
    const pending = await db.pendingOnboarding.create({ data: { ...capability.record, adminUserId: f.user.id } });
    const issued = createOnboardingAccessGrant({ pendingOnboardingId: pending.id, userId: f.user.id, pendingExpiresAt: pending.expiresAt, now: at });
    const grant = await db.onboardingAccessGrant.create({ data: issued.record });
    const actor = { chapterId: f.chapter.id, customerEmail: f.user.email, pendingOnboardingId: pending.id, capabilityHash: pending.capabilityHash, onboardingAccessGrantId: grant.id, onboardingAccessGrantHash: grant.capabilityHash };
    const quote = await createPurchaseQuote(db, actor, { moduleKeys: [f.module.key], purchaseContext: "signup" }, at);
    const input = { quoteId: quote.id, idempotencyKey: randomUUID() };
    await acceptPurchaseQuote(db, actor, input, at);
    await db.onboardingAccessGrant.update({ where: { id: grant.id }, data: { revokedAt: new Date(), revocationReason: "EXPLICIT" } });

    await expect(acceptPurchaseQuote(db, actor, input, at)).rejects.toMatchObject({ status: 403 });
  });
  it("quotes actual days, reserves nothing and rejects stale/foreign/client overrides", async () => {
    const f = await fixture();
    const quote = await createPurchaseQuote(db, f.actor, { moduleKeys: [f.module.key], purchaseContext: "addon" }, now);
    expect(quote.totalPaise).toBe(1_244_505);
    expect(await db.pendingCheckout.count({ where: { quoteId: quote.id } })).toBe(0);
    expect(await db.voucherReservation.count({ where: { quoteId: quote.id } })).toBe(0);
    await expect(acceptPurchaseQuote(db, { ...f.actor, chapterId: randomUUID() }, { quoteId: quote.id, idempotencyKey: randomUUID() }, now)).rejects.toMatchObject({ status: 404 });
    await expect(acceptPurchaseQuote(db, f.actor, { quoteId: quote.id, idempotencyKey: randomUUID() }, new Date(now.getTime() + 31 * 60_000))).rejects.toMatchObject({ status: 409 });
    await expect(createPurchaseQuote(db, f.actor, { moduleKeys: [f.module.key], purchaseContext: "addon", totalAmount: 0 }, now)).rejects.toMatchObject({ status: 400 });
  });
  it("accepts once and atomically grants a server zero quote without touching unrelated paid periods", async () => {
    const f = await fixture();
    await db.module.update({ where: { id: f.module.id }, data: { pricePerMemberPerTenure: 0 } });
    const other = await db.module.create({ data: { key: `other-${randomUUID()}`, name: "Existing" } });
    const old = await db.chapterModuleSubscription.create({ data: { chapterId: f.chapter.id, moduleId: other.id, currentPeriodStart: new Date("2026-07-20"), currentPeriodEnd: new Date("2027-01-20") } });
    const quote = await createPurchaseQuote(db, f.actor, { moduleKeys: [f.module.key], purchaseContext: "addon" }, now);
    const input = { quoteId: quote.id, idempotencyKey: randomUUID() };
    const orders = await Promise.all([acceptPurchaseQuote(db, f.actor, input, now), acceptPurchaseQuote(db, f.actor, input, now)]);
    expect(orders[0].referenceId).toBe(orders[1].referenceId);
    const results = await Promise.all([settlePurchase(db, orders[0].referenceId, undefined, now), settlePurchase(db, orders[0].referenceId, undefined, now)]);
    expect(results.map(r => r.state).sort()).toEqual(["COMPLETED", "REPLAYED"]);
    expect(await db.subscriptionEntitlementAudit.count({ where: { sourceReference: orders[0].referenceId } })).toBe(1);
    expect((await db.chapterModuleSubscription.findUniqueOrThrow({ where: { id: old.id } })).currentPeriodEnd).toEqual(old.currentPeriodEnd);
    expect(await db.subscriptionPayment.count({ where: { subscription: { chapterId: f.chapter.id, moduleId: f.module.id } } })).toBe(1);
  });
  it("renews an existing canonical period into the next tenure and preserves historical paid time", async () => {
    const f = await fixture();
    const end = new Date("2027-03-31T18:30:00Z");
    await db.chapterModuleSubscription.create({ data: { chapterId: f.chapter.id, moduleId: f.module.id, currentPeriodStart: new Date("2026-09-30T18:30:00Z"), currentPeriodEnd: end } });
    const quote = await createPurchaseQuote(db, f.actor, { moduleKeys: [f.module.key], purchaseContext: "renewal" }, now);
    expect(quote.totalPaise).toBe(1_500_000);
    expect(quote.lines[0]).toMatchObject({ effectiveStart: end.toISOString(), endExclusiveDate: "2027-10-01" });
  });
});
