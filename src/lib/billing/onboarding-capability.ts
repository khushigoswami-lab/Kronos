import { createHash, randomBytes as secureRandomBytes, timingSafeEqual } from "node:crypto";

export type OnboardingCapabilityPurpose = "INITIAL_PURCHASE";
export type PendingOnboardingCapabilityStatus = "PENDING" | "COMPLETED" | "REVOKED";

export type PendingOnboardingCapabilityRecord = {
  id: string;
  chapterId: string;
  customerEmail: string;
  purpose: OnboardingCapabilityPurpose;
  /** Hash of the accepted server plan snapshot; raw plan input is never carried in the cookie. */
  acceptedPlanHash: string;
  capabilityHash: string;
  expiresAt: Date;
  status: PendingOnboardingCapabilityStatus;
};

export type CreateOnboardingCapabilityInput = {
  id: string;
  chapterId: string;
  customerEmail: string;
  purpose: OnboardingCapabilityPurpose;
  acceptedPlanHash: string;
  now: Date;
  expiresAt?: Date;
  randomBytes?: (size: number) => Buffer;
};

export type CreatedOnboardingCapability = {
  /** Deliver once through a later Secure HttpOnly cookie; never persist this value. */
  secret: string;
  record: PendingOnboardingCapabilityRecord;
};

export type VerifyOnboardingCapabilityInput = {
  record: PendingOnboardingCapabilityRecord | null | undefined;
  secret: string | null | undefined;
  chapterId: string;
  customerEmail: string;
  purpose: OnboardingCapabilityPurpose;
  acceptedPlanHash: string;
  now: Date;
};

export type OnboardingCapabilityVerification =
  | { outcome: "VALID" }
  | { outcome: "INVALID" }
  | { outcome: "FOREIGN" }
  | { outcome: "EXPIRED" }
  | { outcome: "REVOKED" }
  | { outcome: "COMPLETED" };

function normalizeEmail(value: string): string {
  const normalized = value.trim().toLowerCase();
  if (!normalized || !normalized.includes("@")) throw new TypeError("customerEmail is required");
  return normalized;
}

function assertFutureDate(value: Date, now: Date): void {
  if (Number.isNaN(value.getTime()) || Number.isNaN(now.getTime()) || value.getTime() <= now.getTime()) {
    throw new TypeError("capability expiry must be after now");
  }
}

function hashSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

function assertHash(value: string, name: string): string {
  const normalized = value.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(normalized)) throw new TypeError(`${name} must be a SHA-256 hash`);
  return normalized;
}

function hashesMatch(left: string, right: string): boolean {
  const leftBytes = Buffer.from(left, "hex");
  const rightBytes = Buffer.from(right, "hex");
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
}

/** Creates the persistence-safe record plus an opaque 32-byte secret for a later cookie issuer. */
export function createOnboardingCapability(input: CreateOnboardingCapabilityInput): CreatedOnboardingCapability {
  if (!input.id.trim() || !input.chapterId.trim()) throw new TypeError("id and chapterId are required");
  const now = new Date(input.now.getTime());
  if (Number.isNaN(now.getTime())) throw new TypeError("now must be a valid Date");
  const expiresAt = input.expiresAt ? new Date(input.expiresAt.getTime()) : new Date(now.getTime() + 24 * 60 * 60 * 1000);
  assertFutureDate(expiresAt, now);

  const bytes = (input.randomBytes ?? secureRandomBytes)(32);
  if (bytes.length !== 32) throw new TypeError("onboarding capability must use 32 random bytes");
  const secret = bytes.toString("base64url");

  return {
    secret,
    record: {
      id: input.id,
      chapterId: input.chapterId,
      customerEmail: normalizeEmail(input.customerEmail),
      purpose: input.purpose,
      acceptedPlanHash: assertHash(input.acceptedPlanHash, "acceptedPlanHash"),
      capabilityHash: hashSecret(secret),
      expiresAt,
      status: "PENDING",
    },
  };
}

/** Verifies a persisted capability binding without granting a session or paid access. */
export function verifyOnboardingCapability(input: VerifyOnboardingCapabilityInput): OnboardingCapabilityVerification {
  const record = input.record;
  if (!record || !input.secret) return { outcome: "INVALID" };
  if (record.status === "REVOKED") return { outcome: "REVOKED" };
  if (record.status === "COMPLETED") return { outcome: "COMPLETED" };
  if (Number.isNaN(input.now.getTime()) || record.expiresAt.getTime() <= input.now.getTime()) return { outcome: "EXPIRED" };
  if (record.chapterId !== input.chapterId || record.customerEmail !== normalizeEmail(input.customerEmail) || record.purpose !== input.purpose || !hashesMatch(record.acceptedPlanHash, assertHash(input.acceptedPlanHash, "acceptedPlanHash"))) {
    return { outcome: "FOREIGN" };
  }
  return hashesMatch(record.capabilityHash, hashSecret(input.secret)) ? { outcome: "VALID" } : { outcome: "INVALID" };
}
