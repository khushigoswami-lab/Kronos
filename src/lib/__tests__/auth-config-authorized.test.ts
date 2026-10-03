import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { authConfig } from "../auth.config";

const authorized = authConfig.callbacks?.authorized;
if (!authorized) throw new Error("authConfig must define an authorized callback");
const authorizeCallback = authorized;

async function authorize(pathname: string, user: unknown = null) {
  return authorizeCallback({
    auth: user ? { user } : null,
    request: new NextRequest(`http://localhost${pathname}`),
  } as never);
}

describe("authConfig private API response boundary", () => {
  it("returns JSON 401 for an unauthenticated private API request", async () => {
    const result = await authorize("/api/presentations");

    expect(result).toBeInstanceOf(Response);
    const response = result as Response;
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
  });

  it.each([
    "/api/auth/session",
    "/api/public/signup/verify",
    "/api/internal/bni-fetch/submit",
    "/api/health",
  ])("does not turn an excluded API boundary into the private JSON response: %s", async (pathname) => {
    const result = await authorize(pathname);

    expect(result).toBe(false);
  });

  it("keeps the hosted payment-return page public", async () => {
    await expect(authorize("/onboarding/payment/return")).resolves.toBe(true);
  });

  it("keeps an unauthenticated page request on the redirect path", async () => {
    await expect(authorize("/members")).resolves.toBe(false);
  });
});
