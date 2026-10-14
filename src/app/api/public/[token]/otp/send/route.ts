import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { sendOtp } from "@/lib/otp";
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
  if (typeof memberId !== "string" || memberId.length === 0) {
    return NextResponse.json({ error: "memberId is required" }, { status: 400 });
  }

  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id },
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
    return NextResponse.json({ otpRequired: false });
  }

  // The server is the only recipient authority. Supplying an address is not
  // an alternate recovery path and must never change who receives the code.
  if (body?.email !== undefined) {
    return NextResponse.json({ error: "OTP recipient is managed by the chapter" }, { status: 400 });
  }
  const recipient = resolveTrustedProfileOtpRecipient(member.email);
  if (!recipient) {
    return NextResponse.json(
      { error: "No trusted email address is available. Please contact your chapter administrator." },
      { status: 400 },
    );
  }

  try {
    await sendOtp(memberId, recipient, `${member.firstName} ${member.lastName}`);
  } catch (error) {
    if (error instanceof Error && error.message.includes("Too many")) {
      return NextResponse.json({ error: error.message }, { status: 429 });
    }
    console.error("Failed to send OTP email:", error);
    return NextResponse.json(
      { error: "Failed to send verification email. Please check your email configuration or try again." },
      { status: 500 },
    );
  }

  const maskedEmail = recipient.replace(
    /(.{1,2})(.*)(@.*)/,
    (_: string, start: string, middle: string, domain: string) =>
      start + "*".repeat(Math.min(middle.length, 5)) + domain,
  );
  return NextResponse.json({ otpRequired: true, maskedEmail });
}
