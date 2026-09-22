import { Prisma, PrismaClient } from "@prisma/client";
import { getPlatformSettings } from "@/lib/billing-settings";
import { DEFAULT_TENURE_MONTHS } from "@/lib/billing/proration";

type PrismaTransactionClient = Prisma.TransactionClient | PrismaClient;

/**
 * Subscribe a chapter to every ACTIVE catalog module for one tenure.
 * Used when Super Admin creates a chapter so it is immediately usable
 * (nav + fetch) once BNI credentials are connected.
 */
export async function seedActiveModuleSubscriptions(
  client: PrismaTransactionClient,
  chapterId: string,
): Promise<number> {
  const settings = await getPlatformSettings();
  const tenureMonths = settings.tenureMonths || DEFAULT_TENURE_MONTHS;

  const modules = await client.module.findMany({
    where: { status: "ACTIVE" },
    select: { id: true },
  });
  if (modules.length === 0) return 0;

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
        currentPeriodEnd: periodEnd,
      },
    });
  }

  await client.chapter.update({
    where: { id: chapterId },
    data: { subscriptionRenewalDate: periodEnd },
  });

  return modules.length;
}
