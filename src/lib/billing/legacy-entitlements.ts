import { createHash } from "node:crypto";
import { resolveModuleEntitlement, type EntitlementProvenance, type ModuleEntitlementState } from "./module-entitlements";

export type LegacyEvidence = "PAYMENT" | "VERIFIED_ZERO" | "ADMIN_GRANT";
export type LegacyEntitlementRecord = {
  subscriptionId: string;
  chapterId: string;
  moduleId: string;
  moduleKey: string;
  status: "ACTIVE" | "EXPIRED" | "CANCELLED";
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  /** Provenance inferred from existing durable records; no payment payload is carried here. */
  evidence: LegacyEvidence[];
  isReferenceChapter: boolean;
  referenceModuleKeys: string[];
};

export type LegacyEntitlementClassification = {
  subscriptionId: string;
  chapterId: string;
  moduleId: string;
  moduleKey: string;
  state: ModuleEntitlementState;
  provenance: EntitlementProvenance;
  decision: "CLASSIFIED" | "RECONCILE";
  /** Hash of safe IDs/status/dates/evidence only, suitable for a reviewed manifest. */
  evidenceHash: string;
};

export type ClassifyLegacyEntitlementsInput = {
  now: Date;
  graceDays: number;
  records: LegacyEntitlementRecord[];
};

function evidenceHash(record: LegacyEntitlementRecord): string {
  return createHash("sha256").update(JSON.stringify({
    subscriptionId: record.subscriptionId,
    chapterId: record.chapterId,
    moduleId: record.moduleId,
    moduleKey: record.moduleKey,
    status: record.status,
    currentPeriodStart: record.currentPeriodStart.toISOString(),
    currentPeriodEnd: record.currentPeriodEnd.toISOString(),
    evidence: [...new Set(record.evidence)].sort(),
    isReferenceChapter: record.isReferenceChapter,
    referenceModuleKeys: [...new Set(record.referenceModuleKeys)].sort(),
  })).digest("hex");
}

function classifyOne(record: LegacyEntitlementRecord, now: Date, graceDays: number): LegacyEntitlementClassification {
  const safe = {
    subscriptionId: record.subscriptionId,
    chapterId: record.chapterId,
    moduleId: record.moduleId,
    moduleKey: record.moduleKey,
    evidenceHash: evidenceHash(record),
  };
  const evidence = [...new Set(record.evidence)];
  if (evidence.length > 1) {
    return { ...safe, state: "NONE", provenance: "NONE", decision: "RECONCILE" };
  }

  if (record.isReferenceChapter && record.referenceModuleKeys.includes(record.moduleKey)) {
    return { ...safe, state: "ACTIVE", provenance: "REFERENCE", decision: "CLASSIFIED" };
  }

  if (record.status !== "ACTIVE") {
    return { ...safe, state: "EXPIRED", provenance: "NONE", decision: "CLASSIFIED" };
  }

  const provenance = evidence[0] ?? "LEGACY_APPROVED";
  const entitlement = resolveModuleEntitlement({
    moduleKey: record.moduleKey,
    subscription: {
      status: record.status,
      currentPeriodStart: record.currentPeriodStart,
      currentPeriodEnd: record.currentPeriodEnd,
      provenance,
    },
    now,
    graceDays,
  });
  if (entitlement.state === "EXPIRED") {
    return { ...safe, state: "EXPIRED", provenance: "NONE", decision: "CLASSIFIED" };
  }
  return { ...safe, ...entitlement, decision: "CLASSIFIED" };
}

/**
 * Dry-run classifier used before a separate reviewed migration. It has no Prisma
 * dependency and never rewrites a subscription or payment record.
 */
export function classifyLegacyEntitlements(input: ClassifyLegacyEntitlementsInput): LegacyEntitlementClassification[] {
  return input.records
    .map((record) => classifyOne(record, input.now, input.graceDays))
    .sort((left, right) => left.subscriptionId.localeCompare(right.subscriptionId));
}
