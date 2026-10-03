import { describe, expect, it } from "vitest";
import { buildCheckoutQuote } from "../checkout-quote";

const now = new Date("2026-10-03T10:00:00.000Z");

function build(context: "signup" | "addon", options?: { voucher?: boolean; setup?: boolean }) {
  return buildCheckoutQuote({
    chapterId: "chapter-a",
    customerId: "customer-a",
    purchaseContext: context,
    catalogVersion: "catalog-v7",
    ruleVersion: "rules-v3",
    now,
    recurringLines: [{ key: "ppt", name: "Presentation Suite", fullTenurePaise: 1_500_000 }],
    setupLine: options?.setup ? { key: "setup", name: "Setup", paise: 500_000 } : undefined,
    voucher: options?.voucher
      ? { code: "TEST1RS", ruleVersion: "voucher-v9", type: "FIXED_TOTAL", valuePaise: 100, applicableKeys: ["ppt"] }
      : undefined,
  });
}

describe("buildCheckoutQuote", () => {
  it("gives first signup and later module purchases the same calendar cost and period", () => {
    const signup = build("signup");
    const addon = build("addon");

    expect(signup.lines).toEqual(addon.lines);
    expect(signup.lines[0]).toMatchObject({
      key: "ppt",
      fullTenurePaise: 1_500_000,
      proratedPaise: 1_483_516,
      payablePaise: 1_483_516,
      startDate: "2026-10-01",
      endExclusiveDate: "2027-04-01",
      remainingDays: 180,
      tenureDays: 182,
    });
    expect(signup.totalPaise).toBe(1_483_516);
  });

  it("applies a voucher after proration and never discounts setup", () => {
    const quote = build("signup", { voucher: true, setup: true });

    expect(quote.lines).toEqual([
      expect.objectContaining({ key: "ppt", proratedPaise: 1_483_516, payablePaise: 100, discountPaise: 1_483_416 }),
      expect.objectContaining({ key: "setup", proratedPaise: 500_000, payablePaise: 500_000, discountPaise: 0 }),
    ]);
    expect(quote.totalPaise).toBe(500_100);
    expect(quote.reservationState).toBe("NONE");
  });

  it("evaluates a CUSTOM_FORMULA in INR_V1 against only prorated eligible lines", () => {
    const quote = buildCheckoutQuote({
      chapterId: "chapter-a",
      customerId: "customer-a",
      purchaseContext: "addon",
      catalogVersion: "catalog-v7",
      ruleVersion: "rules-v3",
      now,
      recurringLines: [{ key: "ppt", name: "Presentation Suite", fullTenurePaise: 1_500_000 }],
      setupLine: { key: "setup", name: "Setup", paise: 500_000 },
      voucher: {
        code: "FORMULA1",
        ruleVersion: "voucher-v10",
        type: "CUSTOM_FORMULA",
        valuePaise: 0,
        customFormula: "1",
        formulaTarget: "FINAL_PRICE",
      },
    });

    expect(quote.lines).toEqual([
      expect.objectContaining({ key: "ppt", payablePaise: 100, discountPaise: 1_483_416 }),
      expect.objectContaining({ key: "setup", payablePaise: 500_000, discountPaise: 0 }),
    ]);
    expect(quote.totalPaise).toBe(500_100);
  });

  it("uses a canonical immutable payload hash and a bounded expiry", () => {
    const first = build("signup");
    const second = build("signup");

    expect(first.immutablePayloadHash).toMatch(/^[a-f0-9]{64}$/);
    expect(first.immutablePayloadHash).toBe(second.immutablePayloadHash);
    expect(first.expiresAt.toISOString()).toBe("2026-10-03T10:30:00.000Z");
    expect(first.currency).toBe("INR");
  });

  it("rejects duplicate recurring keys so an immutable snapshot has one identity per line", () => {
    expect(() => buildCheckoutQuote({
      chapterId: "chapter-a",
      customerId: "customer-a",
      purchaseContext: "addon",
      catalogVersion: "catalog-v7",
      ruleVersion: "rules-v3",
      now,
      recurringLines: [
        { key: "ppt", name: "Presentation Suite", fullTenurePaise: 1_500_000 },
        { key: "ppt", name: "Presentation Suite duplicate", fullTenurePaise: 10 },
      ],
    })).toThrow("recurring quote line keys must be unique");
  });
});
