import type { PrismaClient } from "@prisma/client";
import { settleCheckout, type SettlementResult, type VerifiedProviderFacts } from "./settle-checkout";

export type PendingCheckoutInspection = {
  referenceId: string;
  chapterId: string;
  customerEmail: string;
  paymentsSessionId: string | null;
};

export type ReconcilePendingCheckoutsInput = {
  prisma: PrismaClient;
  /** A later provider adapter supplies verified facts; this foundation performs no network I/O. */
  inspect: (checkout: PendingCheckoutInspection) => Promise<{ providerFacts?: VerifiedProviderFacts; verifiedZero?: boolean } | undefined>;
  referenceIds?: string[];
  limit?: number;
};

export type ReconcileCheckoutResult = { checkoutReferenceId: string } & SettlementResult;

/** Replays durable pending checkout records through the same settlement transition used by redirects and webhooks. */
export async function reconcilePendingCheckouts(input: ReconcilePendingCheckoutsInput): Promise<ReconcileCheckoutResult[]> {
  const limit = input.limit ?? 100;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1_000) throw new TypeError("limit must be between 1 and 1000");
  const checkouts = await input.prisma.pendingCheckout.findMany({
    where: {
      status: { in: ["pending", "processing"] },
      ...(input.referenceIds ? { referenceId: { in: input.referenceIds } } : {}),
    },
    select: { referenceId: true, chapterId: true, customerEmail: true, paymentsSessionId: true },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  const results: ReconcileCheckoutResult[] = [];
  for (const checkout of checkouts) {
    const inspection = await input.inspect(checkout);
    const settlement = inspection
      ? await settleCheckout({ prisma: input.prisma, checkoutReferenceId: checkout.referenceId, ...inspection })
      : { state: "PENDING" as const };
    results.push({ checkoutReferenceId: checkout.referenceId, ...settlement });
  }
  return results;
}
