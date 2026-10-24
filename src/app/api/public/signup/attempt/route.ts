import { NextRequest, NextResponse } from "next/server";
import { bootstrapOnboardingAttempt, OnboardingAttemptSessionError, setOnboardingAttemptCookie } from "@/lib/billing/onboarding-attempt-session";

async function rejectUnsafeRequest(request: NextRequest): Promise<NextResponse | undefined> {
  const expectedOrigin = process.env.NEXTAUTH_URL ? new URL(process.env.NEXTAUTH_URL).origin : request.nextUrl.origin;
  if (request.headers.get("origin") !== expectedOrigin || (request.headers.has("sec-fetch-site") && request.headers.get("sec-fetch-site") !== "same-origin")) return NextResponse.json({ error: "Same-origin request required" }, { status: 403 });
  const contentLength = request.headers.get("content-length");
  if (contentLength && parseInt(contentLength, 10) > 0) return NextResponse.json({ error: "Bootstrap and restart require an empty body" }, { status: 400 });
  if (request.body !== null) {
    const text = await request.text().catch(() => "");
    if (text.trim().length > 0) return NextResponse.json({ error: "Bootstrap and restart require an empty body" }, { status: 400 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const rejected = await rejectUnsafeRequest(request); if (rejected) return rejected;
    const attempt = await bootstrapOnboardingAttempt(request);
    const response = NextResponse.json({ data: { attemptId: attempt.record.id, expiresAt: attempt.record.expiresAt.toISOString() } }, { status: attempt.created ? 201 : 200, headers: { "cache-control": "no-store" } });
    if (attempt.created) setOnboardingAttemptCookie(response, `${attempt.record.id}.${attempt.secret}`, attempt.record.expiresAt);
    return response;
  } catch (error) {
    if (error instanceof OnboardingAttemptSessionError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status, headers: { "cache-control": "no-store" } });
    return NextResponse.json({ error: "Signup session could not be prepared. Retry the same request." }, { status: 500, headers: { "cache-control": "no-store" } });
  }
}

/** Deliberate browser recovery only. Persistent attempts and accepted receipts survive. */
export async function DELETE(request: NextRequest) {
  const rejected = await rejectUnsafeRequest(request); if (rejected) return rejected;
  const response = NextResponse.json({ data: { restarted: true } }, { headers: { "cache-control": "no-store" } });
  setOnboardingAttemptCookie(response, "", new Date(0));
  return response;
}
