// Unit tests for the OTP bypass escape hatch.
//
// The bypass is gated by BYPASS_PROFILE_OTP=true and exists so we can smoke
// test the public profile form (autosave + media uploads) end-to-end without
// burning a real emailed OTP every session. Default behaviour with the env
// var unset MUST be unchanged.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Mock the Prisma client BEFORE importing the SUT so the import-time
// `import prisma from "@/lib/prisma"` resolves to the mock.
vi.mock("@/lib/prisma", () => ({
  default: {
    profileOtp: {
      findFirst: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
    },
  },
}));

vi.mock("@/lib/email", () => ({
  sendOtpEmail: vi.fn(),
}));

import prisma from "@/lib/prisma";
import { checkOtp, verifyOtp } from "./otp";

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("OTP bypass — BYPASS_PROFILE_OTP=true", () => {
  it("verifyOtp returns true and does NOT touch the database", async () => {
    vi.stubEnv("BYPASS_PROFILE_OTP", "true");
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await verifyOtp("member-xyz", "wrong-code-doesnt-matter");

    expect(result).toBe(true);
    expect(prisma.profileOtp.findFirst).not.toHaveBeenCalled();
    expect(prisma.profileOtp.update).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("[otp.bypass]"),
      expect.objectContaining({ memberId: "member-xyz" }),
    );
  });

  it("checkOtp returns true and does NOT touch the database", async () => {
    vi.stubEnv("BYPASS_PROFILE_OTP", "true");
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await checkOtp("member-xyz", "anything");

    expect(result).toBe(true);
    expect(prisma.profileOtp.findFirst).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("[otp.bypass]"),
      expect.objectContaining({ memberId: "member-xyz" }),
    );
  });
});

describe("OTP bypass — env unset (default behaviour preserved)", () => {
  it("verifyOtp consults the database normally when env var is not set", async () => {
    // Ensure no leak from another test — explicitly unstub.
    vi.unstubAllEnvs();
    vi.mocked(prisma.profileOtp.findFirst).mockResolvedValue(null);

    const result = await verifyOtp("member-xyz", "999999");

    expect(result).toBe(false);
    expect(prisma.profileOtp.findFirst).toHaveBeenCalledTimes(1);
  });

  it("checkOtp consults the database normally when env var is not set", async () => {
    vi.unstubAllEnvs();
    vi.mocked(prisma.profileOtp.findFirst).mockResolvedValue(null);

    const result = await checkOtp("member-xyz", "999999");

    expect(result).toBe(false);
    expect(prisma.profileOtp.findFirst).toHaveBeenCalledTimes(1);
  });

  it("verifyOtp does NOT bypass when env var is the string 'false'", async () => {
    vi.stubEnv("BYPASS_PROFILE_OTP", "false");
    vi.mocked(prisma.profileOtp.findFirst).mockResolvedValue(null);

    const result = await verifyOtp("member-xyz", "999999");

    expect(result).toBe(false);
    expect(prisma.profileOtp.findFirst).toHaveBeenCalled();
  });
});
