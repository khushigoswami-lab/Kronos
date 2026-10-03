import { describe, expect, it } from "vitest";
import { resolveModuleEntitlement } from "../module-entitlements";

describe("resolveModuleEntitlement", () => {
  it("keeps a legitimate legacy active module effective without inventing a payment", () => {
    expect(
      resolveModuleEntitlement({
        moduleKey: "ppt",
        subscription: {
          status: "ACTIVE",
          currentPeriodStart: new Date("2026-10-01T00:00:00.000Z"),
          currentPeriodEnd: new Date("2027-04-01T00:00:00.000Z"),
          provenance: "LEGACY_APPROVED",
        },
        now: new Date("2026-10-03T00:00:00.000Z"),
        graceDays: 2,
      }),
    ).toEqual({ state: "ACTIVE", provenance: "LEGACY_APPROVED" });
  });

  it("reports grace and expiry per module without granting an unrelated one", () => {
    const common = {
      moduleKey: "traffic-light",
      subscription: {
        status: "ACTIVE" as const,
        currentPeriodStart: new Date("2026-04-01T00:00:00.000Z"),
        currentPeriodEnd: new Date("2026-10-01T00:00:00.000Z"),
        provenance: "PAYMENT" as const,
      },
      graceDays: 2,
    };

    expect(resolveModuleEntitlement({ ...common, now: new Date("2026-10-02T12:00:00.000Z") })).toEqual({ state: "GRACE", provenance: "PAYMENT" });
    expect(resolveModuleEntitlement({ ...common, now: new Date("2026-10-03T00:00:00.000Z") })).toEqual({ state: "EXPIRED", provenance: "PAYMENT" });
    expect(resolveModuleEntitlement({ moduleKey: "ppt", subscription: null, now: new Date("2026-10-03T00:00:00.000Z"), graceDays: 2 })).toEqual({ state: "NONE", provenance: "NONE" });
  });

  it("limits the reference exemption to the configured effective keys", () => {
    const input = {
      subscription: null,
      now: new Date("2026-10-03T00:00:00.000Z"),
      graceDays: 2,
      isReferenceChapter: true,
      referenceModuleKeys: ["ppt"],
    };
    expect(resolveModuleEntitlement({ ...input, moduleKey: "ppt" })).toEqual({ state: "ACTIVE", provenance: "REFERENCE" });
    expect(resolveModuleEntitlement({ ...input, moduleKey: "traffic-light" })).toEqual({ state: "NONE", provenance: "NONE" });
  });
});
