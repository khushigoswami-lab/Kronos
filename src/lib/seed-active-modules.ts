import { Prisma, PrismaClient } from "@prisma/client";
import { getPlatformSettings } from "@/lib/billing-settings";
import { DEFAULT_TENURE_MONTHS } from "@/lib/billing/proration";

type PrismaTransactionClient = Prisma.TransactionClient | PrismaClient;

export type SeedModulesResult = {
  count: number;
  keys: string[];
};

/**
 * Subscribe a chapter to ACTIVE catalog modules that are purchasable at signup
 * (e.g. Traffic Lights). Addon modules like Presentation Suite are never
 * gifted here — they must be provisioned via checkout/verify.
 */
export async function seedActiveModuleSubscriptions(
  client: PrismaTransactionClient,
  chapterId: string,
): Promise<SeedModulesResult> {
  const settings = await getPlatformSettings();
  const tenureMonths = settings.tenureMonths || DEFAULT_TENURE_MONTHS;

  const modules = await client.module.findMany({
    where: { status: "ACTIVE", purchasableAtSignup: true },
    select: { id: true, key: true },
  });
  if (modules.length === 0) return { count: 0, keys: [] };

  const periodStart = new Date();
  const periodEnd = new Date(periodStart);
  periodEnd.setMonth(periodEnd.getMonth() + tenureMonths);

  for (const mod of modules) {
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
  }

  await client.chapter.update({
    where: { id: chapterId },
    data: { subscriptionRenewalDate: periodEnd },
  });

  return { count: modules.length, keys: modules.map((m) => m.key) };
}

/**
 * Cancel ACTIVE addon subscriptions (purchasableAtSignup=false) that were
 * gifted without a successful payment — e.g. older login-time full-catalog seed.
 * Paid Presentation Suite (and other addons) keep their ACTIVE status.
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

  let revoked = 0;
  for (const sub of subs) {
    if (sub.payments.length > 0) continue;
    await client.chapterModuleSubscription.update({
      where: { id: sub.id },
      data: { status: "CANCELLED" },
    });
    revoked += 1;
  }
  return revoked;
}
