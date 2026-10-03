import { describe, expect, it, vi } from "vitest";
import {
  issueProfileAccessGrant,
  consumeProfileAccessGrantForSubmission,
  pruneExpiredUnreferencedProfileOtps,
  validateProfileAccessGrant,
} from "@/lib/profile-access-grant-service";
import { hashOtp } from "@/lib/otp";
import {
  hashProfileAccessGrantNonce,
  hashProfileAccessGrantRecipient,
} from "@/lib/profile-access-grant";

const now = new Date("2026-10-03T00:00:00.000Z");
const chapterId = "chapter-a";
const memberId = "member-a";
const recipient = "owner@example.test";
const nonce = "n8RI0qve2yHixkKp8OMZ3Zb5tnG7Q6Vm";

function transaction() {
  return {
    profileOtp: {
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    profileAccessGrant: {
      create: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
    $executeRaw: vi.fn(),
  };
}

describe("issueProfileAccessGrant", () => {
  it("atomically consumes one still-valid OTP and creates one 30-minute recipient-bound grant", async () => {
    const tx = transaction();
    tx.profileOtp.findFirst.mockResolvedValue({ id: "otp-a" });
    tx.profileOtp.updateMany.mockResolvedValue({ count: 1 });
    tx.profileAccessGrant.create.mockResolvedValue({
      id: "grant-a",
      expiresAt: new Date("2026-10-03T00:30:00.000Z"),
    });

    const result = await issueProfileAccessGrant(tx, {
      chapterId,
      memberId,
      recipient,
      otpCode: "123456",
      now,
      grantId: "grant-a",
      nonce,
    });

    expect(result).toEqual({
      ok: true,
      grantId: "grant-a",
      expiresAt: new Date("2026-10-03T00:30:00.000Z"),
    });
    expect(tx.profileOtp.findFirst).toHaveBeenCalledWith({
      where: {
        memberId,
        codeHash: hashOtp("123456"),
        email: recipient,
        verified: false,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });
    expect(tx.profileOtp.updateMany).toHaveBeenCalledWith({
      where: { id: "otp-a", verified: false, expiresAt: { gt: now } },
      data: { verified: true },
    });
    expect(tx.profileAccessGrant.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        id: "grant-a",
        chapterId,
        memberId,
        profileOtpId: "otp-a",
        purpose: "PROFILE_EDIT",
        nonceHash: hashProfileAccessGrantNonce(nonce),
        expiresAt: new Date("2026-10-03T00:30:00.000Z"),
      }),
      select: { id: true, expiresAt: true },
    });
  });

  it("does not issue another grant when an OTP was consumed by a concurrent verifier", async () => {
    const tx = transaction();
    tx.profileOtp.findFirst.mockResolvedValue({ id: "otp-a" });
    tx.profileOtp.updateMany.mockResolvedValue({ count: 0 });

    await expect(issueProfileAccessGrant(tx, {
      chapterId, memberId, recipient, otpCode: "123456", now, grantId: "grant-a", nonce,
    })).resolves.toEqual({ ok: false, reason: "INVALID_OTP" });
    expect(tx.profileAccessGrant.create).not.toHaveBeenCalled();
  });
});

describe("validateProfileAccessGrant", () => {
  const record = {
    id: "grant-a",
    chapterId,
    memberId,
    purpose: "PROFILE_EDIT",
    recipientHash: "",
    nonceHash: hashProfileAccessGrantNonce(nonce),
    expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    consumedAt: null,
  };

  it("requires every server-side binding including the current trusted recipient", () => {
    expect(validateProfileAccessGrant({
      record: { ...record, recipientHash: hashProfileAccessGrantRecipient(recipient) },
      nonce,
      chapterId,
      memberId,
      recipient,
      now,
    })).toEqual({ ok: true });
    expect(validateProfileAccessGrant({
      record: { ...record, recipientHash: hashProfileAccessGrantRecipient("changed@example.test") },
      nonce,
      chapterId,
      memberId,
      recipient,
      now,
    })).toEqual({ ok: false, reason: "RECIPIENT_CHANGED" });
  });

  it("rejects a foreign, expired, or consumed grant unless a bound status read opts in", () => {
    expect(validateProfileAccessGrant({ record: { ...record, recipientHash: hashProfileAccessGrantRecipient(recipient) }, nonce, chapterId: "chapter-b", memberId, recipient, now })).toEqual({ ok: false, reason: "FOREIGN" });
    expect(validateProfileAccessGrant({ record: { ...record, recipientHash: hashProfileAccessGrantRecipient(recipient), expiresAt: now }, nonce, chapterId, memberId, recipient, now })).toEqual({ ok: false, reason: "EXPIRED" });
    expect(validateProfileAccessGrant({ record: { ...record, recipientHash: hashProfileAccessGrantRecipient(recipient), consumedAt: now }, nonce, chapterId, memberId, recipient, now })).toEqual({ ok: false, reason: "CONSUMED" });
    expect(validateProfileAccessGrant({ record: { ...record, recipientHash: hashProfileAccessGrantRecipient(recipient), consumedAt: now }, nonce, chapterId, memberId, recipient, now, allowConsumed: true })).toEqual({ ok: true });
  });
});

