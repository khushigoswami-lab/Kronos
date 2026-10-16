import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { canAccessPublicChapter, createSignedPublicPinCookie, encryptPin, getPublicPinCookieName, requirePublicPin } from "../public-pin";

beforeEach(() => vi.stubEnv("APP_SECRET", "synthetic-k41-only-0123456789abcdef0123456789"));
afterEach(() => vi.unstubAllEnvs());
const chapterId = "synthetic-k41";
const request = (cookie?: string) => new NextRequest("http://localhost/api/public/synthetic/members", { headers: cookie ? { cookie: `${getPublicPinCookieName(chapterId)}=${cookie}` } : {} });

it.each([undefined, null, {}, { publicPin: null }, { publicPin: "" }, { publicPin: "  " }])("valid absence of PIN opens legacy access but never R&T (%#)", async settings => {
  const chapter = { id: chapterId, settings };
  const stale = createSignedPublicPinCookie(chapterId);
  for (const req of [request(), request(stale)]) {
    expect(canAccessPublicChapter(req, chapter)).toBe(true);
    expect(await requirePublicPin(req, chapter)).toBeNull();
    expect(canAccessPublicChapter(req, chapter, { requireConfiguredPin: true })).toBe(false);
    expect((await requirePublicPin(req, chapter, { requireConfiguredPin: true }))?.status).toBe(401);
  }
});

it.each(["invalid", 42, false, [], { publicPin: 1234 }, { publicPin: {} }, { publicPin: "enc:gcm:bad:bad:bad" }])("malformed settings remain closed for both policies (%#)", async settings => {
  const chapter = { id: chapterId, settings };
  const req = request(createSignedPublicPinCookie(chapterId));
  expect(canAccessPublicChapter(req, chapter)).toBe(false);
  expect((await requirePublicPin(req, chapter))?.status).toBe(401);
  expect((await requirePublicPin(req, chapter, { requireConfiguredPin: true }))?.status).toBe(401);
});

it("a configured encrypted empty PIN fails closed rather than becoming legacy no-PIN", () => {
  expect(canAccessPublicChapter(request(), { id: chapterId, settings: { publicPin: encryptPin("   ") } })).toBe(false);
});

it.each([false, true])("configured PIN retains signed chapter cookie checks for strict=%s", strict => {
  const chapter = { id: chapterId, settings: { publicPin: encryptPin("1234") } }, policy = { requireConfiguredPin: strict };
  expect(canAccessPublicChapter(request(), chapter, policy)).toBe(false);
  expect(canAccessPublicChapter(request("tampered"), chapter, policy)).toBe(false);
  expect(canAccessPublicChapter(request(createSignedPublicPinCookie("other")), chapter, policy)).toBe(false);
  expect(canAccessPublicChapter(request(createSignedPublicPinCookie(chapterId)), chapter, policy)).toBe(true);
});
