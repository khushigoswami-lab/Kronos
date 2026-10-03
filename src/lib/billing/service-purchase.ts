import type { Prisma, PrismaClient } from "@prisma/client";

type Transaction = Prisma.TransactionClient;

export type RecordChapterServicePurchaseInput = {
  prisma: PrismaClient;
  chapterId: string;
  moduleId: string;
  checkoutReferenceId: string;
  providerPaymentId: string | null;
  paidAmountPaise: number;
  currency: string;
  paidAt: Date;
};

export type ServicePurchaseResult = {
  state: "RECORDED" | "REPLAYED" | "PAID_REVIEW";
  purchaseId?: string;
  eventId?: string;
};

async function lockChapter(tx: Transaction, chapterId: string): Promise<void> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR UPDATE
  `;
  if (rows.length !== 1) throw new TypeError("chapter does not exist");
}

/**
 * Records a settled one-time service once. Fulfillment remains REQUESTED and is
 * separately audited; this function cannot mark delivery complete.
 */
export async function recordChapterServicePurchase(input: RecordChapterServicePurchaseInput): Promise<ServicePurchaseResult> {
  if (!Number.isSafeInteger(input.paidAmountPaise) || input.paidAmountPaise < 0) throw new TypeError("paidAmountPaise must be non-negative integer paise");
  return input.prisma.$transaction(async (tx) => {
    await lockChapter(tx, input.chapterId);
    const serviceModule = await tx.module.findUniqueOrThrow({ where: { id: input.moduleId }, select: { billingModel: true, key: true } });
    if (serviceModule.billingModel !== "ONE_TIME_PER_CHAPTER") throw new TypeError("module is not a one-time chapter service");
    const checkout = await tx.pendingCheckout.findUniqueOrThrow({ where: { referenceId: input.checkoutReferenceId }, include: { quote: true } });
    if (checkout.status !== "completed") throw new TypeError("service purchase requires a completed checkout");
    if (checkout.chapterId !== input.chapterId || checkout.currency !== input.currency || checkout.paymentId !== input.providerPaymentId) throw new TypeError("service checkout binding mismatch");
    const payload = checkout.quote?.immutablePayload as { lines?: { key: string; kind: string; payablePaise: number }[] } | undefined;
    const line = payload?.lines?.find((value) => value.key === serviceModule.key && value.kind === "SETUP");
    if (!line || line.payablePaise !== input.paidAmountPaise) throw new TypeError("service amount is not bound to accepted quote");

    const existing = await tx.chapterServicePurchase.findUnique({ where: { chapterId_moduleId: { chapterId: input.chapterId, moduleId: input.moduleId } } });
    if (existing) {
      if (existing.checkoutReferenceId === input.checkoutReferenceId) return { state: "REPLAYED", purchaseId: existing.id };
      const event = await tx.checkoutEvent.create({
        data: {
          checkoutReferenceId: input.checkoutReferenceId,
          type: "PAID_REVIEW",
          details: { reason: "one_time_service_already_purchased", servicePurchaseId: existing.id },
        },
      });
      await tx.pendingCheckout.update({ where: { referenceId: input.checkoutReferenceId }, data: { status: "paid_review" } });
      return { state: "PAID_REVIEW", eventId: event.id };
    }

    const purchase = await tx.chapterServicePurchase.create({
      data: {
        chapterId: input.chapterId,
        moduleId: input.moduleId,
        checkoutReferenceId: input.checkoutReferenceId,
        providerPaymentId: input.providerPaymentId,
        paidAmountPaise: BigInt(input.paidAmountPaise),
        currency: input.currency,
        paidAt: input.paidAt,
      },
    });
    await tx.chapterServiceFulfillmentAudit.create({
      data: { servicePurchaseId: purchase.id, status: "REQUESTED", note: "Paid service awaiting delivery evidence" },
    });
    return { state: "RECORDED", purchaseId: purchase.id };
  });
}
