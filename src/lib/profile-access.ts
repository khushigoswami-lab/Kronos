import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getProfileAccessSigningKey,
  PROFILE_ACCESS_GRANT_COOKIE,
  readProfileAccessGrantCookie,
} from "@/lib/profile-access-grant";
import {
  type ProfileAccessGrantRecord,
  validateProfileAccessGrant,
} from "@/lib/profile-access-grant-service";
import { getProfileOtpPolicy } from "@/lib/profile-otp-policy";

type ProfileAccessAllowed = {
  ok: true;
  required: boolean;
  grant?: ProfileAccessGrantRecord;
  nonce?: string;
};

type ProfileAccessDenied = {
  ok: false;
  response: NextResponse;
};

export type ProfileAccessResult = ProfileAccessAllowed | ProfileAccessDenied;

function denied(error: string, status: number): ProfileAccessDenied {
  return { ok: false, response: NextResponse.json({ error }, { status }) };
}

/**
 * Enforce the persisted chapter policy after the caller has resolved the
 * chapter and nested active member. A foreign member stays a 404 before this
 * helper is reached; a valid cookie for a different member/chapter is 403.
 */
export async function requireProfileAccess(
  request: NextRequest,
  input: {
    chapterSettings: unknown;
    chapterId: string;
    memberId: string;
    recipient: string | null;
    allowConsumed?: boolean;
  },
): Promise<ProfileAccessResult> {
  if (!getProfileOtpPolicy(input.chapterSettings).required) {
    return { ok: true, required: false };
  }

  const signingKey = getProfileAccessSigningKey();
  if (!signingKey) {
    return denied("Profile verification is temporarily unavailable", 503);
  }
  if (!input.recipient) return denied("Profile verification is unavailable for this member", 401);

  const signed = readProfileAccessGrantCookie(
    request.cookies.get(PROFILE_ACCESS_GRANT_COOKIE)?.value,
    signingKey,
  );
  if (!signed) return denied("Profile verification is required", 401);

  const grant = await prisma.profileAccessGrant.findUnique({
    where: { id: signed.grantId },
    select: {
      id: true,
      chapterId: true,
      memberId: true,
      purpose: true,
      recipientHash: true,
      nonceHash: true,
      expiresAt: true,
      consumedAt: true,
    },
  });
  if (!grant) return denied("Profile verification is required", 401);

  const validated = validateProfileAccessGrant({
    record: grant,
    nonce: signed.nonce,
    chapterId: input.chapterId,
    memberId: input.memberId,
    recipient: input.recipient,
    allowConsumed: input.allowConsumed,
  });
  if (validated.ok) return { ok: true, required: true, grant, nonce: signed.nonce };

  if (validated.reason === "FOREIGN" || validated.reason === "NONCE_MISMATCH") {
    return denied("Profile verification is not valid for this member", 403);
  }
  return denied("Profile verification is required", 401);
}
