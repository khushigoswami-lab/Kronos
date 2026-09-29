import { Prisma, PrismaClient } from "@prisma/client";
import { getPlatformSettings } from "@/lib/billing-settings";
import { DEFAULT_TENURE_MONTHS } from "@/lib/billing/proration";

type PrismaTransactionClient = Prisma.TransactionClient | PrismaClient;

export type SeedModulesResult = {
  count: number;
  keys: string[];
};

/**
 * Provision catalog module subscriptions for a chapter:
 * - purchasableAtSignup modules → ACTIVE
 * - addon modules (e.g. Presentation) → EXPIRED if missing (inactive placeholder
 *   so Billing can activate later). Never deletes rows; never downgrades a
 *   paid ACTIVE addon.
 */
export async function seedActiveModuleSubscriptions(
  client: PrismaTransactionClient,
  chapterId: string,
): Promise<SeedModulesResult> {
  const settings = await getPlatformSettings();
  const tenureMonths = settings.tenureMonths || DEFAULT_TENURE_MONTHS;

  const modules = await client.module.findMany({
    where: { status: "ACTIVE" },
    select: { id: true, key: true, purchasableAtSignup: true },
  });
  if (modules.length === 0) return { count: 0, keys: [] };

  const periodStart = new Date();
  const periodEnd = new Date(periodStart);
  periodEnd.setMonth(periodEnd.getMonth() + tenureMonths);

  const activeKeys: string[] = [];

  for (const mod of modules) {
    const isSignupModule = mod.purchasableAtSignup !== false;

    if (isSignupModule) {
      await client.chapterModuleSubscription.upsert({
        where: { chapterId_moduleId: { chapterId, moduleId: mod.id } },
        create: {
          chapterId,
          moduleId: mod.id,
          status: "ACTIVE",
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
        },
        update: {
          status: "ACTIVE",
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
        },
      });
      activeKeys.push(mod.key);
      continue;
    }

    // Addon (Presentation, etc.): ensure an inactive row exists for later buy.
    const existing = await client.chapterModuleSubscription.findUnique({
      where: { chapterId_moduleId: { chapterId, moduleId: mod.id } },
      select: { id: true, status: true },
    });
    if (!existing) {
      await client.chapterModuleSubscription.create({
        data: {
          chapterId,
          moduleId: mod.id,
          status: "EXPIRED",
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
        },
      });
    }
    // If ACTIVE or already EXPIRED/CANCELLED — leave as-is (revoke helper
    // deactivates unpaid ACTIVE gifts; paid ACTIVE stays).
  }

  await client.chapter.update({
    where: { id: chapterId },
    data: { subscriptionRenewalDate: periodEnd },
  });

  return { count: activeKeys.length, keys: activeKeys };
}

/**
 * Mark unpaid gifted addon subscriptions inactive (EXPIRED) — never delete.
 * Paid addons (SUCCESS payment) stay ACTIVE. Checkout verify sets ACTIVE again.
 */
export async function revokeUnpaidAddonModuleSubscriptions(
  client: PrismaTransactionClient,
  chapterId: string,
): Promise<number> {
  const addonModules = await client.module.findMany({
    where: { purchasableAtSignup: false },
    select: { id: true },
  });
  if (addonModules.length === 0) return 0;

  const subs = await client.chapterModuleSubscription.findMany({
    where: {
      chapterId,
      status: "ACTIVE",
      moduleId: { in: addonModules.map((m) => m.id) },
    },
    include: {
      payments: {
        where: { status: "SUCCESS" },
        select: { id: true },
        take: 1,
      },
    },
  });

  let deactivated = 0;
  for (const sub of subs) {
    if (sub.payments.length > 0) continue;
    await client.chapterModuleSubscription.update({
      where: { id: sub.id },
      data: { status: "EXPIRED" },
    });
    deactivated += 1;
  }
  return deactivated;
}
