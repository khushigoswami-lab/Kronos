import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const schema = readFileSync(resolve(process.cwd(), "prisma/schema.prisma"), "utf8");

describe("CheckoutQuote persistence contract", () => {
  it("records immutable fiscal quotes without cascading them when a chapter is deleted", () => {
    expect(schema).toContain("model CheckoutQuote {");
    expect(schema).toMatch(/chapter\s+Chapter\s+@relation\(fields: \[chapterId\], references: \[id\], onDelete: Restrict\)/);
    expect(schema).toMatch(/immutablePayload\s+Json/);
    expect(schema).toMatch(/immutablePayloadHash\s+String/);
    expect(schema).toMatch(/acceptedCheckoutReferenceId\s+String\?\s+@unique/);
  });

  it("keeps the actor nullable and makes the accepted order binding idempotent", () => {
    expect(schema).toMatch(/actorUserId\s+String\?/);
    expect(schema).toMatch(/actor\s+User\?\s+@relation\(\"CheckoutQuoteActor\", fields: \[actorUserId\], references: \[id\], onDelete: SetNull\)/);
    expect(schema).toContain("enum CheckoutQuoteStatus {");
    expect(schema).toContain("enum CheckoutQuoteReservationState {");
    expect(schema).toContain("enum CheckoutQuoteTenurePolicy {");
  });
});
