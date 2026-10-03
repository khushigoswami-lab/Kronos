import type { Prisma, PrismaClient, PendingCheckout, CheckoutQuote } from "@prisma/client";

type Transaction = Prisma.TransactionClient;

export type VerifiedProviderFacts = {
  provider: string;
  environment: string;
  providerPaymentId: string;
  providerSessionId: string | null;
  status: "succeeded" | "failed" | "in_progress" | "unknown";
  amountPaise: number;
  currency: string;
  chapterId: string;
  customerEmail: string;
  processedAt?: Date;
};

export type SettleCheckoutInput = {
  prisma: PrismaClient;
  checkoutReferenceId: string;
  providerFacts?: VerifiedProviderFacts;
  verifiedZero?: boolean;
  /** Runs under the snapshot lock before payment or entitlement side effects. */
  validateQuote?: (quote: CheckoutQuote) => void;
  /** L installs the atomic provisioning transition; false means collected review. */
  fulfill?: (tx: Transaction, checkout: PendingCheckout & { quote: CheckoutQuote }) => Promise<boolean>;
};

export type SettlementResult = {
  state: "COMPLETED" | "REPLAYED" | "PENDING" | "PAID_REVIEW";
};

function safeFacts(facts: VerifiedProviderFacts) {
  return {
    provider: facts.provider,
    environment: facts.environment,
    providerPaymentId: facts.providerPaymentId,
    providerSessionId: facts.providerSessionId,
    status: facts.status,
    amountPaise: facts.amountPaise,
    currency: facts.currency,
    chapterId: facts.chapterId,
    customerEmail: facts.customerEmail.toLowerCase(),
    ...(facts.processedAt ? { processedAt: facts.processedAt.toISOString() } : {}),
  };
}

async function lockCheckout(tx: Transaction, checkoutReferenceId: string): Promise<void> {
  const rows = await tx.$queryRaw<{ referenceId: string }[]>`
    SELECT "referenceId" FROM "PendingCheckout" WHERE "referenceId" = ${checkoutReferenceId} FOR UPDATE
  `;
  if (rows.length !== 1) throw new TypeError("checkout does not exist");
}

function matchingFacts(input: VerifiedProviderFacts, checkout: { chapterId: string; customerEmail: string; currency: string; paymentsSessionId: string | null; paymentId: string | null }, expectedPaise: bigint): boolean {
  return Number.isSafeInteger(input.amountPaise)
    && input.amountPaise === Number(expectedPaise)
    && input.currency === checkout.currency
    && input.chapterId === checkout.chapterId
    && input.customerEmail.trim().toLowerCase() === checkout.customerEmail.trim().toLowerCase()
    && (!checkout.paymentsSessionId || input.providerSessionId === checkout.paymentsSessionId)
    && (!checkout.paymentId || input.providerPaymentId === checkout.paymentId);
}

