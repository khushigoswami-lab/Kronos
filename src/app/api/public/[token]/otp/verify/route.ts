import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import {
  createProfileAccessGrantCookie,
  getProfileAccessSigningKey,
} from "@/lib/profile-access-grant";
import {
  issueProfileAccessGrant,
  newProfileAccessGrantNonce,
} from "@/lib/profile-access-grant-service";
import { getProfileOtpPolicy, resolveTrustedProfileOtpRecipient } from "@/lib/profile-otp-policy";
import { resolvePublicProfileAliasForScopedMember } from "@/lib/profile-consolidation-route-adapter";

import { requirePublicPin } from "@/lib/public-pin";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Invalid token" }, { status: 404 });
  }

  const pinCheck = await requirePublicPin(request, chapter);
  if (pinCheck) return pinCheck;

  const body = await request.json().catch(() => null);
  const memberId = body?.memberId;
  const code = body?.code;
  if (typeof memberId !== "string" || typeof code !== "string" || code.length === 0) {
    return NextResponse.json({ error: "memberId and code are required" }, { status: 400 });
  }

  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id },
    select: { id: true, email: true, status: true },
  });
  if (!member) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }
  const alias = await resolvePublicProfileAliasForScopedMember({
    sourceChapterId: chapter.id,
    sourceMemberId: memberId,
  }, prisma);
  if (alias.kind === "CANONICAL_REDIRECT") {
    return NextResponse.json({
      error: "This profile has moved to its canonical member record",
      canonicalUrl: alias.canonicalUrl,
      requiresCanonicalOtpReverification: true,
    }, { status: 409 });
  }
  if (member.status !== "ACTIVE") {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }
  if (!getProfileOtpPolicy(chapter.settings).required) {
    return NextResponse.json({ verified: true, otpRequired: false });
  }

  const signingKey = getProfileAccessSigningKey();
  if (!signingKey) {
    return NextResponse.json({ error: "Profile verification is temporarily unavailable" }, { status: 503 });
  }
  const recipient = resolveTrustedProfileOtpRecipient(member.email);
  if (!recipient) {
    return NextResponse.json({ error: "No trusted email address is available" }, { status: 400 });
  }

  const nonce = newProfileAccessGrantNonce();
  const issued = await prisma.$transaction((tx) => issueProfileAccessGrant(tx, {
    chapterId: chapter.id,
    memberId,
    recipient,
    otpCode: code,
    grantId: randomUUID(),
    nonce,
  }));
  if (!issued.ok) {
    return NextResponse.json({ error: "Invalid or expired OTP" }, { status: 401 });
  }

  const cookie = createProfileAccessGrantCookie({
    grantId: issued.grantId,
    nonce,
    signingKey,
  });
  if (!cookie) {
    return NextResponse.json({ error: "Profile verification is temporarily unavailable" }, { status: 503 });
  }

  const response = NextResponse.json({ verified: true, otpRequired: true });
  response.cookies.set(cookie.name, cookie.value, cookie.options);
  return response;
}
