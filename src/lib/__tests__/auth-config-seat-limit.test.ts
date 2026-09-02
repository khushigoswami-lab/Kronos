import { describe, it, expect } from "vitest";
import { authConfig } from "../auth.config";

function makeRequest(pathname: string) {
  return { nextUrl: new URL(`http://localhost${pathname}`) } as any;
}

function userWithSeatStatus({
  seatLimitExceeded = false,
  seatWarningActive = false,
  seatWarningDaysLeft = null,
  role = "CHAPTER_ADMIN",
}: {
  seatLimitExceeded?: boolean;
  seatWarningActive?: boolean;
  seatWarningDaysLeft?: number | null;
  role?: string;
}) {
  return {
    user: {
      role,
      chapterId: "chapter-1",
      planKeys: ["ppt", "traffic-lights", "reports"],
      seatLimitExceeded,
      seatWarningActive,
      seatWarningDaysLeft,
      pptSetupCompleted: true,
    },
  } as any;
}

describe("auth.config authorized() — 7-Day warning & 1-Week lockout gate", () => {
  it("allows normal dashboard access during the 7-day warning period (seatWarningActive = true, seatLimitExceeded = false)", async () => {
    const result = await authConfig.callbacks!.authorized!({
      auth: userWithSeatStatus({ seatWarningActive: true, seatLimitExceeded: false, seatWarningDaysLeft: 5 }),
      request: makeRequest("/traffic-lights"),
    } as any);
    expect(result).toBe(true);
  });

  it("redirects CHAPTER_ADMIN to /account/seat-limit only after the 7-day period has elapsed (seatLimitExceeded = true)", async () => {
    const result: any = await authConfig.callbacks!.authorized!({
      auth: userWithSeatStatus({ seatLimitExceeded: true, seatWarningActive: false }),
      request: makeRequest("/traffic-lights"),
    } as any);
    expect(result.status).toBe(307);
    expect(result.headers.get("location")).toContain("/account/seat-limit");
  });

  it("allows CHAPTER_ADMIN with seatLimitExceeded = true to reach /account/seat-limit without redirect loop", async () => {
    const result = await authConfig.callbacks!.authorized!({
      auth: userWithSeatStatus({ seatLimitExceeded: true }),
      request: makeRequest("/account/seat-limit"),
    } as any);
    expect(result).toBe(true);
  });

  it("allows CHAPTER_ADMIN with seatLimitExceeded = true to reach /onboarding/purchase", async () => {
    const result = await authConfig.callbacks!.authorized!({
      auth: userWithSeatStatus({ seatLimitExceeded: true }),
      request: makeRequest("/onboarding/purchase"),
    } as any);
    expect(result).toBe(true);
  });

  it("does not redirect SUPER_ADMIN even if seatLimitExceeded is true", async () => {
    const result = await authConfig.callbacks!.authorized!({
      auth: userWithSeatStatus({ seatLimitExceeded: true, role: "SUPER_ADMIN" }),
      request: makeRequest("/traffic-lights"),
    } as any);
    expect(result).toBe(true);
  });

  it("allows normal access when within capacity (seatLimitExceeded = false, seatWarningActive = false)", async () => {
    const result = await authConfig.callbacks!.authorized!({
      auth: userWithSeatStatus({ seatLimitExceeded: false, seatWarningActive: false }),
      request: makeRequest("/traffic-lights"),
    } as any);
    expect(result).toBe(true);
  });
});
