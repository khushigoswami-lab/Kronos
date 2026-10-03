import { describe, it, expect } from "vitest";
import { authConfig } from "../auth.config";

function makeRequest(pathname: string) {
  return { nextUrl: new URL(`http://localhost${pathname}`) } as any;
}

function chapterAdmin(pptSetupCompleted: boolean | undefined) {
  return {
    user: {
      role: "CHAPTER_ADMIN",
      chapterId: "chapter-1",
      planKeys: ["ppt", "traffic-lights"],
      pptSetupCompleted,
    },
  } as any;
}

describe("auth.config authorized() — PPT first-run wizard", () => {
  it("does not lock an unrelated paid module behind PPT setup", async () => {
    const result: any = await authConfig.callbacks!.authorized!({
      auth: chapterAdmin(false),
      request: makeRequest("/traffic-lights"),
    } as any);
    expect(result).toBe(true);
  });
  it("retains the first-run wizard for an entitled PPT page", async () => {
    const result: any = await authConfig.callbacks!.authorized!({ auth: chapterAdmin(false), request: makeRequest("/slide-manager") } as any);
    expect(result.headers.get("location")).toContain("/onboarding/ppt-setup");
  });

  it("allows an incomplete CHAPTER_ADMIN to stay on /onboarding/ppt-setup", async () => {
    const result = await authConfig.callbacks!.authorized!({
      auth: chapterAdmin(false),
      request: makeRequest("/onboarding/ppt-setup"),
    } as any);
    expect(result).toBe(true);
  });

  it("allows the ppt-setup API while incomplete", async () => {
    const result = await authConfig.callbacks!.authorized!({
      auth: chapterAdmin(false),
      request: makeRequest("/api/chapters/chapter-1/ppt-setup"),
    } as any);
    expect(result).toBe(true);
  });

  it("does not redirect SUPER_ADMIN when pptSetupCompleted is false", async () => {
    const result = await authConfig.callbacks!.authorized!({
      auth: {
        user: {
          role: "SUPER_ADMIN",
          pptSetupCompleted: false,
          planKeys: [],
        },
      } as any,
      request: makeRequest("/traffic-lights"),
    } as any);
    expect(result).toBe(true);
  });

  it("treats undefined pptSetupCompleted as complete (old sessions)", async () => {
    const result = await authConfig.callbacks!.authorized!({
      auth: chapterAdmin(undefined),
      request: makeRequest("/traffic-lights"),
    } as any);
    expect(result).toBe(true);
  });

  it("lets a completed CHAPTER_ADMIN reach /traffic-lights", async () => {
    const result = await authConfig.callbacks!.authorized!({
      auth: chapterAdmin(true),
      request: makeRequest("/traffic-lights"),
    } as any);
    expect(result).toBe(true);
  });
});
