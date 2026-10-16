import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  encryptPin,
  decryptPin,
  getChapterPin,
  timingSafeCompare,
  checkPinRateLimit,
  recordFailedPinAttempt,
  resetPinRateLimit,
  _clearAllPinRateLimits,
  createSignedPublicPinCookie,
  verifyPublicPinCookie,
  isPublicPinVerified,
  requirePublicPin,
  getPublicPinCookieName,
} from "../public-pin";

beforeEach(() => vi.stubEnv("APP_SECRET", "synthetic-k4-only-0123456789abcdef0123456789"));
afterEach(() => vi.unstubAllEnvs());

describe("public-pin encryption and decryption", () => {
  it("encrypts and decrypts a PIN string", () => {
    const original = "1234";
    const encrypted = encryptPin(original);
    expect(encrypted).toMatch(/^enc:gcm:/);
    expect(encrypted).not.toBe(original);

    const decrypted = decryptPin(encrypted);
    expect(decrypted).toBe(original);
  });

  it("handles legacy plain text PIN gracefully", () => {
    expect(decryptPin("5678")).toBe("5678");
    expect(decryptPin("")).toBe("");
  });

  it("extracts and decrypts PIN from chapter settings", () => {
    expect(getChapterPin(null)).toBeNull();
    expect(getChapterPin({})).toBeNull();
    expect(getChapterPin({ publicPin: "" })).toBeNull();

    // Plain text legacy setting
    expect(getChapterPin({ publicPin: "9999" })).toBe("9999");

    // Encrypted setting
    const encrypted = encryptPin("4321");
    expect(getChapterPin({ publicPin: encrypted })).toBe("4321");
  });
});

describe("public-pin timingSafeCompare", () => {
  it("returns true for matching strings", () => {
    expect(timingSafeCompare("1234", "1234")).toBe(true);
    expect(timingSafeCompare("long-pin-value-alpha", "long-pin-value-alpha")).toBe(true);
  });

  it("returns false for non-matching strings", () => {
    expect(timingSafeCompare("1234", "1235")).toBe(false);
    expect(timingSafeCompare("1234", "123")).toBe(false);
    expect(timingSafeCompare("1234", "12345")).toBe(false);
  });
});

describe("public-pin rate limiting (SC1)", () => {
  const ip = "192.168.1.100";
  const token = "chapter-token-1";

  beforeEach(() => {
    _clearAllPinRateLimits();
  });

  it("allows 5 failed attempts with 401, but the 6th wrong attempt is blocked with 429", () => {
    for (let i = 1; i <= 5; i++) {
      const check = checkPinRateLimit(ip, token);
      expect(check.allowed).toBe(true);
      const record = recordFailedPinAttempt(ip, token);
      expect(record.count).toBe(i);
      expect(record.allowed).toBe(true);
    }

    // 6th failed attempt
    const record6 = recordFailedPinAttempt(ip, token);
    expect(record6.count).toBe(6);
    expect(record6.allowed).toBe(false);

    // Subsequent checks fail immediately
    const checkAfter = checkPinRateLimit(ip, token);
    expect(checkAfter.allowed).toBe(false);
    expect(checkAfter.remaining).toBe(0);
  });

  it("resets rate limit on success", () => {
    recordFailedPinAttempt(ip, token);
    recordFailedPinAttempt(ip, token);
    resetPinRateLimit(ip, token);

    const check = checkPinRateLimit(ip, token);
    expect(check.allowed).toBe(true);
    expect(check.remaining).toBe(5);
  });
});

describe("public-pin signed cookie sessions (SC2, SC4)", () => {
  const chapterId = "chapter-xyz-123";

  it("creates and verifies a valid signed cookie", () => {
    const cookie = createSignedPublicPinCookie(chapterId);
    expect(verifyPublicPinCookie(cookie, chapterId)).toBe(true);
  });

  it("refuses a cookie for a different chapter", () => {
    const cookie = createSignedPublicPinCookie(chapterId);
    expect(verifyPublicPinCookie(cookie, "other-chapter")).toBe(false);
  });

  it("refuses a tampered cookie (SC4)", () => {
    const cookie = createSignedPublicPinCookie(chapterId);
    const parts = cookie.split(":");
    // Tamper with payload
    const tamperedPayload = `${chapterId}:${Number(parts[1]) + 1000}:${parts[2]}`;
    expect(verifyPublicPinCookie(tamperedPayload, chapterId)).toBe(false);

    // Tamper with signature
    const tamperedSig = `${parts[0]}:${parts[1]}:badsignature12345`;
    expect(verifyPublicPinCookie(tamperedSig, chapterId)).toBe(false);
  });

  it("refuses an expired cookie", () => {
    // Expired timestamp
    const expiredPayload = `${chapterId}:${Date.now() - 1000}`;
    const cookie = `${expiredPayload}:somesig`;
    expect(verifyPublicPinCookie(cookie, chapterId)).toBe(false);
  });
});

describe("requirePublicPin route helper (SC3)", () => {
  const chapterId = "chapter-test-id";

  it("keeps legacy public access open when chapter has no configured PIN", async () => {
    const req = new NextRequest("http://localhost/api/public/test/scores");
    const result = await requirePublicPin(req, { id: chapterId, settings: {} });
    expect(result).toBeNull();
  });

  it("blocks access with 401 when chapter has PIN but request has no cookie", async () => {
    const req = new NextRequest("http://localhost/api/public/test/scores");
    const result = await requirePublicPin(req, { id: chapterId, settings: { publicPin: "1234" } });
    expect(result).not.toBeNull();
    expect(result?.status).toBe(401);
    const body = await result?.json();
    expect(body.error).toBe("PIN authentication required");
  });

  it("blocks access with 401 when cookie is tampered or invalid", async () => {
    const cookieName = getPublicPinCookieName(chapterId);
    const req = new NextRequest("http://localhost/api/public/test/scores", {
      headers: { cookie: `${cookieName}=invalid-cookie-token` },
    });
    const result = await requirePublicPin(req, { id: chapterId, settings: { publicPin: "1234" } });
    expect(result).not.toBeNull();
    expect(result?.status).toBe(401);
  });

  it("allows access when valid signed cookie is present", async () => {
    const cookieName = getPublicPinCookieName(chapterId);
    const cookieValue = createSignedPublicPinCookie(chapterId);
    const req = new NextRequest("http://localhost/api/public/test/scores", {
      headers: { cookie: `${cookieName}=${cookieValue}` },
    });
    const result = await requirePublicPin(req, { id: chapterId, settings: { publicPin: "1234" } });
    expect(result).toBeNull();
  });
});
