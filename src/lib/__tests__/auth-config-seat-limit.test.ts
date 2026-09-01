import { describe, it, expect } from "vitest";
import { authConfig } from "../auth.config";

function makeRequest(pathname: string) {
  return { nextUrl: new URL(`http://localhost${pathname}`) } as any;
}

function userWithSeatLimit(seatLimitExceeded: boolean | undefined, role = "CHAPTER_ADMIN") {
  return {
    user: {
      role,
      chapterId: "chapter-1",
      planKeys: ["ppt", "traffic-lights", "reports"],
      seatLimitExceeded,
      pptSetupCompleted: true,
    },
  } as any;
}

describe("auth.config authorized() — Seat limit & grace allowance gate", () => {
  it("redirects CHAPTER_ADMIN to /account/seat-limit when seatLimitExceeded is true", async () => {
    const result: any = await authConfig.callbacks!.authorized!({
      auth: userWithSeatLimit(true),
      request: makeRequest("/traffic-lights"),
    } as any);
    expect(result.status).toBe(307);
    expect(result.headers.get("location")).toContain("/account/seat-limit");
  });

  it("allows CHAPTER_ADMIN with seatLimitExceeded = true to reach /account/seat-limit", async () => {
    const result = await authConfig.callbacks!.authorized!({
      auth: userWithSeatLimit(true),
      request: makeRequest("/account/seat-limit"),
    } as any);
    expect(result).toBe(true);
  });

  it("allows CHAPTER_ADMIN with seatLimitExceeded = true to reach /onboarding/purchase", async () => {
    const result = await authConfig.callbacks!.authorized!({
      auth: userWithSeatLimit(true),
      request: makeRequest("/onboarding/purchase"),
    } as any);
    expect(result).toBe(true);
  });

  it("allows CHAPTER_ADMIN with seatLimitExceeded = true to access public payment APIs", async () => {
    const result = await authConfig.callbacks!.authorized!({
      auth: userWithSeatLimit(true),
      request: makeRequest("/api/public/signup/create-order"),
    } as any);
    expect(result).toBe(true);
  });

  it("does not redirect SUPER_ADMIN even if seatLimitExceeded is true", async () => {
    const result = await authConfig.callbacks!.authorized!({
      auth: userWithSeatLimit(true, "SUPER_ADMIN"),
      request: makeRequest("/traffic-lights"),
    } as any);
    expect(result).toBe(true);
  });

  it("allows normal access when seatLimitExceeded is false (within 3-member grace)", async () => {
    const result = await authConfig.callbacks!.authorized!({
      auth: userWithSeatLimit(false),
      request: makeRequest("/traffic-lights"),
    } as any);
    expect(result).toBe(true);
  });
});
