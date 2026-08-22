import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { sendOtp } from "@/lib/otp";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Invalid token" }, { status: 404 });
  }

  const { memberId, email } = await request.json();

  if (!memberId) {
    return NextResponse.json({ error: "memberId is required" }, { status: 400 });
  }

  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id, status: "ACTIVE" },
  });

  if (!member) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  const memberEmail = member.email?.startsWith("pending-") ? "" : member.email;
  const targetEmail = email || memberEmail;

  // Testing escape hatch — short-circuit BEFORE the email-required guard so
  // members with a "pending-…" placeholder email can still be tested. Returns
  // the same response shape so the client OtpModal stays happy.
  if (process.env.BYPASS_PROFILE_OTP === "true") {
    console.warn(
      "[otp.bypass] OTP send bypassed (BYPASS_PROFILE_OTP=true)",
      { memberId },
    );
    const maskedSource = targetEmail || "bypassed@test";
    const masked = maskedSource.replace(
      /(.{1,2})(.*)(@.*)/,
      (_: string, start: string, middle: string, domain: string) =>
        start + "*".repeat(Math.min(middle.length, 5)) + domain,
    );
    return NextResponse.json({ maskedEmail: masked });
  }

  if (!targetEmail) {
    return NextResponse.json(
      { error: "No email address found. Please provide your email." },
      { status: 400 }
    );
  }

  try {
    await sendOtp(memberId, targetEmail, `${member.firstName} ${member.lastName}`);
  } catch (error) {
    if (error instanceof Error && error.message.includes("Too many")) {
      return NextResponse.json({ error: error.message }, { status: 429 });
    }
    console.error("Failed to send OTP email:", error);
    return NextResponse.json(
      { error: "Failed to send verification email. Please check your email configuration or try again." },
      { status: 500 }
    );
  }

  const masked = targetEmail.replace(
    /(.{1,2})(.*)(@.*)/,
    (_: string, start: string, middle: string, domain: string) =>
      start + "*".repeat(Math.min(middle.length, 5)) + domain
  );

  return NextResponse.json({ maskedEmail: masked });
}
