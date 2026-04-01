import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { verifyOtp } from "@/lib/otp";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Invalid token" }, { status: 404 });
  }

  const { memberId, code } = await request.json();

  if (!memberId || !code) {
    return NextResponse.json(
      { error: "memberId and code are required" },
      { status: 400 }
    );
  }

  const valid = await verifyOtp(memberId, code);

  if (!valid) {
    return NextResponse.json(
      { error: "Invalid or expired OTP" },
      { status: 401 }
    );
  }

  return NextResponse.json({ verified: true });
}
