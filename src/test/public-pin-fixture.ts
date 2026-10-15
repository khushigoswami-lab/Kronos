/** Explicit authenticated fixtures for pre-existing public-domain tests. Uses real signatures. */
import { beforeEach, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { createSignedPublicPinCookie, getPublicPinCookieName } from "@/lib/public-pin";

export function installPublicPinFixture(): void {
  beforeEach(() => vi.stubEnv("APP_SECRET", "synthetic-k4-only-0123456789abcdef0123456789"));
  afterEach(() => vi.unstubAllEnvs());
}
export function withTestPublicPin<T>(chapter: T): T {
  if (!chapter || typeof chapter !== "object") return chapter;
  const record = chapter as Record<string, unknown>;
  return { ...record, settings: { ...(record.settings && typeof record.settings === "object" ? record.settings : {}), publicPin: "1234" } } as T;
}
export function publicPinTestRequest(chapterId: string) {
  installPublicPinFixture();
  return class AuthorizedPublicRequest extends NextRequest {
    constructor(input: ConstructorParameters<typeof NextRequest>[0], init?: ConstructorParameters<typeof NextRequest>[1]) {
      super(input, init);
      this.cookies.set(getPublicPinCookieName(chapterId), createSignedPublicPinCookie(chapterId));
    }
  };
}
export function publicPinTestCookies() {
  return { get(name: string) {
    if (!name.startsWith("public_pin_auth_")) return undefined;
    return { value: createSignedPublicPinCookie(name.slice("public_pin_auth_".length)) };
  } };
}
