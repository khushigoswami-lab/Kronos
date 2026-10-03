import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

export type OnboardingAttemptRecord = {
  id: string;
  capabilityHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  creationRequestId: string | null;
  acceptedRequestHash: string | null;
  createdAt: Date;
};
export type OnboardingAttemptAuthority = {
  kind: "ONBOARDING_ATTEMPT";
  attemptId: string;
  /** Server memory only. Never serialize into a receipt, outbox, response or log. */
  capabilitySecret: string;
};
export class OnboardingAttemptError extends Error {
  constructor(public status: 400 | 401 | 409, message: string) { super(message); }
}
export const ONBOARDING_ATTEMPT_LIFETIME_MS = 24 * 60 * 60 * 1000;
const UUID = /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const HASH = /^[a-f\d]{64}$/;

/** Issued before any chapter/account exists. Persist only record; deliver secret once in an HttpOnly cookie. */
export function createOnboardingAttemptCapability(now = new Date()): { record: OnboardingAttemptRecord; secret: string } {
  if (!Number.isFinite(now.getTime())) throw new OnboardingAttemptError(400, "Invalid issue time");
  const secret = randomBytes(32).toString("base64url");
  return {
    secret,
    record: {
      id: randomUUID(), capabilityHash: createHash("sha256").update(secret).digest("hex"),
      expiresAt: new Date(now.getTime() + ONBOARDING_ATTEMPT_LIFETIME_MS), revokedAt: null,
      creationRequestId: null, acceptedRequestHash: null, createdAt: new Date(now),
    },
  };
}

/** Narrow authority decision; matching email or client-supplied scope is never evidence. */
export function verifyOnboardingAttemptCapability(record: OnboardingAttemptRecord | null | undefined, secret: string | null | undefined, now = new Date()): boolean {
  if (!record || !secret || !/^[A-Za-z\d_-]{43}$/.test(secret) || Buffer.from(secret, "base64url").toString("base64url") !== secret || !HASH.test(record.capabilityHash)) return false;
  if (!Number.isFinite(now.getTime()) || !Number.isFinite(record.expiresAt.getTime()) || record.expiresAt <= now || record.revokedAt !== null) return false;
  const presented = createHash("sha256").update(secret).digest();
  return timingSafeEqual(presented, Buffer.from(record.capabilityHash, "hex"));
}

/** Caller holds the persisted attempt row lock and writes this pair atomically with provisioning. */
export function bindOnboardingAttemptRequest(record: OnboardingAttemptRecord, secret: string, input: { creationRequestId: string; requestHash: string }, now = new Date()) {
  if (!verifyOnboardingAttemptCapability(record, secret, now)) throw new OnboardingAttemptError(401, "Onboarding capability is unavailable");
  if (!UUID.test(input.creationRequestId) || !HASH.test(input.requestHash)) throw new OnboardingAttemptError(400, "Invalid creation request binding");
  if ((record.creationRequestId === null) !== (record.acceptedRequestHash === null)) throw new OnboardingAttemptError(409, "Persisted request binding is incomplete");
  if (record.creationRequestId !== null && (record.creationRequestId !== input.creationRequestId || record.acceptedRequestHash !== input.requestHash)) throw new OnboardingAttemptError(409, "Accepted creation request changed");
  return { creationRequestId: input.creationRequestId, acceptedRequestHash: input.requestHash };
}

/**
 * Deterministic cookie material only, not an authorization decision. Caller must
 * revalidate the locked attempt and exact receipt-owned pending record, including
 * original expiry and status, before delivery. Never persist this returned value.
 */
export function derivePendingOnboardingSecret(authority: OnboardingAttemptAuthority, pendingOnboardingId: string): string {
  const canonicalId = (value: string) => UUID.test(value) && value === value.toLowerCase();
  const secret = authority.capabilitySecret;
  if (authority.kind !== "ONBOARDING_ATTEMPT" || !canonicalId(authority.attemptId) || !canonicalId(pendingOnboardingId) || !/^[A-Za-z\d_-]{43}$/.test(secret) || Buffer.from(secret, "base64url").toString("base64url") !== secret) {
    throw new OnboardingAttemptError(400, "Invalid capability derivation input");
  }
  return createHmac("sha256", Buffer.from(secret, "base64url"))
    .update(JSON.stringify(["bni:onboarding:initial-purchase:v1", authority.attemptId, pendingOnboardingId]))
    .digest("base64url");
}
