import { createHash } from "node:crypto";
import type { LegacyEntitlementClassification } from "./legacy-entitlements";

export type LegacyEntitlementDryRunEntry = Pick<
  LegacyEntitlementClassification,
  "subscriptionId" | "chapterId" | "moduleId" | "moduleKey" | "state" | "provenance" | "decision" | "evidenceHash"
>;

export type LegacyEntitlementDryRunReport = {
  manifestHash: string;
  summary: { total: number; classified: number; reconcile: number };
  entries: LegacyEntitlementDryRunEntry[];
};

/** Builds a safe review manifest; no raw provider facts, credentials, or payloads enter it. */
export function buildLegacyEntitlementDryRunReport(
  classifications: LegacyEntitlementClassification[],
): LegacyEntitlementDryRunReport {
  const entries = classifications
    .map(({ subscriptionId, chapterId, moduleId, moduleKey, state, provenance, decision, evidenceHash }) => ({
      subscriptionId,
      chapterId,
      moduleId,
      moduleKey,
      state,
      provenance,
      decision,
      evidenceHash,
    }))
    .sort((left, right) => left.subscriptionId.localeCompare(right.subscriptionId));
  return {
    manifestHash: createHash("sha256").update(JSON.stringify(entries)).digest("hex"),
    summary: {
      total: entries.length,
      classified: entries.filter((entry) => entry.decision === "CLASSIFIED").length,
      reconcile: entries.filter((entry) => entry.decision === "RECONCILE").length,
    },
    entries,
  };
}
