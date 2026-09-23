import { Prisma, PrismaClient } from "@prisma/client";
import { getPlatformSettings } from "@/lib/billing-settings";
import { DEFAULT_TENURE_MONTHS } from "@/lib/billing/proration";

type PrismaTransactionClient = Prisma.TransactionClient | PrismaClient;

export type SeedModulesResult = {
  count: number;
  keys: string[];
};

/**
 * Subscribe a chapter to every ACTIVE catalog module for one tenure.
 * Used for Super Admin chapter create and self-serve signup activation
 * so CHAPTER_ADMIN always sees the full nav (all plan pages).
 */
export async function seedActiveModuleSubscriptions(
  client: PrismaTransactionClient,
  chapterId: string,
): Promise<SeedModulesResult> {
  const settings = await getPlatformSettings();
  const tenureMonths = settings.tenureMonths || DEFAULT_TENURE_MONTHS;

  const modules = await client.module.findMany({
    where: { status: "ACTIVE" },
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
