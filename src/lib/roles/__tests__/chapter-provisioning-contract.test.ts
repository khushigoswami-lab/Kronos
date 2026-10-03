import { describe, expect, it } from "vitest";
import {
  ChapterProvisioningContractError,
  bindChapterProvisioningAuthority,
  canonicalizeProvisioningRequest,
  decideProvisioningReceipt,
  parseChapterProvisioningCommand,
  provisioningAdvisoryLockIdentity,
  validateSanitizedChapterProvisioningResult,
} from "../chapter-provisioning-contract";

const key = "c0a80123-4567-4abc-8def-1234567890ab";

describe("chapter provisioning contract", () => {
  it("canonicalizes a validated request, including defaults and unordered settings", () => {
    const first = bindChapterProvisioningAuthority(parseChapterProvisioningCommand({
      creationRequestId: key,
      input: {
        name: "Chapter Alpha",
        memberBandId: "31-40",
        settings: { second: { z: true, a: ["x", 2] }, first: "retained" },
      },
    }), { kind: "ADMIN_USER", userId: "admin-a" });
    const second = bindChapterProvisioningAuthority(parseChapterProvisioningCommand({
      creationRequestId: key,
      input: {
        name: "Chapter Alpha",
        memberBandId: "31-40",
        currency: "USD",
        meetingDay: "WEDNESDAY",
        membershipFee: 0,
        timezone: "UTC",
        settings: { first: "retained", second: { a: ["x", 2], z: true } },
      },
    }), { kind: "ADMIN_USER", userId: "admin-a" });

    expect(first.requestHash).toBe(second.requestHash);
    expect(canonicalizeProvisioningRequest(first)).toContain('"version":"B20_CHAPTER_PROVISIONING_V1"');
  });

  it("rejects caller-supplied authority, anonymous email scope, and an invalid stable request key", () => {
    expect(() => parseChapterProvisioningCommand({
      scope: { kind: "EMAIL", id: "owner@example.test" },
      creationRequestId: key,
      input: { name: "Chapter Alpha", memberBandId: "31-40" },
    })).toThrow(ChapterProvisioningContractError);

    expect(() => parseChapterProvisioningCommand({
      creationRequestId: "retry-1",
      input: { name: "Chapter Alpha", memberBandId: "31-40" },
    })).toThrow(/creationRequestId/i);
  });

  it("derives receipt scope from server-only authority without retaining the onboarding capability", () => {
    const command = parseChapterProvisioningCommand({
      creationRequestId: key,
      input: { name: "Chapter Alpha", memberBandId: "31-40" },
    });
    const request = bindChapterProvisioningAuthority(command, {
      kind: "ONBOARDING_ATTEMPT",
      attemptId: "attempt-a",
      capabilitySecret: "unpersisted-server-only-capability",
    });

    expect(request.scope).toEqual({ kind: "ONBOARDING_ATTEMPT", id: "attempt-a" });
    expect(request).not.toHaveProperty("capabilitySecret");
    expect(JSON.stringify(request)).not.toContain("unpersisted-server-only-capability");
  });

  it("hashes accepted normalized signup data while dropping candidate and generated credentials", () => {
    const rawSignup = {
      memberBandId: "31-40",
      chapterName: "Chapter Alpha",
      adminEmail: "Owner@Example.Test",
      meetingDay: "WEDNESDAY" as const,
      skipLtSetup: false,
      ltRoleCount: 3,
      adminFirstName: "Owner",
      adminLastName: "Admin",
    };
    const first = parseChapterProvisioningCommand({
      creationRequestId: key,
      input: { name: "Chapter Alpha", memberBandId: "31-40" },
      signup: { ...rawSignup, password: "candidate-one", confirmPassword: "candidate-one" },
    });
    const sameAcceptedSignup = parseChapterProvisioningCommand({
      creationRequestId: key,
      input: { name: "Chapter Alpha", memberBandId: "31-40" },
      signup: { ...rawSignup, adminEmail: "owner@example.test", password: "candidate-two", confirmPassword: "candidate-two" },
    });
    const changedAcceptedSignup = parseChapterProvisioningCommand({
      creationRequestId: key,
      input: { name: "Chapter Alpha", memberBandId: "31-40" },
      signup: { ...rawSignup, adminFirstName: "Different", password: "candidate-one", confirmPassword: "candidate-one" },
    });

    expect(first.requestHash).toBe(sameAcceptedSignup.requestHash);
    expect(first.requestHash).not.toBe(changedAcceptedSignup.requestHash);
    expect(JSON.stringify(first)).not.toContain("candidate-one");
    expect(first.signup).toMatchObject({ adminEmail: "owner@example.test" });
  });

  it("requires a signup hash context to agree with the chapter fields it will provision", () => {
    expect(() => parseChapterProvisioningCommand({
      creationRequestId: key,
      input: { name: "Other Chapter", memberBandId: "31-40" },
      signup: {
        memberBandId: "31-40", chapterName: "Chapter Alpha", adminEmail: "owner@example.test", meetingDay: "WEDNESDAY",
        skipLtSetup: true, adminFirstName: "Owner", adminLastName: "Admin",
      },
    })).toThrow(/agree/i);
  });

  it("uses scope and stable request key for the advisory-lock identity", () => {
    expect(provisioningAdvisoryLockIdentity({
      scope: { kind: "ONBOARDING_ATTEMPT", id: "attempt-a" },
      creationRequestId: key,
    })).toBe("B20_CHAPTER_PROVISIONING_LOCK_V1:ONBOARDING_ATTEMPT:attempt-a:c0a80123-4567-4abc-8def-1234567890ab");
  });

  it("returns a sanitized replay only for the same receipt hash and signals 409 for a changed request", () => {
    const receipt = {
      requestHash: "hash-a",
      result: {
        chapterId: "chapter-a",
        slug: "chapter-alpha",
        roleDefaultVersionId: "defaults-v1",
        roleCount: 27,
        mappingCount: 54,
      },
    };
    expect(decideProvisioningReceipt(receipt, "hash-a")).toEqual({
      state: "REPLAY",
      result: receipt.result,
    });
    expect(decideProvisioningReceipt(receipt, "hash-b")).toEqual({ state: "CONFLICT", status: 409 });
    expect(decideProvisioningReceipt(null, "hash-a")).toEqual({ state: "CREATE" });
  });

  it("stores a pending-onboarding UUID only for a verified onboarding receipt", () => {
    const base = {
      chapterId: "chapter-a", slug: "chapter-alpha", roleDefaultVersionId: "defaults-v1", roleCount: 27, mappingCount: 54,
    };
    expect(validateSanitizedChapterProvisioningResult(
      { kind: "ONBOARDING_ATTEMPT", id: "attempt-a" },
      { ...base, pendingOnboardingId: "4b12a798-3c7a-46ce-bde3-ca69b00c29b0" },
    )).toMatchObject({ pendingOnboardingId: "4b12a798-3c7a-46ce-bde3-ca69b00c29b0" });
    expect(() => validateSanitizedChapterProvisioningResult(
      { kind: "ONBOARDING_ATTEMPT", id: "attempt-a" },
      base,
    )).toThrow(/pendingOnboardingId/i);
    expect(() => validateSanitizedChapterProvisioningResult(
      { kind: "ADMIN_USER", id: "admin-a" },
      { ...base, pendingOnboardingId: "4b12a798-3c7a-46ce-bde3-ca69b00c29b0" },
    )).toThrow(/admin/i);
  });
});