async function recordAttempt(tx: Transaction, checkoutReferenceId: string, facts: VerifiedProviderFacts, status: string): Promise<boolean> {
  if (!facts.provider.trim() || !facts.environment.trim() || !facts.providerPaymentId.trim() || !Number.isSafeInteger(facts.amountPaise) || facts.amountPaise < 0) throw new TypeError("invalid verified provider facts");
  // Serialize the provider identity across different checkout row locks as well.
  const identity = JSON.stringify([facts.provider, facts.environment, facts.providerPaymentId]);
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${identity}, 0))::text`;
  const existing = await tx.paymentAttempt.findUnique({ where: { provider_environment_providerPaymentId: { provider: facts.provider, environment: facts.environment, providerPaymentId: facts.providerPaymentId } } });
  if (existing && existing.checkoutReferenceId !== checkoutReferenceId) return false;
  // A late failed delivery cannot erase the verified collection evidence.
  const previousFacts = existing?.sanitizedProviderFacts;
  if (existing?.status === "succeeded" || (existing?.status === "PAID_REVIEW" && previousFacts && typeof previousFacts === "object" && !Array.isArray(previousFacts) && previousFacts.status === "succeeded")) return true;
  await tx.paymentAttempt.upsert({
    where: {
      provider_environment_providerPaymentId: {
        provider: facts.provider,
        environment: facts.environment,
        providerPaymentId: facts.providerPaymentId,
      },
    },
    create: {
      checkoutReferenceId,
      provider: facts.provider,
      environment: facts.environment,
      providerPaymentId: facts.providerPaymentId,
      providerSessionId: facts.providerSessionId,
      status,
      amountPaise: BigInt(facts.amountPaise),
      currency: facts.currency,
      verifiedAt: new Date(),
      sanitizedProviderFacts: safeFacts(facts),
    },
    update: { status, verifiedAt: new Date(), sanitizedProviderFacts: safeFacts(facts) },
  });
  return true;
}

/**
 * Shared durable settlement transition. It trusts only already-verified provider
 * facts or an explicitly server-owned zero quote; routes/provider adapters remain
 * in L. This dormant foundation deliberately creates no subscription or user grant.
 */
export async function settleCheckout(input: SettleCheckoutInput): Promise<SettlementResult> {
  return input.prisma.$transaction(async (tx) => {
    await lockCheckout(tx, input.checkoutReferenceId);
    const checkout = await tx.pendingCheckout.findUniqueOrThrow({
      where: { referenceId: input.checkoutReferenceId },
      include: { quote: true },
    });

    if (!checkout.quote || checkout.quote.status !== "ACCEPTED" || checkout.quote.acceptedCheckoutReferenceId !== checkout.referenceId) {
      throw new TypeError("checkout does not have an accepted immutable quote");
    }
    await tx.$queryRaw`SELECT "id" FROM "CheckoutQuote" WHERE "id" = ${checkout.quote.id} FOR SHARE`;
    checkout.quote = await tx.checkoutQuote.findUniqueOrThrow({ where: { id: checkout.quote.id } });
    if (checkout.quote.status !== "ACCEPTED" || checkout.quote.acceptedCheckoutReferenceId !== checkout.referenceId) throw new TypeError("accepted quote binding changed");
    input.validateQuote?.(checkout.quote);

    const facts = input.providerFacts;
    // Automatic observations can add evidence, never release a collected-conflict hold.
    // A future operator resolution requires its own reviewed, audited transition.
    if (checkout.status === "paid_review") {
      const attemptRecorded = facts && matchingFacts(facts, { ...checkout, paymentId: null }, checkout.quote.totalPaise)
        ? await recordAttempt(tx, checkout.referenceId, facts, "PAID_REVIEW") : false;
      await tx.checkoutEvent.create({ data: { checkoutReferenceId: checkout.referenceId, type: "PAID_REVIEW", details: { reason: "operator_resolution_required", ...(facts ? { ...safeFacts(facts), attemptRecorded } : { verifiedZeroAttempt: input.verifiedZero === true }) } } });
      return { state: "PAID_REVIEW" };
    }
    if (facts && !matchingFacts(facts, { ...checkout, paymentId: null }, checkout.quote.totalPaise)) {
      await tx.checkoutEvent.create({ data: { checkoutReferenceId: checkout.referenceId, type: "PAID_REVIEW", details: { reason: "unbound_provider_observation", ...safeFacts(facts) } } });
      if (checkout.status !== "completed") await tx.pendingCheckout.update({ where: { referenceId: checkout.referenceId }, data: { status: "paid_review" } });
      return { state: "PAID_REVIEW" };
    }
    if (facts?.status === "succeeded" && checkout.status === "completed" && checkout.paymentId !== facts.providerPaymentId) {
      await recordAttempt(tx, checkout.referenceId, facts, "PAID_REVIEW");
      await tx.checkoutEvent.create({ data: { checkoutReferenceId: checkout.referenceId, type: "PAID_REVIEW", details: { reason: "different_collection_after_settlement", ...safeFacts(facts) } } });
      return { state: "PAID_REVIEW" };
    }
    if (facts && !await recordAttempt(tx, checkout.referenceId, facts, facts.status)) {
      await tx.checkoutEvent.create({ data: { checkoutReferenceId: checkout.referenceId, type: "PAID_REVIEW", details: { reason: "payment_bound_to_another_checkout" } } });
      if (checkout.status !== "completed") await tx.pendingCheckout.update({ where: { referenceId: checkout.referenceId }, data: { status: "paid_review" } });
      return { state: "PAID_REVIEW" };
    }
    if (checkout.status === "completed") {
      if (facts?.status === "succeeded" && !matchingFacts(facts, checkout, checkout.quote.totalPaise)) {
        await tx.checkoutEvent.create({ data: { checkoutReferenceId: checkout.referenceId, type: "PAID_REVIEW", details: { reason: "different_collection_after_settlement", ...safeFacts(facts) } } });
        return { state: "PAID_REVIEW" };
      }
      return { state: "REPLAYED" };
    }
    if (!facts && !input.verifiedZero) return { state: "PENDING" };
    if (facts && facts.status !== "succeeded") return { state: "PENDING" };
    const isVerifiedZero = !facts && input.verifiedZero === true && checkout.quote.totalPaise === BigInt(0);
    const validProviderSuccess = facts?.status === "succeeded" && matchingFacts(facts, checkout, checkout.quote.totalPaise);
    if (!isVerifiedZero && !validProviderSuccess) {
      if (facts) await recordAttempt(tx, checkout.referenceId, facts, "PAID_REVIEW");
      await tx.pendingCheckout.update({ where: { referenceId: checkout.referenceId }, data: { status: "paid_review" } });
      await tx.checkoutEvent.create({ data: { checkoutReferenceId: checkout.referenceId, type: "PAID_REVIEW", details: facts ? safeFacts(facts) : { reason: "unverified_zero" } } });
      return { state: "PAID_REVIEW" };
    }

    if (facts) await recordAttempt(tx, checkout.referenceId, facts, "succeeded");
    if (input.fulfill && !await input.fulfill(tx, { ...checkout, quote: checkout.quote })) {
      if (facts) await tx.paymentAttempt.updateMany({ where: { checkoutReferenceId: checkout.referenceId, provider: facts.provider, environment: facts.environment, providerPaymentId: facts.providerPaymentId }, data: { status: "PAID_REVIEW" } });
      await tx.pendingCheckout.update({ where: { referenceId: checkout.referenceId }, data: { status: "paid_review" } });
      await tx.checkoutEvent.create({ data: { checkoutReferenceId: checkout.referenceId, type: "PAID_REVIEW", details: { reason: "purchase_no_longer_eligible" } } });
      return { state: "PAID_REVIEW" };
    }
    await tx.voucherReservation.updateMany({
      where: { pendingCheckoutReferenceId: checkout.referenceId, status: "RESERVED" },
      data: { status: "REDEEMED", redeemedAt: new Date() },
    });
    await tx.pendingCheckout.update({
      where: { referenceId: checkout.referenceId },
      data: { status: "completed", ...(facts ? { paymentId: facts.providerPaymentId } : {}) },
    });
    await tx.checkoutEvent.create({
      data: { checkoutReferenceId: checkout.referenceId, type: "SETTLED", details: facts ? safeFacts(facts) : { verifiedZero: true } },
    });
    return { state: "COMPLETED" };
  });
}
