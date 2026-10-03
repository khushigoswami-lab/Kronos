import { describe, expect, it } from "vitest";
import { classifyLegacyEntitlements } from "../legacy-entitlements";

const now = new Date("2026-10-03T00:00:00.000Z");

describe("classifyLegacyEntitlements", () => {
  it("retains currently effective legacy ACTIVE subscriptions with evidence instead of fabricating a payment", () => {
    const [classified] = classifyLegacyEntitlements({
      now,
      graceDays: 2,
      records: [{
        subscriptionId: "sub-a",
        chapterId: "chapter-a",
        moduleId: "module-ppt",
        moduleKey: "ppt",
        status: "ACTIVE",
        currentPeriodStart: new Date("2026-10-01T00:00:00.000Z"),
        currentPeriodEnd: new Date("2027-04-01T00:00:00.000Z"),
        evidence: [],
        isReferenceChapter: false,
        referenceModuleKeys: [],
      }],
    });

    expect(classified).toMatchObject({
      subscriptionId: "sub-a",
      state: "ACTIVE",
      provenance: "LEGACY_APPROVED",
      decision: "CLASSIFIED",
    });
    expect(classified.evidenceHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("keeps expired or unpaid placeholders at NONE and reports conflicting evidence", () => {
    const classifications = classifyLegacyEntitlements({
      now,
      graceDays: 2,
      records: [
        {
          subscriptionId: "sub-expired",
          chapterId: "chapter-a",
          moduleId: "module-old",
          moduleKey: "old",
          status: "EXPIRED",
          currentPeriodStart: new Date("2026-04-01T00:00:00.000Z"),
          currentPeriodEnd: new Date("2026-10-01T00:00:00.000Z"),
          evidence: [],
          isReferenceChapter: false,
          referenceModuleKeys: [],
        },
        {
          subscriptionId: "sub-conflict",
          chapterId: "chapter-a",
          moduleId: "module-ppt",
          moduleKey: "ppt",
          status: "ACTIVE",
          currentPeriodStart: new Date("2026-10-01T00:00:00.000Z"),
          currentPeriodEnd: new Date("2027-04-01T00:00:00.000Z"),
          evidence: ["PAYMENT", "ADMIN_GRANT"],
          isReferenceChapter: false,
          referenceModuleKeys: [],
        },
      ],
    });

    expect(classifications.map(({ subscriptionId, state, provenance, decision }) => ({ subscriptionId, state, provenance, decision }))).toEqual([
      { subscriptionId: "sub-conflict", state: "NONE", provenance: "NONE", decision: "RECONCILE" },
      { subscriptionId: "sub-expired", state: "EXPIRED", provenance: "NONE", decision: "CLASSIFIED" },
    ]);
  });

  it("retains only the reference chapter's configured effective module keys", () => {
    const classifications = classifyLegacyEntitlements({
      now,
      graceDays: 2,
      records: ["ppt", "traffic-light"].map((moduleKey) => ({
        subscriptionId: `sub-${moduleKey}`,
        chapterId: "reference",
        moduleId: `module-${moduleKey}`,
        moduleKey,
        status: "EXPIRED" as const,
        currentPeriodStart: new Date("2026-04-01T00:00:00.000Z"),
        currentPeriodEnd: new Date("2026-10-01T00:00:00.000Z"),
        evidence: [],
        isReferenceChapter: true,
        referenceModuleKeys: ["ppt"],
      })),
    });

    expect(classifications.map(({ subscriptionId, state, provenance }) => ({ subscriptionId, state, provenance }))).toEqual([
      { subscriptionId: "sub-ppt", state: "ACTIVE", provenance: "REFERENCE" },
      { subscriptionId: "sub-traffic-light", state: "EXPIRED", provenance: "NONE" },
    ]);
  });
});
