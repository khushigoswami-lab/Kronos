import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { bindOnboardingAttemptRequest, createOnboardingAttemptCapability, verifyOnboardingAttemptCapability } from "../onboarding-attempt";

const now = new Date("2026-10-03T10:00:00Z");
const requestId = "87049506-3790-4b5e-81c1-7905fe235e3c";
const requestHash = "a".repeat(64);
describe("pre-chapter onboarding capability", () => {
  it("issues independent opaque authority without chapter, user, email or credentials", () => {
    const issued = createOnboardingAttemptCapability(now);
    expect(Buffer.from(issued.secret, "base64url")).toHaveLength(32);
    expect(issued.record.capabilityHash).toBe(createHash("sha256").update(issued.secret).digest("hex"));
    expect(issued.record.expiresAt.getTime() - now.getTime()).toBe(24 * 3600000);
    expect(Object.keys(issued.record).sort()).toEqual(["acceptedRequestHash", "capabilityHash", "createdAt", "creationRequestId", "expiresAt", "id", "revokedAt"]);
    expect(JSON.stringify(issued.record)).not.toContain(issued.secret);
    expect(createOnboardingAttemptCapability(now).secret).not.toBe(issued.secret);
  });
  it("rejects absent, malformed, foreign, expired and revoked capability proofs", () => {
    const issued = createOnboardingAttemptCapability(now);
    expect(verifyOnboardingAttemptCapability(issued.record, issued.secret, now)).toBe(true);
    for (const secret of [undefined, "", "invalid", createOnboardingAttemptCapability(now).secret]) expect(verifyOnboardingAttemptCapability(issued.record, secret, now)).toBe(false);
    expect(verifyOnboardingAttemptCapability(null, issued.secret, now)).toBe(false);
    expect(verifyOnboardingAttemptCapability(issued.record, issued.secret, issued.record.expiresAt)).toBe(false);
    expect(verifyOnboardingAttemptCapability({ ...issued.record, revokedAt: now }, issued.secret, now)).toBe(false);
  });
  it("binds the first request key and normalized hash, then permits only exact replay", () => {
    const issued = createOnboardingAttemptCapability(now);
    const accepted = bindOnboardingAttemptRequest(issued.record, issued.secret, { creationRequestId: requestId, requestHash }, now);
    expect(accepted).toEqual({ creationRequestId: requestId, acceptedRequestHash: requestHash });
    const bound = { ...issued.record, ...accepted };
    expect(bindOnboardingAttemptRequest(bound, issued.secret, { creationRequestId: requestId, requestHash }, now)).toEqual(accepted);
    expect(() => bindOnboardingAttemptRequest(bound, issued.secret, { creationRequestId: "a3f0f2d5-c8ce-4c2d-bc71-f903368f4bed", requestHash }, now)).toThrow(/changed/);
    expect(() => bindOnboardingAttemptRequest(bound, issued.secret, { creationRequestId: requestId, requestHash: "b".repeat(64) }, now)).toThrow(/changed/);
    expect(() => bindOnboardingAttemptRequest(bound, "foreign", { creationRequestId: requestId, requestHash }, now)).toThrow(/capability/);
  });
  it("fails closed for invalid key/hash and partially persisted bindings", () => {
    const issued = createOnboardingAttemptCapability(now);
    for (const input of [{ creationRequestId: "email@example.test", requestHash }, { creationRequestId: requestId, requestHash: "not-a-hash" }]) expect(() => bindOnboardingAttemptRequest(issued.record, issued.secret, input, now)).toThrow();
    expect(() => bindOnboardingAttemptRequest({ ...issued.record, creationRequestId: requestId }, issued.secret, { creationRequestId: requestId, requestHash }, now)).toThrow(/binding/);
  });
});
