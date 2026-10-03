import { describe, expect, it } from "vitest";
import {
  ChapterProvisioningContractError,
  bindChapterProvisioningAuthority,
  canonicalizeProvisioningRequest,
  decideProvisioningReceipt,
  parseChapterProvisioningCommand,
  provisioningAdvisoryLockIdentity,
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
});
