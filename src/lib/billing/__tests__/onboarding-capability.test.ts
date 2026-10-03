import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createOnboardingCapability, verifyOnboardingCapability } from "../onboarding-capability";

const now = new Date("2026-10-03T10:00:00.000Z");

function issue() {
  return createOnboardingCapability({
    id: "onboarding-a",
    chapterId: "chapter-a",
    customerEmail: "Admin@Chapter.Example",
    purpose: "INITIAL_PURCHASE",
    acceptedPlanHash: "a".repeat(64),
    now,
    randomBytes: (size) => {
      expect(size).toBe(32);
      return Buffer.alloc(size, 7);
    },
  });
}

describe("onboarding capability", () => {
  it("issues one opaque 32-byte secret and keeps only its server-bound hash", () => {
    const issued = issue();

    expect(issued.secret).toHaveLength(43);
    expect(issued.record).toMatchObject({
      id: "onboarding-a",
      chapterId: "chapter-a",
      customerEmail: "admin@chapter.example",
      purpose: "INITIAL_PURCHASE",
      acceptedPlanHash: "a".repeat(64),
      status: "PENDING",
      expiresAt: new Date("2026-10-04T10:00:00.000Z"),
      capabilityHash: createHash("sha256").update(issued.secret).digest("hex"),
    });
    expect(JSON.stringify(issued.record)).not.toContain(issued.secret);
  });

  it("accepts only the exact pending chapter, email and purpose binding", () => {
    const issued = issue();
    expect(verifyOnboardingCapability({ record: issued.record, secret: issued.secret, chapterId: "chapter-a", customerEmail: "admin@chapter.example", purpose: "INITIAL_PURCHASE", acceptedPlanHash: "a".repeat(64), now })).toEqual({ outcome: "VALID" });
    expect(verifyOnboardingCapability({ record: issued.record, secret: issued.secret, chapterId: "chapter-b", customerEmail: "admin@chapter.example", purpose: "INITIAL_PURCHASE", acceptedPlanHash: "a".repeat(64), now })).toEqual({ outcome: "FOREIGN" });
    expect(verifyOnboardingCapability({ record: issued.record, secret: issued.secret, chapterId: "chapter-a", customerEmail: "admin@chapter.example", purpose: "INITIAL_PURCHASE", acceptedPlanHash: "b".repeat(64), now })).toEqual({ outcome: "FOREIGN" });
  });

  it("fails closed for tampered, expired, revoked or completed records", () => {
    const issued = issue();
    const check = (record: typeof issued.record, secret = issued.secret) => verifyOnboardingCapability({ record, secret, chapterId: "chapter-a", customerEmail: "admin@chapter.example", purpose: "INITIAL_PURCHASE", acceptedPlanHash: "a".repeat(64), now });

    expect(check(issued.record, "wrong-secret")).toEqual({ outcome: "INVALID" });
    expect(check({ ...issued.record, expiresAt: new Date("2026-10-03T09:59:59.999Z") })).toEqual({ outcome: "EXPIRED" });
    expect(check({ ...issued.record, status: "REVOKED" })).toEqual({ outcome: "REVOKED" });
    expect(check({ ...issued.record, status: "COMPLETED" })).toEqual({ outcome: "COMPLETED" });
  });
});
