import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { hashOtp } from "@/lib/otp";
import {
  hashProfileAccessGrantNonce,
  hashProfileAccessGrantRecipient,
  PROFILE_ACCESS_GRANT_PURPOSE,
  PROFILE_ACCESS_GRANT_TTL_SECONDS,
  profileAccessGrantNonceMatches,
  profileAccessGrantRecipientMatches,
} from "@/lib/profile-access-grant";
import type {
  ProfileSubmissionWriteSuccess,
  ProfileWriteConflict,
} from "@/lib/profile-preservation";

type OtpGrantIssueTransaction = {
  profileOtp: {
    findFirst(args: any): Promise<{ id: string } | null>;
    updateMany(args: any): Promise<{ count: number }>;
    deleteMany(args: any): Promise<{ count: number }>;
  };
  profileAccessGrant: {
    create(args: any): Promise<{ id: string; expiresAt: Date }>;
  };
};

export type ProfileAccessGrantRecord = {
  id: string;
  chapterId: string;
  memberId: string;
  purpose: string;
  recipientHash: string;
  nonceHash: string;
  expiresAt: Date;
  consumedAt: Date | null;
  finalSubmissionId?: string | null;
  idempotencyKey?: string | null;
  finalPayloadHash?: string | null;
};

export type ProfileAccessGrantValidation =
  | { ok: true }
  | { ok: false; reason: "FOREIGN" | "EXPIRED" | "CONSUMED" | "RECIPIENT_CHANGED" | "NONCE_MISMATCH" };

export type ProfileAccessGrantIssue =
  | { ok: true; grantId: string; expiresAt: Date }
  | { ok: false; reason: "INVALID_OTP" };

function plusGrantTtl(now: Date): Date {
  return new Date(now.getTime() + PROFILE_ACCESS_GRANT_TTL_SECONDS * 1000);
}