describe("OTP retention cleanup", () => {
  it("deletes expired OTPs only when no retained access grant references them", async () => {
    const tx = transaction();
    tx.profileOtp.deleteMany.mockResolvedValue({ count: 2 });

    await expect(pruneExpiredUnreferencedProfileOtps(tx, now)).resolves.toEqual({ count: 2 });
    expect(tx.profileOtp.deleteMany).toHaveBeenCalledWith({
      where: {
        expiresAt: { lte: now },
        profileAccessGrants: { none: {} },
      },
    });
  });
});

describe("consumeProfileAccessGrantForSubmission", () => {
  const activeGrant = {
    id: "grant-a",
    chapterId,
    memberId,
    purpose: "PROFILE_EDIT",
    recipientHash: hashProfileAccessGrantRecipient(recipient),
    nonceHash: hashProfileAccessGrantNonce(nonce),
    expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    consumedAt: null,
    finalSubmissionId: null,
    idempotencyKey: null,
    finalPayloadHash: null,
  };
  const write = {
    ok: true as const,
    created: true,
    replayed: false,
    submission: { id: "submission-a", revision: 1 },
  };

  it("locks, writes, and records consumption with the canonical request receipt", async () => {
    const tx = transaction();
    tx.profileAccessGrant.findUnique.mockResolvedValue(activeGrant);
    tx.profileAccessGrant.updateMany.mockResolvedValue({ count: 1 });
    const submit = vi.fn().mockResolvedValue(write);

    await expect(consumeProfileAccessGrantForSubmission(tx, {
      grantId: "grant-a", nonce, chapterId, memberId, recipient,
      requestId: "request-a", payloadHash: "payload-a", submit,
    })).resolves.toEqual({ ok: true, write });

    expect(tx.$executeRaw).toHaveBeenCalledOnce();
    expect(submit).toHaveBeenCalledOnce();
    expect(tx.profileAccessGrant.updateMany).toHaveBeenCalledWith({
      where: { id: "grant-a", consumedAt: null },
      data: expect.objectContaining({
        finalSubmissionId: "submission-a",
        idempotencyKey: "request-a",
        finalPayloadHash: "payload-a",
      }),
    });
  });

  it("replays only the exact canonical request and rejects a changed replay", async () => {
    const tx = transaction();
    tx.profileAccessGrant.findUnique.mockResolvedValue({
      ...activeGrant,
      consumedAt: now,
      finalSubmissionId: "submission-a",
      idempotencyKey: "request-a",
      finalPayloadHash: "payload-a",
    });
    const replay = vi.fn().mockResolvedValue(write);

    await expect(consumeProfileAccessGrantForSubmission(tx, {
      grantId: "grant-a", nonce, chapterId, memberId, recipient,
      requestId: "request-a", payloadHash: "payload-a", submit: replay,
    })).resolves.toEqual({ ok: true, write });
    await expect(consumeProfileAccessGrantForSubmission(tx, {
      grantId: "grant-a", nonce, chapterId, memberId, recipient,
      requestId: "request-a", payloadHash: "changed", submit: replay,
    })).resolves.toEqual({ ok: false, reason: "CONFLICT" });
    expect(replay).toHaveBeenCalledOnce();
  });
});
