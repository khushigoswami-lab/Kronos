import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";

export const PUBLIC_PIN_COOKIE_MAX_AGE = 12 * 60 * 60; // 12 hours in seconds

const MAX_WRONG_ATTEMPTS = 5;
const RATE_WINDOW_MS = 10 * 60 * 1000; // 10 minutes

function getSecretKey(): string {
  return (
    process.env.APP_SECRET ||
    process.env.AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    "kronos-public-pin-encryption-key-fallback-32chars"
  );
}

function getAesKey(): Buffer {
  return crypto.createHash("sha256").update(getSecretKey()).digest();
}

/**
 * Encrypt a plain PIN string at rest using AES-256-GCM.
 */
export function encryptPin(plainText: string): string {
  if (!plainText) return "";
  if (plainText.startsWith("enc:gcm:")) return plainText;

  const key = getAesKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plainText, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return `enc:gcm:${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

/**
 * Decrypt a stored PIN string. If the string is not encrypted (legacy plain text),
 * it is returned as-is for backward compatibility.
 */
export function decryptPin(storedText: string): string {
  if (!storedText) return "";
  if (!storedText.startsWith("enc:gcm:")) return storedText;

  try {
    const parts = storedText.split(":");
    if (parts.length !== 5) return storedText;

    const iv = Buffer.from(parts[2], "hex");
    const tag = Buffer.from(parts[3], "hex");
    const data = Buffer.from(parts[4], "hex");

    const key = getAesKey();
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString("utf8");
  } catch (error) {
    console.error("Error decrypting public PIN:", error);
    return "";
  }
}

/**
 * Extract and decrypt the public PIN from chapter settings if present.
 */
export function getChapterPin(settings: unknown): string | null {
  if (!settings || typeof settings !== "object" || !("publicPin" in settings)) {
    return null;
  }
  const raw = String((settings as Record<string, unknown>).publicPin ?? "").trim();
  if (!raw) return null;
  const pin = decryptPin(raw).trim();
  return pin || null;
}

/**
 * Timing-safe string comparison to prevent timing side-channel attacks.
 */
export function timingSafeCompare(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a).digest();
  const hashB = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

// In-memory rate limiting map for wrong PIN attempts
interface RateLimitEntry {
  attempts: number;
  resetAt: number;
}
const rateLimitMap = new Map<string, RateLimitEntry>();

export function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return (
    request.headers.get("x-real-ip") ||
    request.headers.get("cf-connecting-ip") ||
    "127.0.0.1"
  );
}

export function checkPinRateLimit(
  ip: string,
  token: string
): { allowed: boolean; remaining: number } {
  const key = `${ip}:${token}`;
  const now = Date.now();
  const entry = rateLimitMap.get(key);

  if (!entry || now > entry.resetAt) {
    return { allowed: true, remaining: MAX_WRONG_ATTEMPTS };
  }
  if (entry.attempts > MAX_WRONG_ATTEMPTS) {
    return { allowed: false, remaining: 0 };
  }
  return {
    allowed: true,
    remaining: Math.max(0, MAX_WRONG_ATTEMPTS - entry.attempts),
  };
}

export function recordFailedPinAttempt(
  ip: string,
  token: string
): { allowed: boolean; count: number } {
  const key = `${ip}:${token}`;
  const now = Date.now();
  let entry = rateLimitMap.get(key);

  if (!entry || now > entry.resetAt) {
    entry = { attempts: 1, resetAt: now + RATE_WINDOW_MS };
  } else {
    entry.attempts++;
  }
  rateLimitMap.set(key, entry);

  return { allowed: entry.attempts <= MAX_WRONG_ATTEMPTS, count: entry.attempts };
}

export function resetPinRateLimit(ip: string, token: string): void {
  const key = `${ip}:${token}`;
  rateLimitMap.delete(key);
}

/** Clear all rate limits (useful for testing) */
export function _clearAllPinRateLimits(): void {
  rateLimitMap.clear();
}

export function getPublicPinCookieName(chapterId: string): string {
  return `public_pin_auth_${chapterId}`;
}

/**
 * Creates a signed cookie value for a chapter PIN session.
 */
export function createSignedPublicPinCookie(chapterId: string): string {
  const exp = Date.now() + PUBLIC_PIN_COOKIE_MAX_AGE * 1000;
  const payload = `${chapterId}:${exp}`;
  const sig = crypto
    .createHmac("sha256", getSecretKey())
    .update(payload)
    .digest("hex");
  return `${payload}:${sig}`;
}

/**
 * Verifies a signed cookie value for a specific chapter.
 */
export function verifyPublicPinCookie(
  cookieValue: string | undefined | null,
  chapterId: string
): boolean {
  if (!cookieValue || typeof cookieValue !== "string") return false;

  const parts = cookieValue.split(":");
  if (parts.length !== 3) return false;

  const [cid, expStr, sig] = parts;
  if (cid !== chapterId) return false;

  const exp = Number(expStr);
  if (isNaN(exp) || exp < Date.now()) return false;

  const payload = `${cid}:${expStr}`;
  const expectedSig = crypto
    .createHmac("sha256", getSecretKey())
    .update(payload)
    .digest("hex");

  return timingSafeCompare(sig, expectedSig);
}

type CookieGetter = {
  get: (name: string) => { value?: string } | undefined;
};

/**
 * Checks if the request or cookies has a valid PIN session for the chapter.
 */
export function isPublicPinVerified(
  cookiesOrRequest: CookieGetter | NextRequest,
  chapterId: string
): boolean {
  const cookieName = getPublicPinCookieName(chapterId);
  const cookieValue =
    "cookies" in cookiesOrRequest
      ? cookiesOrRequest.cookies.get(cookieName)?.value
      : cookiesOrRequest.get(cookieName)?.value;

  return verifyPublicPinCookie(cookieValue, chapterId);
}

/**
 * Route protection helper: checks whether the chapter requires a PIN and whether
 * a valid signed cookie session is present.
 * Returns null if allowed, or a 401 NextResponse if blocked.
 */
export async function requirePublicPin(
  request: NextRequest,
  chapter: { id: string; settings?: unknown }
): Promise<NextResponse | null> {
  const pin = getChapterPin(chapter.settings);
  if (!pin) {
    return null; // No PIN configured on chapter
  }

  if (!isPublicPinVerified(request, chapter.id)) {
    return NextResponse.json(
      { error: "PIN authentication required" },
      { status: 401 }
    );
  }

  return null;
}