export function newProfileAccessGrantNonce(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * Called inside the OTP verification transaction. The conditional update is
 * what makes two concurrent verifiers race safely for the same 10-minute
 * code; the unique profileOtpId index is an additional database backstop.
 */
export async function issueProfileAccessGrant(
  tx: OtpGrantIssueTransaction,
  input: {
    chapterId: string;
    memberId: string;
    recipient: string;
    otpCode: string;
    now?: Date;
    grantId: string;
    nonce: string;
  },
): Promise<ProfileAccessGrantIssue> {
  const now = input.now ?? new Date();
  const otp = await tx.profileOtp.findFirst({
    where: {
      memberId: input.memberId,
      codeHash: hashOtp(input.otpCode),
      email: input.recipient,
      verified: false,
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  if (!otp) return { ok: false, reason: "INVALID_OTP" };

  const claimed = await tx.profileOtp.updateMany({
    where: { id: otp.id, verified: false, expiresAt: { gt: now } },
    data: { verified: true },
  });
  if (claimed.count !== 1) return { ok: false, reason: "INVALID_OTP" };

  const grant = await tx.profileAccessGrant.create({
    data: {
      id: input.grantId,
      chapterId: input.chapterId,
      memberId: input.memberId,
      profileOtpId: otp.id,
      purpose: PROFILE_ACCESS_GRANT_PURPOSE,
      recipientHash: hashProfileAccessGrantRecipient(input.recipient),
      nonceHash: hashProfileAccessGrantNonce(input.nonce),
      expiresAt: plusGrantTtl(now),
    },
    select: { id: true, expiresAt: true },
  });
  return { ok: true, grantId: grant.id, expiresAt: grant.expiresAt };
}

/** Validate stored bindings; policy evaluation and nested member lookup occur first. */
export function validateProfileAccessGrant(input: {
  record: ProfileAccessGrantRecord;
  nonce: string;
  chapterId: string;
  memberId: string;
  recipient: string;
  now?: Date;
  allowConsumed?: boolean;
}): ProfileAccessGrantValidation {
  const now = input.now ?? new Date();
  const { record } = input;
  if (
    record.chapterId !== input.chapterId ||
    record.memberId !== input.memberId ||
    record.purpose !== PROFILE_ACCESS_GRANT_PURPOSE
  ) {
    return { ok: false, reason: "FOREIGN" };
  }
  if (!profileAccessGrantNonceMatches(input.nonce, record.nonceHash)) {
    return { ok: false, reason: "NONCE_MISMATCH" };
  }
  if (!profileAccessGrantRecipientMatches(input.recipient, record.recipientHash)) {
    return { ok: false, reason: "RECIPIENT_CHANGED" };
  }
  if (record.expiresAt.getTime() <= now.getTime()) return { ok: false, reason: "EXPIRED" };
  if (record.consumedAt && !input.allowConsumed) return { ok: false, reason: "CONSUMED" };
  return { ok: true };
}

/**
 * Retention guard for a future scheduled cleanup: OTPs referenced by either a
 * live or consumed grant remain immutable audit evidence and are never pruned.
 */
export async function pruneExpiredUnreferencedProfileOtps(
  tx: Pick<OtpGrantIssueTransaction, "profileOtp">,
  now: Date = new Date(),
): Promise<{ count: number }> {
  return tx.profileOtp.deleteMany({
    where: {
      expiresAt: { lte: now },
      profileAccessGrants: { none: {} },
    },
  });
}

type SubmissionGrantTransaction = {
  $executeRaw(query: Prisma.Sql): Promise<unknown>;
  profileAccessGrant: {
    findUnique(args: any): Promise<ProfileAccessGrantRecord | null>;
    updateMany(args: any): Promise<{ count: number }>;
  };
};

export type ConsumedSubmissionGrant =
  | { ok: true; write: ProfileSubmissionWriteSuccess | ProfileWriteConflict }
  | { ok: false; reason: "FOREIGN" | "EXPIRED" | "CONSUMED" | "RECIPIENT_CHANGED" | "NONCE_MISMATCH" | "CONFLICT" };

/**
 * Lock a grant before invoking D's member-locked canonical submission service.
 * The fixed order (grant then member) serializes concurrent final submits from
 * the same browser grant without weakening D's revision/idempotency contract.
 */
async function lockProfileAccessGrant(tx: SubmissionGrantTransaction, grantId: string): Promise<void> {
  await tx.$executeRaw(
    Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${`profile-access-grant:${grantId}`}, 0))`,
  );
}

/**
 * Consume an edit grant in the exact transaction as D's canonical profile
 * receipt. A retry with the stored request ID and canonical payload hash first
 * replays the D receipt; a changed replay conflicts and a fresh write cannot
 * reuse the consumed grant.
 */
export async function consumeProfileAccessGrantForSubmission(
  tx: SubmissionGrantTransaction,
  input: {
    grantId: string;
    nonce: string;
    chapterId: string;
    memberId: string;
    recipient: string;
    requestId: string;
    payloadHash: string;
    submit(): Promise<ProfileSubmissionWriteSuccess | ProfileWriteConflict>;
  },
): Promise<ConsumedSubmissionGrant> {
  await lockProfileAccessGrant(tx, input.grantId);
  const grant = await tx.profileAccessGrant.findUnique({
    where: { id: input.grantId },
    select: {
      id: true,
      chapterId: true,
      memberId: true,
      purpose: true,
      recipientHash: true,
      nonceHash: true,
      expiresAt: true,
      consumedAt: true,
      finalSubmissionId: true,
      idempotencyKey: true,
      finalPayloadHash: true,
    },
  });
  if (!grant) return { ok: false, reason: "EXPIRED" };

  const validation = validateProfileAccessGrant({
    record: grant,
    nonce: input.nonce,
    chapterId: input.chapterId,
    memberId: input.memberId,
    recipient: input.recipient,
    allowConsumed: true,
  });
  if (!validation.ok) return validation;

  if (grant.consumedAt) {
    if (
      grant.idempotencyKey !== input.requestId ||
      grant.finalPayloadHash !== input.payloadHash ||
      !grant.finalSubmissionId
    ) {
      return { ok: false, reason: "CONFLICT" };
    }
    const replay = await input.submit();
    if (!replay.ok || replay.submission.id !== grant.finalSubmissionId) {
      return { ok: false, reason: "CONFLICT" };
    }
    return { ok: true, write: replay };
  }

  const write = await input.submit();
  if (!write.ok) return { ok: true, write };

  const consumed = await tx.profileAccessGrant.updateMany({
    where: { id: grant.id, consumedAt: null },
    data: {
      consumedAt: new Date(),
      finalSubmissionId: write.submission.id,
      idempotencyKey: input.requestId,
      finalPayloadHash: input.payloadHash,
    },
  });
  if (consumed.count !== 1) return { ok: false, reason: "CONFLICT" };
  return { ok: true, write };
}
