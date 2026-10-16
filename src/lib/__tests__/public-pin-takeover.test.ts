import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import * as pin from "../public-pin";

beforeEach(() => {
  vi.stubEnv("APP_SECRET", "synthetic-k4-only-0123456789abcdef0123456789");
  vi.stubEnv("AUTH_SECRET", "");
  vi.stubEnv("NEXTAUTH_SECRET", "");
  pin._clearAllPinRateLimits();
});
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

describe("K4 fail-closed PIN boundary", () => {
  it("refuses decryption failure instead of treating it as no PIN", async () => {
    const request = new NextRequest("http://localhost/api/public/test/members");
    const response = await pin.requirePublicPin(request, { id: "synthetic", settings: { publicPin: "enc:gcm:bad:bad:bad" } });
    expect(response?.status).toBe(401);
  });
  it.each(["", "short", " ".repeat(40)])("refuses missing or malformed secret (%#)", (secret) => {
    vi.stubEnv("APP_SECRET", secret);
    expect(() => pin.encryptPin("1234")).toThrow();
    expect(() => pin.createSignedPublicPinCookie("synthetic")).toThrow();
    expect(pin.verifyPublicPinCookie("synthetic:9999999999999:bad", "synthetic")).toBe(false);
  });
  it("never accepts caller-supplied encrypted text as an already encrypted PIN", () => {
    const value = "enc:gcm:fake";
    expect(pin.decryptPin(pin.encryptPin(value))).toBe(value);
  });
  it("R&T policy refuses access even without a configured PIN", async () => {
    expect((await pin.requirePublicPin(new NextRequest("http://localhost"), { id: "synthetic", settings: {} }, { requireConfiguredPin: true }))?.status).toBe(401);
  });
  it("blocks the sixth request including a correct PIN, normalizes case, expires at ten minutes", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-10-13T16:00:00Z"));
    for (let i = 0; i < 5; i++) pin.recordFailedPinAttempt("203.0.113.1", "Chapter");
    expect(pin.checkPinRateLimit("203.0.113.1", "CHAPTER").allowed).toBe(false);
    vi.advanceTimersByTime(600000);
    expect(pin.checkPinRateLimit("203.0.113.1", "chapter").allowed).toBe(true);
  });
  it("ignores spoofable headers until an explicit trusted ingress contract is configured", () => {
    vi.stubEnv("PUBLIC_PIN_IP_HEADER", "");
    expect(pin.getClientIp(new NextRequest("http://localhost", { headers: { "x-forwarded-for": "1.2.3.4", "cf-connecting-ip": "5.6.7.8", "x-real-ip": "9.8.7.6" } }))).toBe("unknown");
  });
  it("uses only the configured overwritten single-IP header and rejects lists/invalid IPs", () => {
    vi.stubEnv("PUBLIC_PIN_IP_HEADER", "x-real-ip");
    const req = (value: string) => new NextRequest("http://localhost", { headers: { "x-real-ip": value, "x-forwarded-for": "1.2.3.4" } });
    expect(pin.getClientIp(req("203.0.113.9"))).toBe("203.0.113.9");
    expect(pin.getClientIp(req("203.0.113.9, 1.2.3.4"))).toBe("unknown");
    expect(pin.getClientIp(req("not-an-ip"))).toBe("unknown");
  });
  it("refuses signed expired and cross-chapter cookies", () => {
    vi.useFakeTimers(); vi.setSystemTime(1000000);
    const cookie = pin.createSignedPublicPinCookie("synthetic");
    expect(pin.verifyPublicPinCookie(cookie, "other")).toBe(false);
    vi.advanceTimersByTime(12 * 3600000);
    expect(pin.verifyPublicPinCookie(cookie, "synthetic")).toBe(false);
  });
});
