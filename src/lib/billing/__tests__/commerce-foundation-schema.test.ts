import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const schema = readFileSync(join(process.cwd(), "prisma/schema.prisma"), "utf8");

describe("dormant commerce schema", () => {
  it("adds one-time service and immutable billing audit structures without changing legacy subscriptions", () => {
    expect(schema).toMatch(/billingModel\s+ModuleBillingModel\s+@default\(PER_MEMBER_PER_TENURE\)/);
    expect(schema).toMatch(/oneTimePricePaise\s+Int\?/);
    expect(schema).toMatch(/voucherEligible\s+Boolean\s+@default\(true\)/);
    expect(schema).toMatch(/requiresModuleKey\s+String\?/);
    expect(schema).toMatch(/model ChapterServicePurchase[\s\S]*@@unique\(\[chapterId, moduleId\]\)/);
    expect(schema).toMatch(/model ChapterServiceFulfillmentAudit/);
    expect(schema).toMatch(/model VoucherRuleVersion/);
    expect(schema).toMatch(/model VoucherReservation[\s\S]*pendingCheckoutReferenceId\s+String\s+@unique/);
    expect(schema).toMatch(/model PendingOnboarding[\s\S]*capabilityHash\s+String/);
    expect(schema).toMatch(/model PendingOnboarding[\s\S]*acceptedPlanHash\s+String/);
    expect(schema).toMatch(/activationPending\s+Boolean\s+@default\(false\)/);
    expect(schema).toMatch(/model PaymentAttempt/);
    expect(schema).toMatch(/model PaymentWebhookEvent/);
    expect(schema).toMatch(/model CheckoutEvent/);
    expect(schema).toMatch(/model SubscriptionEntitlementAudit/);
  });

  it("keeps fiscal chapter references restrictive and only adds an expand-only migration", () => {
    expect(schema).toMatch(/servicePurchases\s+ChapterServicePurchase\[\]/);
    expect(schema).toMatch(/chapter\s+Chapter\s+@relation\(fields: \[chapterId\], references: \[id\], onDelete: Restrict\)/);
    const migration = readFileSync(join(process.cwd(), "prisma/migrations/20261003133000_add_dormant_commerce_foundation/migration.sql"), "utf8");
    expect(migration).not.toMatch(/(?:^|\n)\s*(?:DELETE|UPDATE|DROP|TRUNCATE)\s+/im);
    expect(migration).toMatch(/CREATE TABLE "PendingOnboarding"/);
  });
});
