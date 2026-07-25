import { describe, it, expect } from "vitest";
import { authConfig } from "../auth.config";

function makeRequest(pathname: string) {
  return { nextUrl: new URL(`http://localhost${pathname}`) } as any;
}

describe("auth.config authorized() — renewal lockout", () => {
  it("redirects a locked-out CHAPTER_ADMIN to /account/renew", async () => {
    const auth = {
      user: {
        role: "CHAPTER_ADMIN",
        renewalLockoutAt: new Date(Date.now() - 1000).toISOString(), // already past
        planKeys: [],
      },
    } as any;
    const result: any = await authConfig.callbacks!.authorized!({
      auth,
      request: makeRequest("/traffic-lights"),
    } as any);
    expect(result.status).toBe(307);
    expect(result.headers.get("location")).toContain("/account/renew");
  });

  it("does not redirect while still inside the grace period", async () => {
    const auth = {
      user: {
        role: "CHAPTER_ADMIN",
        renewalLockoutAt: new Date(Date.now() + 1000 * 60 * 60).toISOString(), // 1h from now
        planKeys: [],
      },
    } as any;
    const result = await authConfig.callbacks!.authorized!({
      auth,
      request: makeRequest("/members"),
    } as any);
    expect(result).toBe(true);
  });

  it("never redirects SUPER_ADMIN even with a past renewalLockoutAt", async () => {
    const auth = {
      user: {
        role: "SUPER_ADMIN",
        renewalLockoutAt: new Date(Date.now() - 1000).toISOString(),
        planKeys: [],
      },
    } as any;
    const result = await authConfig.callbacks!.authorized!({
      auth,
      request: makeRequest("/traffic-lights"),
    } as any);
    expect(result).toBe(true);
  });

  it("does not redirect a locked-out CHAPTER_ADMIN's request to the renew API route", async () => {
    const auth = {
      user: {
        role: "CHAPTER_ADMIN",
        renewalLockoutAt: new Date(Date.now() - 1000).toISOString(), // already past
        planKeys: [],
      },
    } as any;
    const result = await authConfig.callbacks!.authorized!({
      auth,
      request: makeRequest("/api/chapters/chapter-1/renew"),
    } as any);
    expect(result).toBe(true);
  });

  it("does not redirect a request already going to /account/renew", async () => {
    const auth = {
      user: {
        role: "CHAPTER_ADMIN",
        renewalLockoutAt: new Date(Date.now() - 1000).toISOString(),
        planKeys: [],
      },
    } as any;
    const result = await authConfig.callbacks!.authorized!({
      auth,
      request: makeRequest("/account/renew"),
    } as any);
    expect(result).toBe(true);
  });
});
