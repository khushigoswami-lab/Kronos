import { createHash, randomBytes as secureRandomBytes, timingSafeEqual } from "node:crypto";

export type OnboardingAccessGrantRecord = {
  id: string;
  pendingOnboardingId: string;
  userId: string;
  capabilityHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  revocationReason: "COMPLETED" | "EXPLICIT" | null;
};

export type CreateOnboardingAccessGrantInput = {
  pendingOnboardingId: string;
  userId: string;
  pendingExpiresAt: Date;
  now: Date;
  randomBytes?: (size: number) => Buffer;
};

export type CreatedOnboardingAccessGrant = {
  secret: string;
  record: Omit<OnboardingAccessGrantRecord, "id">;
};

export type OnboardingAccessGrantVerification = "VALID" | "COMPLETED" | "EXPLICIT" | "EXPIRED" | "INVALID";

const HASH = /^[a-f\d]{64}$/;
const GRANT_TTL_MS = 30 * 60 * 1000;

function validDate(value: Date): boolean { return Number.isFinite(value.getTime()); }
function hash(secret: string) { return createHash("sha256").update(secret).digest("hex"); }

/** Issues an alternate, password-authenticated cookie proof without changing the original pending capability. */
export function createOnboardingAccessGrant(input: CreateOnboardingAccessGrantInput): CreatedOnboardingAccessGrant {
  if (!input.pendingOnboardingId.trim() || !input.userId.trim() || !validDate(input.now) || !validDate(input.pendingExpiresAt) || input.pendingExpiresAt <= input.now) throw new TypeError("A live pending onboarding binding is required");
  const bytes = (input.randomBytes ?? secureRandomBytes)(32);
  if (bytes.length !== 32) throw new TypeError("Onboarding access grant must use 32 random bytes");
  const secret = bytes.toString("base64url");
  return {
    secret,
    record: {
      pendingOnboardingId: input.pendingOnboardingId,
      userId: input.userId,
      capabilityHash: hash(secret),
      expiresAt: new Date(Math.min(input.pendingExpiresAt.getTime(), input.now.getTime() + GRANT_TTL_MS)),
      revokedAt: null,
      revocationReason: null,
    },
  };
}

/** Verifies opaque cookie material only. Binding to the locked pending/admin rows remains the caller's responsibility. */
export function verifyOnboardingAccessGrant(record: OnboardingAccessGrantRecord | null | undefined, secret: string | null | undefined, now: Date): OnboardingAccessGrantVerification {
  if (!record || !secret || !HASH.test(record.capabilityHash) || !validDate(now) || !validDate(record.expiresAt)) return "INVALID";
  const presented = Buffer.from(hash(secret), "hex");
  const stored = Buffer.from(record.capabilityHash, "hex");
  if (presented.length !== stored.length || !timingSafeEqual(presented, stored)) return "INVALID";
  if (record.expiresAt <= now) return "EXPIRED";
  if (record.revokedAt !== null || record.revocationReason !== null) {
    if (record.revokedAt === null || record.revocationReason === null) return "INVALID";
    return record.revocationReason === "COMPLETED" ? "COMPLETED" : "EXPLICIT";
  }
  return "VALID";
}
