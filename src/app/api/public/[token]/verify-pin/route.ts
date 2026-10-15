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
    const body = await request.json().catch(() => null);
    const pin = body && typeof body === "object" && !Array.isArray(body) ? body.pin : null;

    if (!pin || typeof pin !== "string" || !pin.trim() || pin.length > 128) {
      return NextResponse.json({ error: "PIN is required" }, { status: 400 });
    }

    const chapter = await resolveChapterByToken(token);
    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const ip = getClientIp(request);
    // Slug, opaque token and historic aliases MUST share the chapter bucket.
    const rateToken = chapter.id;
    if (!checkPinRateLimit(ip, rateToken).allowed) {
      return NextResponse.json({ error: "Too many failed attempts. Please try again later." }, { status: 429 });
    }

    const correctPin = getChapterPin(chapter.settings);

    if (!correctPin) {
      return NextResponse.json({ error: "Public PIN is unavailable" }, { status: 503 });
    }

    const matches = timingSafeCompare(pin.trim(), correctPin.trim());
    if (!matches) {
      const record = recordFailedPinAttempt(ip, rateToken);
      if (!record.allowed) {
        return NextResponse.json(
          { error: "Too many failed attempts. Please try again later." },
          { status: 429 }
        );
      }
      return NextResponse.json({ error: "Incorrect PIN" }, { status: 401 });
    }

    // Success: reset rate limit attempts
    resetPinRateLimit(ip, rateToken);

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
  } catch {
    return NextResponse.json({ error: "Public PIN is unavailable" }, { status: 503 });
  }
}
