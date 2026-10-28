import { NextRequest, NextResponse } from "next/server";
import { bootstrapOnboardingAttempt, OnboardingAttemptSessionError, setOnboardingAttemptCookie } from "@/lib/billing/onboarding-attempt-session";

const EMPTY_BODY_ERROR = "Bootstrap and restart require an empty body";
const MAX_EMPTY_READS = 16;
const READ_DEADLINE_MS = 1_000;

function emptyBodyRequired() {
  return NextResponse.json({ error: EMPTY_BODY_ERROR }, { status: 400 });
}

/**
 * True only when the body is provably empty: no body, or a stream that ends with zero bytes.
 * Never buffers or decodes. Fails closed on errors, too many reads, or a stalled stream.
 */
async function bodyIsProvablyEmpty(request: NextRequest): Promise<boolean> {
  if (request.bodyUsed) return false; // already (partly) read elsewhere: can't prove it was empty
  const body = request.body;
  if (body === null) return true;
  let reader: ReadableStreamDefaultReader<Uint8Array>;
  try {
    reader = body.getReader();
  } catch {
    return false; // locked or already read
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), READ_DEADLINE_MS);
  });
  try {
    for (let reads = 0; reads < MAX_EMPTY_READS; reads++) {
      const read = reader.read();
      read.catch(() => {}); // a read still pending after the deadline must not become an unhandled rejection
      const result = await Promise.race([read, deadline]);
      if (result === "timeout") return false;
      if (result.done) return true;
      if (result.value && result.value.byteLength > 0) return false;
    }
    return false; // 16 empty chunks and still no end: can't prove it's empty
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    reader.cancel().catch(() => {}); // deliberately NOT awaited: a cancel can hang
    try { reader.releaseLock(); } catch { /* ignore */ }
  }
}

async function rejectUnsafeRequest(request: NextRequest): Promise<NextResponse | undefined> {
  const expectedOrigin = process.env.NEXTAUTH_URL ? new URL(process.env.NEXTAUTH_URL).origin : request.nextUrl.origin;
  if (request.headers.get("origin") !== expectedOrigin || (request.headers.has("sec-fetch-site") && request.headers.get("sec-fetch-site") !== "same-origin")) return NextResponse.json({ error: "Same-origin request required" }, { status: 403 });
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && !/^0+$/.test(contentLength.trim())) return emptyBodyRequired(); // positive or malformed; "0", "00" pass
  if (!(await bodyIsProvablyEmpty(request))) return emptyBodyRequired();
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
