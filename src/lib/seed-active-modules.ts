import { Prisma, PrismaClient } from "@prisma/client";
import { getPlatformSettings } from "@/lib/billing-settings";
import { DEFAULT_TENURE_MONTHS } from "@/lib/billing/proration";

type PrismaTransactionClient = Prisma.TransactionClient | PrismaClient;

/** Module keys that must be purchased — never stay ACTIVE without payment. */
export const ADDON_MODULE_KEYS = ["ppt", "reports"] as const;

export type SeedModulesResult = {
  count: number;
  keys: string[];
};

function isSignupModule(mod: { key: string; purchasableAtSignup: boolean | null }): boolean {
  if ((ADDON_MODULE_KEYS as readonly string[]).includes(mod.key)) return false;
  return mod.purchasableAtSignup !== false;
}

/**
 * Provision catalog module subscriptions for a chapter:
 * - signup modules → ACTIVE
 * - addon modules (Presentation, Reports) → EXPIRED placeholder if missing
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
    if (isSignupModule(mod)) {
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
  }

  await client.chapter.update({
    where: { id: chapterId },
    data: { subscriptionRenewalDate: periodEnd },
  });

  return { count: activeKeys.length, keys: activeKeys };
}

/**
 * Mark unpaid gifted addon subscriptions inactive (EXPIRED) — never delete.
 * Matches by purchasableAtSignup=false OR known addon keys (ppt/reports).
 *
 * Reference/demo chapters (isReferenceChapter = true) are permanently exempt —
 * they showcase all modules without requiring payment rows.
 */
export async function revokeUnpaidAddonModuleSubscriptions(
  client: PrismaTransactionClient,
  chapterId: string,
): Promise<number> {
  // Never revoke for reference/demo chapters — they always show all modules.
  const chapter = await client.chapter.findUnique({
    where: { id: chapterId },
    select: { isReferenceChapter: true },
  });
  if (chapter?.isReferenceChapter) return 0;

  const addonModules = await client.module.findMany({
    where: {
      OR: [{ purchasableAtSignup: false }, { key: { in: [...ADDON_MODULE_KEYS] } }],
    },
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
        where: {
          status: "SUCCESS",
          // ₹0 audit rows from old gift/seed flows do not count as purchase
          amount: { gt: 0 },
        },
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
