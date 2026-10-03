import type { PrismaClient } from "@prisma/client";
import { classifyLegacyEntitlements, type LegacyEntitlementClassification } from "./legacy-entitlements";

export type LoadLegacyEntitlementClassificationsInput = {
  prisma: PrismaClient;
  now: Date;
  graceDays: number;
  /** Explicit configured reference keys; no implicit all-module reference grant. */
  referenceModuleKeysByChapter?: Readonly<Record<string, readonly string[]>>;
};

const VERIFIED_PAYMENT_STATUSES = new Set(["SUCCESS", "SUCCEEDED", "PAID", "COMPLETED"]);

/**
 * Reads existing subscription/payment facts for the dry-run classifier. It emits
 * no payment payloads and never changes entitlement, subscription, or audit rows.
 */
export async function loadLegacyEntitlementClassifications(
  input: LoadLegacyEntitlementClassificationsInput,
): Promise<LegacyEntitlementClassification[]> {
  const subscriptions = await input.prisma.chapterModuleSubscription.findMany({
    select: {
      id: true,
      chapterId: true,
      moduleId: true,
      status: true,
      currentPeriodStart: true,
      currentPeriodEnd: true,
      module: { select: { key: true } },
      chapter: { select: { isReferenceChapter: true } },
      payments: { select: { status: true } },
    },
  });

  return classifyLegacyEntitlements({
    now: input.now,
    graceDays: input.graceDays,
    records: subscriptions.map((subscription) => ({
      subscriptionId: subscription.id,
      chapterId: subscription.chapterId,
      moduleId: subscription.moduleId,
      moduleKey: subscription.module.key,
      status: subscription.status,
      currentPeriodStart: subscription.currentPeriodStart,
      currentPeriodEnd: subscription.currentPeriodEnd,
      evidence: subscription.payments.some((payment) => VERIFIED_PAYMENT_STATUSES.has(payment.status.toUpperCase())) ? ["PAYMENT" as const] : [],
      isReferenceChapter: subscription.chapter.isReferenceChapter,
      referenceModuleKeys: [...(input.referenceModuleKeysByChapter?.[subscription.chapterId] ?? [])],
    })),
  });
}
