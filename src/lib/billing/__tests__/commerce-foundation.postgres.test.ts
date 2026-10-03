import { randomUUID } from "node:crypto";
import { Prisma, PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { recordChapterServicePurchase } from "../service-purchase";
import { loadLegacyEntitlementClassifications } from "../legacy-entitlement-loader";
import { reconcilePendingCheckouts } from "../reconcile-checkouts";
import { quoteChapterPurchase } from "../checkout-quote";
import { settleCheckout } from "../settle-checkout";
import { reserveVoucherCapacity, VoucherCapacityConflict } from "../voucher-reservation";

const databaseUrl = process.env.K_COMMERCE_TEST_DATABASE_URL;
const describePostgres = databaseUrl ? describe : describe.skip;
const prisma = databaseUrl ? new PrismaClient({ datasources: { db: { url: databaseUrl } } }) : null;
const suffix = `kfoundation${randomUUID().replace(/-/g, "")}`;

function requirePrisma(): PrismaClient {
  if (!prisma) throw new Error("K_COMMERCE_TEST_DATABASE_URL is required for this integration suite");
  return prisma;
}

async function fixture(label: string) {
  const db = requirePrisma();
  const chapter = await db.chapter.create({ data: { name: `K ${label}`, slug: `${suffix}-${label}` } });
  const recurring = await db.module.create({ data: { key: `${suffix}-${label}-ppt`, name: "PPT", pricePerMemberPerTenure: new Prisma.Decimal("15000") } });
  const setup = await db.module.create({
    data: {
      key: `${suffix}-${label}-setup`,
      name: "PPT Setup",
      billingModel: "ONE_TIME_PER_CHAPTER",
      oneTimePricePaise: 500_000,
      voucherEligible: false,
      requiresModuleKey: recurring.key,
    },
  });
  const voucher = await db.voucher.create({ data: { code: `${suffix}-${label}`.toUpperCase(), discountValue: new Prisma.Decimal("1") } });
  const rule = await db.voucherRuleVersion.create({
    data: {
      voucherId: voucher.id,
      version: 1,
      scope: "ALL_ELIGIBLE",
      discountType: "FIXED_TOTAL",
      discountValue: new Prisma.Decimal("1"),
    },
  });
  return { db, chapter, recurring, setup, voucher, rule };
}

async function checkout(label: string, data: Awaited<ReturnType<typeof fixture>>, payload?: Prisma.InputJsonValue) {
  const referenceId = `${suffix}-${label}`;
  const quote = await data.db.checkoutQuote.create({
    data: {
      chapterId: data.chapter.id,
      customerEmail: `${label}@example.test`,
      purchaseContext: "ADDON",
      status: "ACCEPTED",
      acceptedAt: new Date("2026-10-03T00:00:00.000Z"),
      acceptedCheckoutReferenceId: referenceId,
      tenurePolicy: "FIXED_HALF_YEAR_ACTUAL_DAYS",
      immutablePayload: payload ?? { lines: [{ key: data.recurring.key, payablePaise: 100 }] },
      immutablePayloadHash: `${label}-hash`,
      catalogVersion: "catalog-v1",
      ruleVersion: "rules-v1",
      voucherRuleVersion: data.rule.id,
      preVoucherPaise: BigInt(100),
      totalPaise: BigInt(100),
      expiresAt: new Date("2026-10-04T00:00:00.000Z"),
    },
  });
  const pending = await data.db.pendingCheckout.create({
    data: {
      referenceId,
      chapterId: data.chapter.id,
      customerEmail: `${label}@example.test`,
      payload: { source: "disposable-test" },
      totalAmount: new Prisma.Decimal("1"),
      quoteId: quote.id,
    },
  });
  return { quote, pending };
}

beforeAll(async () => {
  await requirePrisma().$connect();
});

afterAll(async () => {
  await prisma?.$disconnect();
});

describePostgres("dormant commerce foundation on disposable PostgreSQL", () => {
  it("does not reuse one provider payment across checkouts or lose a pending failed attempt", async () => {
    const data = await fixture("payment-binding");
    const first = await checkout("payment-binding-a", data);
    const second = await checkout("payment-binding-b", data);
    const facts = { provider: "test-provider", environment: "sandbox", providerPaymentId: `${suffix}-binding`, providerSessionId: null, status: "failed" as const, amountPaise: 100, currency: "INR", chapterId: data.chapter.id, customerEmail: first.pending.customerEmail };
    expect(await settleCheckout({ prisma: data.db, checkoutReferenceId: first.pending.referenceId, providerFacts: facts })).toEqual({ state: "PENDING" });
    expect((await data.db.pendingCheckout.findUniqueOrThrow({ where: { referenceId: first.pending.referenceId } })).status).toBe("pending");
    expect(await settleCheckout({ prisma: data.db, checkoutReferenceId: first.pending.referenceId, providerFacts: { ...facts, status: "succeeded" } })).toEqual({ state: "COMPLETED" });
    expect(await settleCheckout({ prisma: data.db, checkoutReferenceId: second.pending.referenceId, providerFacts: { ...facts, status: "succeeded", customerEmail: second.pending.customerEmail } })).toEqual({ state: "PAID_REVIEW" });
    expect((await data.db.paymentAttempt.findFirstOrThrow({ where: { providerPaymentId: facts.providerPaymentId } })).checkoutReferenceId).toBe(first.pending.referenceId);
    expect(await settleCheckout({ prisma: data.db, checkoutReferenceId: first.pending.referenceId, providerFacts: facts })).toEqual({ state: "REPLAYED" });
    expect((await data.db.paymentAttempt.findFirstOrThrow({ where: { providerPaymentId: facts.providerPaymentId } })).status).toBe("succeeded");
    expect(await settleCheckout({ prisma: data.db, checkoutReferenceId: first.pending.referenceId, providerFacts: { ...facts, status: "succeeded", providerPaymentId: `${suffix}-other-payment` } })).toEqual({ state: "PAID_REVIEW" });
    expect((await data.db.paymentAttempt.findFirstOrThrow({ where: { providerPaymentId: `${suffix}-other-payment` } })).status).toBe("PAID_REVIEW");
    expect(await settleCheckout({ prisma: data.db, checkoutReferenceId: first.pending.referenceId, providerFacts: { ...facts, status: "succeeded", providerPaymentId: `${suffix}-foreign-payment`, amountPaise: 999 } })).toEqual({ state: "PAID_REVIEW" });
    expect(await data.db.paymentAttempt.count({ where: { providerPaymentId: `${suffix}-foreign-payment` } })).toBe(0);
  });

  it("rejects service records bound to a foreign chapter or absent quote service", async () => {
    const data = await fixture("service-binding");
    const other = await fixture("service-foreign");
    const paid = await checkout("service-binding-paid", data);
    await data.db.pendingCheckout.update({ where: { referenceId: paid.pending.referenceId }, data: { status: "completed" } });
    const input = { prisma: data.db, chapterId: other.chapter.id, moduleId: data.setup.id, checkoutReferenceId: paid.pending.referenceId, providerPaymentId: null, paidAmountPaise: 500_000, currency: "INR", paidAt: new Date() };
    await expect(recordChapterServicePurchase(input)).rejects.toThrow(/binding/);
    await expect(recordChapterServicePurchase({ ...input, chapterId: data.chapter.id })).rejects.toThrow(/quote/);
    expect(await data.db.chapterServicePurchase.count({ where: { moduleId: data.setup.id } })).toBe(0);
  });

  it("serializes one-use voucher reservations and preserves duplicate-checkout idempotency", async () => {
    const data = await fixture("reservation");
    const first = await checkout("reservation-a", data);
    const second = await checkout("reservation-b", data);
    const otherRule = await data.db.voucherRuleVersion.create({ data: { voucherId: data.voucher.id, version: 2, scope: "ALL_ELIGIBLE", discountType: "FIXED_TOTAL", discountValue: 2 } });
    const request = (value: Awaited<ReturnType<typeof checkout>>) => reserveVoucherCapacity({
      prisma: data.db,
      voucherId: data.voucher.id,
      voucherRuleVersionId: data.rule.id,
      chapterId: data.chapter.id,
      quoteId: value.quote.id,
      pendingCheckoutReferenceId: value.pending.referenceId,
      globalLimit: 1,
      perChapterLimit: 1,
      now: new Date("2026-10-03T00:00:00.000Z"),
      expiresAt: new Date("2026-10-03T00:30:00.000Z"),
    });

    await expect(reserveVoucherCapacity({ prisma: data.db, voucherId: data.voucher.id, voucherRuleVersionId: otherRule.id, chapterId: data.chapter.id, quoteId: first.quote.id, pendingCheckoutReferenceId: first.pending.referenceId, globalLimit: 1, now: new Date("2026-10-03T00:00:00Z"), expiresAt: new Date("2026-10-03T00:30:00Z") })).rejects.toThrow(/immutable quote/);
    expect(await data.db.voucherReservation.count({ where: { voucherId: data.voucher.id } })).toBe(0);
    const results = await Promise.allSettled([request(first), request(second)]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected").map((result) => (result as PromiseRejectedResult).reason)).toEqual([expect.any(VoucherCapacityConflict)]);
    const replay = await request(results[0].status === "fulfilled" ? first : second);
    expect(replay.replayed).toBe(true);
    expect(await data.db.voucherReservation.count({ where: { voucherId: data.voucher.id } })).toBe(1);
  });

  it("settles one exact paid checkout once and records a mismatched collection for review", async () => {
    const data = await fixture("settlement");
    const paid = await checkout("settlement-paid", data);
    await reserveVoucherCapacity({
      prisma: data.db,
      voucherId: data.voucher.id,
      voucherRuleVersionId: data.rule.id,
      chapterId: data.chapter.id,
      quoteId: paid.quote.id,
      pendingCheckoutReferenceId: paid.pending.referenceId,
      globalLimit: 1,
      now: new Date("2026-10-03T00:00:00.000Z"),
      expiresAt: new Date("2026-10-03T00:30:00.000Z"),
    });
    const facts = {
      provider: "test-provider",
      environment: "sandbox",
      providerPaymentId: `${suffix}-payment-settlement-1`,
      providerSessionId: null,
      status: "succeeded" as const,
      amountPaise: 100,
      currency: "INR",
      chapterId: data.chapter.id,
      customerEmail: paid.pending.customerEmail,
    };

    const results = await Promise.all([settleCheckout({ prisma: data.db, checkoutReferenceId: paid.pending.referenceId, providerFacts: facts }), settleCheckout({ prisma: data.db, checkoutReferenceId: paid.pending.referenceId, providerFacts: facts })]);
    expect(results.map((result) => result.state).sort()).toEqual(["COMPLETED", "REPLAYED"]);
    expect(await data.db.paymentAttempt.count({ where: { checkoutReferenceId: paid.pending.referenceId } })).toBe(1);
    expect(await data.db.checkoutEvent.count({ where: { checkoutReferenceId: paid.pending.referenceId, type: "SETTLED" } })).toBe(1);
    expect((await data.db.voucherReservation.findUniqueOrThrow({ where: { pendingCheckoutReferenceId: paid.pending.referenceId } })).status).toBe("REDEEMED");

    const mismatched = await checkout("settlement-review", data);
    const reviewed = await settleCheckout({
      prisma: data.db,
      checkoutReferenceId: mismatched.pending.referenceId,
      providerFacts: { ...facts, providerPaymentId: `${suffix}-payment-settlement-2`, amountPaise: 101, customerEmail: mismatched.pending.customerEmail },
    });
    expect(reviewed.state).toBe("PAID_REVIEW");
    expect((await data.db.pendingCheckout.findUniqueOrThrow({ where: { referenceId: mismatched.pending.referenceId } })).status).toBe("paid_review");
    expect(await data.db.chapterModuleSubscription.count({ where: { chapterId: data.chapter.id } })).toBe(0);
  });

  it("allows one paid one-time service record and sends a second collection to review", async () => {
    const data = await fixture("service");
    const first = await checkout("service-a", data, { lines: [{ key: data.setup.key, kind: "SETUP", payablePaise: 500_000 }] });
    const second = await checkout("service-b", data, { lines: [{ key: data.setup.key, kind: "SETUP", payablePaise: 500_000 }] });
    await data.db.pendingCheckout.updateMany({ where: { referenceId: { in: [first.pending.referenceId, second.pending.referenceId] } }, data: { status: "completed" } });
    for (const [index, paid] of [first, second].entries()) {
      await data.db.pendingCheckout.update({ where: { referenceId: paid.pending.referenceId }, data: { paymentId: `${suffix}-payment-service-${index + 1}` } });
    }
    const initial = await recordChapterServicePurchase({
      prisma: data.db,
      chapterId: data.chapter.id,
      moduleId: data.setup.id,
      checkoutReferenceId: first.pending.referenceId,
      providerPaymentId: `${suffix}-payment-service-1`,
      paidAmountPaise: 500_000,
      currency: "INR",
      paidAt: new Date("2026-10-03T00:00:00.000Z"),
    });
    expect(initial.state).toBe("RECORDED");
    const duplicate = await recordChapterServicePurchase({
      prisma: data.db,
      chapterId: data.chapter.id,
      moduleId: data.setup.id,
      checkoutReferenceId: second.pending.referenceId,
      providerPaymentId: `${suffix}-payment-service-2`,
      paidAmountPaise: 500_000,
      currency: "INR",
      paidAt: new Date("2026-10-03T00:00:00.000Z"),
    });
    expect(duplicate.state).toBe("PAID_REVIEW");
    expect(await data.db.chapterServicePurchase.count({ where: { chapterId: data.chapter.id, moduleId: data.setup.id } })).toBe(1);
    expect((await data.db.checkoutEvent.findUniqueOrThrow({ where: { id: duplicate.eventId } })).type).toBe("PAID_REVIEW");
  });

  it("classifies a durable historical payment without fabricating or stripping legacy access", async () => {
    const data = await fixture("legacy-paid");
    const paid = await data.db.chapterModuleSubscription.create({
      data: {
        chapterId: data.chapter.id,
        moduleId: data.recurring.id,
        status: "ACTIVE",
        currentPeriodStart: new Date("2026-10-01T00:00:00.000Z"),
        currentPeriodEnd: new Date("2027-04-01T00:00:00.000Z"),
        payments: { create: { amount: new Prisma.Decimal("15000"), currency: "INR", gatewayPaymentId: `${suffix}-legacy-payment-1`, status: "SUCCESS" } },
      },
    });
    const classifications = await loadLegacyEntitlementClassifications({
      prisma: data.db,
      now: new Date("2026-10-03T00:00:00.000Z"),
      graceDays: 2,
    });

    expect(classifications.find((value) => value.subscriptionId === paid.id)).toMatchObject({
      state: "ACTIVE",
      provenance: "PAYMENT",
      decision: "CLASSIFIED",
    });
  });

  it("reconciles a persisted pending checkout through an injected verifier without provider I/O", async () => {
    const data = await fixture("reconcile");
    const pending = await checkout("reconcile-pending", data);
    const results = await reconcilePendingCheckouts({
      prisma: data.db,
      referenceIds: [pending.pending.referenceId],
      inspect: async () => ({
        providerFacts: {
          provider: "test-provider",
          environment: "sandbox",
          providerPaymentId: `${suffix}-payment-reconcile-1`,
          providerSessionId: null,
          status: "succeeded",
          amountPaise: 100,
          currency: "INR",
          chapterId: data.chapter.id,
          customerEmail: pending.pending.customerEmail,
        },
      }),
    });

    expect(results).toEqual([{ checkoutReferenceId: pending.pending.referenceId, state: "COMPLETED" }]);
    expect((await data.db.pendingCheckout.findUniqueOrThrow({ where: { referenceId: pending.pending.referenceId } })).status).toBe("completed");
  });

  it("persists a server-derived immutable preview quote without reserving voucher capacity", async () => {
    const data = await fixture("quote");
    const actor = await data.db.user.create({
      data: {
        email: `${suffix}-quote@example.test`,
        passwordHash: "fixture-only",
        role: "CHAPTER_ADMIN",
        chapterId: data.chapter.id,
        firstName: "Quote",
        lastName: "Actor",
      },
    });
    const quote = await quoteChapterPurchase({
      prisma: data.db,
      actorUserId: actor.id,
      customerEmail: actor.email,
      chapterId: data.chapter.id,
      customerId: actor.id,
      purchaseContext: "addon",
      catalogVersion: "catalog-v1",
      ruleVersion: "rules-v1",
      now: new Date("2026-10-03T00:00:00.000Z"),
      recurringLines: [{ key: data.recurring.key, name: data.recurring.name, fullTenurePaise: 1_500_000 }],
    });

    expect(quote.totalPaise).toBe(1_483_516);
    expect(quote.status).toBe("QUOTED");
    expect(await data.db.voucherReservation.count({ where: { quoteId: quote.id } })).toBe(0);
    expect((await data.db.checkoutQuote.findUniqueOrThrow({ where: { id: quote.id } })).immutablePayloadHash).toBe(quote.immutablePayloadHash);
  });
});
