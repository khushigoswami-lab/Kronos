import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createOnboardingAccessGrant, verifyOnboardingAccessGrant } from "../onboarding-access-grant";

const now = new Date("2026-10-03T10:00:00.000Z");

describe("onboarding access grants", () => {
  it("issues an opaque 32-byte proof bounded by the original pending expiry", () => {
    const issued = createOnboardingAccessGrant({ pendingOnboardingId: "pending", userId: "user", pendingExpiresAt: new Date("2026-10-03T10:12:00.000Z"), now, randomBytes: size => Buffer.alloc(size, 5) });
    expect(issued.secret).toHaveLength(43);
    expect(issued.record).toMatchObject({ pendingOnboardingId: "pending", userId: "user", expiresAt: new Date("2026-10-03T10:12:00.000Z"), revokedAt: null, revocationReason: null, capabilityHash: createHash("sha256").update(issued.secret).digest("hex") });
    expect(JSON.stringify(issued.record)).not.toContain(issued.secret);
  });

  it("uses the shorter thirty-minute lifetime and fails closed after expiry, revocation, or tampering", () => {
    const issued = createOnboardingAccessGrant({ pendingOnboardingId: "pending", userId: "user", pendingExpiresAt: new Date("2026-10-03T12:00:00.000Z"), now, randomBytes: size => Buffer.alloc(size, 6) });
    const record = { id: "grant", ...issued.record };
    expect(record.expiresAt).toEqual(new Date("2026-10-03T10:30:00.000Z"));
    expect(verifyOnboardingAccessGrant(record, issued.secret, now)).toBe("VALID");
    expect(verifyOnboardingAccessGrant(record, "wrong", now)).toBe("INVALID");
    expect(verifyOnboardingAccessGrant({ ...record, expiresAt: now }, issued.secret, now)).toBe("EXPIRED");
    const completed = { ...record, revokedAt: now, revocationReason: "COMPLETED" as const };
    const explicitlyRevoked = { ...record, revokedAt: now, revocationReason: "EXPLICIT" as const };
    expect(verifyOnboardingAccessGrant(completed, issued.secret, now)).toBe("COMPLETED");
    expect(verifyOnboardingAccessGrant(explicitlyRevoked, issued.secret, now)).toBe("EXPLICIT");
    expect(verifyOnboardingAccessGrant(completed, "wrong", now)).toBe("INVALID");
    expect(verifyOnboardingAccessGrant(explicitlyRevoked, "wrong", now)).toBe("INVALID");
    expect(verifyOnboardingAccessGrant({ ...completed, expiresAt: now }, issued.secret, now)).toBe("EXPIRED");
  });
});
