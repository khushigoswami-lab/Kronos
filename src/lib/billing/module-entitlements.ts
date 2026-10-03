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
  if (input.now.getTime() < subscription.currentPeriodEnd.getTime()) {
    return { state: "ACTIVE", provenance: subscription.provenance };
  }

  const graceEnd = subscription.currentPeriodEnd.getTime() + input.graceDays * 86_400_000;
  return input.now.getTime() < graceEnd
    ? { state: "GRACE", provenance: subscription.provenance }
    : { state: "EXPIRED", provenance: subscription.provenance };
}
