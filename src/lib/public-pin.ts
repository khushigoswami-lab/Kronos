import crypto from "crypto";
import { isIP } from "node:net";
import { NextRequest, NextResponse } from "next/server";

export const PUBLIC_PIN_COOKIE_MAX_AGE = 12 * 60 * 60; // 12 hours in seconds

const MAX_WRONG_ATTEMPTS = 5;
const RATE_WINDOW_MS = 10 * 60 * 1000; // 10 minutes

function getSecretKey(): string {
  const secret = process.env.APP_SECRET ?? process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32 || secret.trim() !== secret || new Set(secret).size < 8) {
    throw new Error("Public PIN secret is unavailable or invalid");
  }
  return secret;
}

function getAesKey(): Buffer {
  return crypto.createHash("sha256").update(getSecretKey()).digest();
}

/**
 * Encrypt a plain PIN string at rest using AES-256-GCM.
 */
export function encryptPin(plainText: string): string {
  if (!plainText) return "";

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
 * Decrypt authenticated ciphertext; throw on invalid configuration or ciphertext.
 * Retained legacy plaintext is readable and is encrypted on supported PIN writes.
 */
export function decryptPin(storedText: string): string {
  getSecretKey();
  if (!storedText) return "";
  if (!storedText.startsWith("enc:")) return storedText;

  try {
    const parts = storedText.split(":");
    if (parts.length !== 5 || parts[1] !== "gcm" || !/^[a-f0-9]{24}$/.test(parts[2]) ||
        !/^[a-f0-9]{32}$/.test(parts[3]) || !/^(?:[a-f0-9]{2})+$/.test(parts[4])) {
      throw new Error("Invalid encrypted PIN");
    }

    const iv = Buffer.from(parts[2], "hex");
    const tag = Buffer.from(parts[3], "hex");
    const data = Buffer.from(parts[4], "hex");

    const key = getAesKey();
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString("utf8");
  } catch {
    throw new Error("Public PIN is unavailable");
  }
}

/**
 * Extract and decrypt the public PIN from chapter settings if present.
 */
export function getChapterPin(settings: unknown): string | null {
  if (settings == null) return null;
  if (typeof settings !== "object" || Array.isArray(settings)) throw new Error("Invalid public PIN settings");
  if (!("publicPin" in settings)) return null;
  const value = (settings as Record<string, unknown>).publicPin;
  if (value != null && typeof value !== "string") throw new Error("Invalid public PIN setting");
  const raw = (value ?? "").trim();
  if (!raw) return null;
  const pin = decryptPin(raw).trim();
  if (!pin) throw new Error("Invalid configured public PIN");
  return pin;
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
const MAX_RATE_BUCKETS = 20000;
function pruneRateBuckets(now: number): void {
  for (const [key, entry] of rateLimitMap) if (now >= entry.resetAt) rateLimitMap.delete(key);
}

export function getClientIp(request: NextRequest): string {
  // NextRequest has no authenticated peer address. Only trust a SINGLE header
  // explicitly configured as overwritten by an ingress that blocks direct app access.
  // Never use the client-controlled leftmost X-Forwarded-For value.
  const header = process.env.PUBLIC_PIN_IP_HEADER;
  if (header !== "cf-connecting-ip" && header !== "x-real-ip") return "unknown";
  const value = request.headers.get(header)?.trim() ?? "";
  if (!isIP(value)) return "unknown";
  // URL canonicalizes IPv6 spelling so expanded/compressed forms share a bucket.
  return isIP(value) === 6 ? new URL(`http://[${value}]/`).hostname.toLowerCase() : value;
}

/** Encrypt every supported incoming PIN write, including super-admin settings JSON. */
export function preparePublicPinSettings(
  existing: unknown,
  incoming?: Record<string, unknown>,
  publicPin?: string | null,
): Record<string, unknown> {
  const retained = existing && typeof existing === "object" && !Array.isArray(existing) ? existing as Record<string, unknown> : {};
  const merged = { ...retained, ...incoming };
  const supplied = publicPin !== undefined || Boolean(incoming && Object.hasOwn(incoming, "publicPin"));
  const value = publicPin !== undefined ? publicPin : merged.publicPin;
  if (value == null || value === "") return { ...merged, ...(Object.hasOwn(merged, "publicPin") || supplied ? { publicPin: null } : {}) };
  if (typeof value !== "string") throw new Error("Invalid public PIN setting");
  if (supplied) {
    if (value.length > 20) throw new Error("Invalid public PIN length");
    merged.publicPin = value.trim() ? encryptPin(value.trim()) : null;
  } else {
    // Preserve authenticated ciphertext; upgrade retained legacy plaintext on this authorized write.
    decryptPin(value);
    merged.publicPin = value.startsWith("enc:gcm:") ? value : encryptPin(value);
  }
  return merged;
}

function rateKey(ip: string, token: string): string {
  return JSON.stringify([ip.toLowerCase(), token.trim().toLowerCase()]);
}

export function checkPinRateLimit(
  ip: string,
  token: string
): { allowed: boolean; remaining: number } {
  const key = rateKey(ip, token);
  const now = Date.now();
  if (rateLimitMap.size >= MAX_RATE_BUCKETS) pruneRateBuckets(now);
  const entry = rateLimitMap.get(key);

  if (!entry || now >= entry.resetAt) {
    return { allowed: rateLimitMap.size < MAX_RATE_BUCKETS, remaining: rateLimitMap.size < MAX_RATE_BUCKETS ? MAX_WRONG_ATTEMPTS : 0 };
  }
  if (entry.attempts >= MAX_WRONG_ATTEMPTS) {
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
  const key = rateKey(ip, token);
  const now = Date.now();
  if (!rateLimitMap.has(key) && rateLimitMap.size >= MAX_RATE_BUCKETS) {
    pruneRateBuckets(now);
    if (rateLimitMap.size >= MAX_RATE_BUCKETS) return { allowed: false, count: MAX_WRONG_ATTEMPTS + 1 };
  }
  let entry = rateLimitMap.get(key);

  if (!entry || now >= entry.resetAt) {
    entry = { attempts: 1, resetAt: now + RATE_WINDOW_MS };
  } else {
    entry.attempts++;
  }
  rateLimitMap.set(key, entry);

  return { allowed: entry.attempts <= MAX_WRONG_ATTEMPTS, count: entry.attempts };
}

export function resetPinRateLimit(ip: string, token: string): void {
  const key = rateKey(ip, token);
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
  if (!/^\d{13}$/.test(expStr) || !Number.isSafeInteger(exp) || exp <= Date.now() ||
      exp > Date.now() + PUBLIC_PIN_COOKIE_MAX_AGE * 1000) return false;

  const payload = `${cid}:${expStr}`;
  try {
  const expectedSig = crypto
    .createHmac("sha256", getSecretKey())
    .update(payload)
    .digest("hex");

  return timingSafeCompare(sig, expectedSig);
  } catch { return false; }
}

type CookieGetter = {
  get: (name: string) => { value?: string } | undefined;
};

type PublicPinPolicy = { requireConfiguredPin?: boolean };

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
  chapter: { id: string; settings?: unknown },
  policy: PublicPinPolicy = {},
): Promise<NextResponse | null> {
  if (!canAccessPublicChapter(request, chapter, policy)) {
    return NextResponse.json(
      { error: "PIN authentication required" },
      { status: 401 }
    );
  }

  return null;
}

/** Legacy public pages remain open without a PIN; R&T explicitly requires one.
 * Invalid settings/encryption never become an unconfigured, open chapter.
 */
export function canAccessPublicChapter(
  cookieStore: CookieGetter | NextRequest,
  chapter: { id: string; settings?: unknown },
  policy: PublicPinPolicy = {},
): boolean {
  try {
    const pin = getChapterPin(chapter.settings);
    if (!pin) return !policy.requireConfiguredPin;
    return isPublicPinVerified(cookieStore, chapter.id);
  } catch { return false; }
}

/** Legacy personal profile tokens may resolve chapter authority, never member PII before PIN. */
export async function requirePublicProfilePin(
  request: NextRequest,
  token: string,
  db: { memberProfile: { findUnique: (args: { where: { profileToken: string }; select: { member: { select: { chapter: { select: { id: true; settings: true } } } } } }) => Promise<{ member: { chapter: { id: string; settings: unknown } } } | null> } },
): Promise<NextResponse | null> {
  const scope = await db.memberProfile.findUnique({
    where: { profileToken: token },
    select: { member: { select: { chapter: { select: { id: true, settings: true } } } } },
  });
  if (!scope) return NextResponse.json({ error: "Profile not found" }, { status: 404 });
  return requirePublicPin(request, scope.member.chapter);
}
