import { describe, it, expect } from "vitest";
import { authConfig } from "../auth.config";

function makeRequest(pathname: string) {
  return { nextUrl: new URL(`http://localhost${pathname}`) } as any;
}

describe("auth.config authorized() — independent module expiry", () => {
  it("uses the missing module gate instead of the obsolete chapter-wide lock", async () => {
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
    expect(result.status).toBe(302);
    expect(result.headers.get("location")).toContain("/members");
  });

  it("keeps paid modules, core pages and operator billing reachable after another module expires", async () => {
    const auth = { user: { role: "CHAPTER_ADMIN", chapterSlug: "chapter-a", renewalLockoutAt: new Date(0).toISOString(), planKeys: ["traffic-lights"], pptSetupCompleted: true } } as any;
    for (const path of ["/chapter-a/traffic-lights", "/chapter-a/members", "/chapter-a/billing"]) {
      expect(await authConfig.callbacks!.authorized!({ auth, request: makeRequest(path) } as any)).toBe(true);
    }
  });
  it("keeps operator billing out of paid/setup/off page gates", async () => {
    const auth = { user: { role: "CHAPTER_ADMIN", chapterSlug: "chapter-a", planKeys: [], pptSetupCompleted: false, pagePlanMap: { "/billing": "off" } } } as any;
    expect(await authConfig.callbacks!.authorized!({ auth, request: makeRequest("/chapter-a/billing") } as any)).toBe(true);
  });
  it("does not infer reference grants from the chapter slug", async () => {
    const auth = { user: { role: "CHAPTER_ADMIN", chapterSlug: "kronos", planKeys: [], pptSetupCompleted: true } } as any;
    const result: any = await authConfig.callbacks!.authorized!({ auth, request: makeRequest("/kronos/slide-manager") } as any);
    expect(result.headers.get("location")).toContain("/kronos/members");
  });
  it("preserves SA Off-page preview only for a server-resolved reference chapter", async () => {
    const auth = { user: { role: "SUPER_ADMIN", planKeys: ["ppt"], referenceChapterSlugs: ["reference"], pagePlanMap: { "/slide-manager": "off" } } } as any;
    expect(await authConfig.callbacks!.authorized!({ auth, request: makeRequest("/reference/slide-manager") } as any)).toBe(true);
    const ordinary: any = await authConfig.callbacks!.authorized!({ auth, request: makeRequest("/ordinary/slide-manager") } as any);
    expect(ordinary.headers.get("location")).toContain("/members");
  });
  it("preserves only the explicitly entitled reference modules when previewing pages marked Off", async () => {
    const auth = { user: { role: "CHAPTER_ADMIN", chapterSlug: "reference", planKeys: ["ppt"], moduleEntitlements: [{ key: "ppt", state: "ACTIVE", provenance: "REFERENCE" }], pagePlanMap: { "/traffic-lights": "off", "/slide-manager": "off" } } } as any;
    expect(await authConfig.callbacks!.authorized!({ auth, request: makeRequest("/reference/slide-manager") } as any)).toBe(true);
    const result: any = await authConfig.callbacks!.authorized!({ auth, request: makeRequest("/reference/traffic-lights") } as any);
    expect(result.headers.get("location")).toContain("/reference/members");
  });
  it("falls back to another entitled allowed LT page instead of looping through an expired first page", async () => {
    const auth = { user: { role: "LT_MEMBER", chapterSlug: "chapter-a", planKeys: ["traffic-lights"], allowedPages: ["/showrunner", "/traffic-lights"] } } as any;
    const result: any = await authConfig.callbacks!.authorized!({ auth, request: makeRequest("/chapter-a/showrunner") } as any);
    expect(result.headers.get("location")).toContain("/chapter-a/traffic-lights");
    const next = await authConfig.callbacks!.authorized!({ auth, request: makeRequest("/chapter-a/traffic-lights") } as any);
    expect(next).toBe(true);
  });
  it("returns bounded403 when an LT member has no entitled allowed page", async () => {
    const auth = { user: { role: "LT_MEMBER", chapterSlug: "chapter-a", planKeys: [], allowedPages: ["/showrunner"] } } as any;
    const result: any = await authConfig.callbacks!.authorized!({ auth, request: makeRequest("/chapter-a/showrunner") } as any);
    expect(result.status).toBe(403); expect(result.headers.get("location")).toBeNull();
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
