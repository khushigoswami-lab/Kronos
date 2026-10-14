import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";
import { _clearAllPinRateLimits, encryptPin } from "@/lib/public-pin";

vi.mock("@/lib/public-token", () => ({
  resolveChapterByToken: vi.fn(),
}));

import { resolveChapterByToken } from "@/lib/public-token";

describe("POST /api/public/:token/verify-pin", () => {
  const token = "chapter-token-xyz";
  const chapterId = "chapter-123";
  const params = { params: Promise.resolve({ token }) };

  function makeRequest(body: unknown, ip = "10.0.0.1"): NextRequest {
    return new NextRequest(`http://localhost/api/public/${token}/verify-pin`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": ip,
      },
      body: JSON.stringify(body),
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    _clearAllPinRateLimits();
  });

  it("returns 400 if pin is missing", async () => {
    const res = await POST(makeRequest({}), params);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("PIN is required");
  });

  it("returns 404 if chapter is not found", async () => {
    vi.mocked(resolveChapterByToken).mockResolvedValue(null);
    const res = await POST(makeRequest({ pin: "1234" }), params);
    expect(res.status).toBe(404);
  });

  it("succeeds if chapter has no PIN configured", async () => {
    vi.mocked(resolveChapterByToken).mockResolvedValue({
      id: chapterId,
      settings: {},
    } as any);

    const res = await POST(makeRequest({ pin: "any-pin" }), params);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
  });

  it("SC1: wrong PIN gives 401; the sixth wrong try in 10 minutes gives 429", async () => {
    vi.mocked(resolveChapterByToken).mockResolvedValue({
      id: chapterId,
      settings: { publicPin: encryptPin("5555") },
    } as any);

    // Tries 1 to 5: wrong PIN -> 401
    for (let i = 1; i <= 5; i++) {
      const res = await POST(makeRequest({ pin: "wrong" }), params);
      expect(res.status).toBe(401);
      const body = await res.json();
      expect(body.error).toBe("Incorrect PIN");
    }

    // Try 6: sixth wrong try gives 429
    const res6 = await POST(makeRequest({ pin: "wrong" }), params);
    expect(res6.status).toBe(429);
    const body6 = await res6.json();
    expect(body6.error).toBe("Too many failed attempts. Please try again later.");

    // Try 7: even with correct pin, blocked while rate-limited
    const res7 = await POST(makeRequest({ pin: "5555" }), params);
    expect(res7.status).toBe(429);
  });

  it("SC2: right PIN sets 12-hour signed httpOnly cookie and returns 200", async () => {
    vi.mocked(resolveChapterByToken).mockResolvedValue({
      id: chapterId,
      settings: { publicPin: encryptPin("7890") },
    } as any);

    const res = await POST(makeRequest({ pin: "7890" }), params);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);

    // Cookie check
    const cookie = res.cookies.get(`public_pin_auth_${chapterId}`);
    expect(cookie).toBeDefined();
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe("lax");
    expect(cookie?.maxAge).toBe(12 * 60 * 60);
    expect(cookie?.value).toContain(`${chapterId}:`);
  });
});
