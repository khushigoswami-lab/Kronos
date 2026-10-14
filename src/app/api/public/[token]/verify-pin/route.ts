import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import {
  checkPinRateLimit,
  recordFailedPinAttempt,
  resetPinRateLimit,
  getClientIp,
  timingSafeCompare,
  getChapterPin,
  createSignedPublicPinCookie,
  getPublicPinCookieName,
  PUBLIC_PIN_COOKIE_MAX_AGE,
} from "@/lib/public-pin";

type RouteParams = { params: Promise<{ token: string }> };

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { token } = await params;
    const body = await request.json().catch(() => ({}));
    const { pin } = body;

    const ip = getClientIp(request);
    const rateCheck = checkPinRateLimit(ip, token);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: "Too many failed attempts. Please try again later." },
        { status: 429 }
      );
    }

    if (!pin || typeof pin !== "string" || !pin.trim()) {
      return NextResponse.json({ error: "PIN is required" }, { status: 400 });
    }

    const chapter = await resolveChapterByToken(token);
    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const correctPin = getChapterPin(chapter.settings);

    // If chapter has no PIN configured, verification succeeds
    if (!correctPin) {
      return NextResponse.json({ success: true });
    }

    const matches = timingSafeCompare(pin.trim(), correctPin.trim());
    if (!matches) {
      const record = recordFailedPinAttempt(ip, token);
      if (!record.allowed) {
        return NextResponse.json(
          { error: "Too many failed attempts. Please try again later." },
          { status: 429 }
        );
      }
      return NextResponse.json({ error: "Incorrect PIN" }, { status: 401 });
    }

    // Success: reset rate limit attempts
    resetPinRateLimit(ip, token);

    const cookieValue = createSignedPublicPinCookie(chapter.id);
    const cookieName = getPublicPinCookieName(chapter.id);

    const res = NextResponse.json({ success: true });
    res.cookies.set(cookieName, cookieValue, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: PUBLIC_PIN_COOKIE_MAX_AGE,
      secure: process.env.NODE_ENV === "production",
    });

    return res;
  } catch (error) {
    console.error("Error verifying PIN:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
