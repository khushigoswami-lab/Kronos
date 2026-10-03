import { describe, expect, it } from "vitest";
import { buildLegacyEntitlementDryRunReport } from "../legacy-entitlement-report";

describe("buildLegacyEntitlementDryRunReport", () => {
  it("emits only IDs, status, provenance and hashes for a reviewed manifest", () => {
    const report = buildLegacyEntitlementDryRunReport([
      {
        subscriptionId: "subscription-a",
        chapterId: "chapter-a",
        moduleId: "module-ppt",
        moduleKey: "ppt",
        state: "ACTIVE",
        provenance: "LEGACY_APPROVED",
        decision: "CLASSIFIED",
        evidenceHash: "a".repeat(64),
      },
    ]);

    expect(report.entries).toEqual([
      {
        subscriptionId: "subscription-a",
        chapterId: "chapter-a",
        moduleId: "module-ppt",
        moduleKey: "ppt",
        state: "ACTIVE",
        provenance: "LEGACY_APPROVED",
        decision: "CLASSIFIED",
        evidenceHash: "a".repeat(64),
      },
    ]);
    expect(report.manifestHash).toMatch(/^[a-f0-9]{64}$/);
    expect(report).not.toHaveProperty("paymentPayload");
    expect(report).not.toHaveProperty("credentials");
  });
});
