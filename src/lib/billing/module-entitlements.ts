import type { PrismaClient } from "@prisma/client";
export type EntitlementProvenance = "PAYMENT" | "VERIFIED_ZERO" | "ADMIN_GRANT" | "REFERENCE" | "LEGACY_APPROVED" | "NONE";
export type ModuleEntitlementState = "ACTIVE" | "GRACE" | "EXPIRED" | "NONE";

export type EntitlementSubscription = {
  status: "ACTIVE" | "EXPIRED" | "CANCELLED";
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  provenance: Exclude<EntitlementProvenance, "REFERENCE" | "NONE">;
};

export type ResolveModuleEntitlementInput = {
  moduleKey: string;
  subscription: EntitlementSubscription | null;
  now: Date;
  graceDays: number;
  isReferenceChapter?: boolean;
  referenceModuleKeys?: string[];
};

export type ModuleEntitlement = {
  state: ModuleEntitlementState;
  provenance: EntitlementProvenance;
};

function assertValid(input: ResolveModuleEntitlementInput): void {
  if (!input.moduleKey.trim()) throw new TypeError("moduleKey is required");
  if (Number.isNaN(input.now.getTime()) || !Number.isSafeInteger(input.graceDays) || input.graceDays < 0) {
    throw new TypeError("now and graceDays are invalid");
  }
}

/**
 * Resolves one module only. It intentionally does not use Chapter-level renewal
 * fields, so an overdue module cannot remove another entitlement or Billing access.
 */
export function resolveModuleEntitlement(input: ResolveModuleEntitlementInput): ModuleEntitlement {
  assertValid(input);
  if (input.isReferenceChapter && input.referenceModuleKeys?.includes(input.moduleKey)) {
    return { state: "ACTIVE", provenance: "REFERENCE" };
  }

  const subscription = input.subscription;
  if (!subscription) return { state: "NONE", provenance: "NONE" };
  if (Number.isNaN(subscription.currentPeriodStart.getTime()) || Number.isNaN(subscription.currentPeriodEnd.getTime())) {
    throw new TypeError("subscription dates are invalid");
  }
  if (subscription.status !== "ACTIVE") return { state: "EXPIRED", provenance: subscription.provenance };
  if (input.now < subscription.currentPeriodStart) return { state: "NONE", provenance: subscription.provenance };
  if (input.now.getTime() < subscription.currentPeriodEnd.getTime()) {
    return { state: "ACTIVE", provenance: subscription.provenance };
  }

  const graceEnd = subscription.currentPeriodEnd.getTime() + input.graceDays * 86_400_000;
  return input.now.getTime() < graceEnd
    ? { state: "GRACE", provenance: subscription.provenance }
    : { state: "EXPIRED", provenance: subscription.provenance };
}

/** Shared live read for session/page/API owners. Preserves existing effective legacy grants without seeding or revoking. */
export async function loadChapterModuleEntitlements(db: PrismaClient, chapterId: string, now = new Date()) {
  const [chapter, settings] = await Promise.all([
    db.chapter.findUnique({ where: { id: chapterId }, include: { moduleSubscriptions: { include: { module: true, entitlementAudits: { orderBy: { createdAt: "desc" }, take: 1 } } }, servicePurchases: { include: { module: true } } } }),
    db.platformSettings.findUnique({ where: { id: "singleton" }, select: { gracePeriodDays: true } }),
  ]);
  if (!chapter) return { planKeys: [] as string[], modules: [], serviceKeys: [] as string[], services: [], renewalDate: null as Date | null };
  const modules = chapter.moduleSubscriptions.filter(s => s.module.billingModel === "PER_MEMBER_PER_TENURE").map(sub => {
    const audit = sub.entitlementAudits[0];
    const provenance = audit && !["NONE", "REFERENCE"].includes(audit.provenance) ? audit.provenance as Exclude<EntitlementProvenance, "NONE" | "REFERENCE"> : "LEGACY_APPROVED";
    const value = resolveModuleEntitlement({ moduleKey: sub.module.key, subscription: { ...sub, provenance }, now, graceDays: settings?.gracePeriodDays ?? 0, isReferenceChapter: chapter.isReferenceChapter, referenceModuleKeys: chapter.isReferenceChapter && sub.status === "ACTIVE" ? [sub.module.key] : [] });
    return { key: sub.module.key, ...value, currentPeriodStart: sub.currentPeriodStart, currentPeriodEnd: sub.currentPeriodEnd };
  });
  const entitled = modules.filter(m => ["ACTIVE", "GRACE"].includes(m.state));
  return { planKeys: entitled.map(m => m.key), modules, serviceKeys: chapter.servicePurchases.map(s => s.module.key), services: chapter.servicePurchases.map(s => ({ id: s.id, key: s.module.key, fulfillmentStatus: s.fulfillmentStatus })), renewalDate: chapter.isReferenceChapter || !entitled.length ? null : new Date(Math.min(...entitled.map(m => m.currentPeriodEnd.getTime()))) };
}
