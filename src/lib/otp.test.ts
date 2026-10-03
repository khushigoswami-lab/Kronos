import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
vi.mock("@/lib/email", () => ({ sendOtpEmail: vi.fn() }));

import prisma from "@/lib/prisma";
import { checkOtp, hashOtp, verifyOtp } from "./otp";

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllEnvs());

describe("legacy OTP lookup helpers", () => {
  it("never treats BYPASS_PROFILE_OTP as a valid verification", async () => {
    vi.stubEnv("BYPASS_PROFILE_OTP", "true");
    vi.mocked(prisma.profileOtp.findFirst).mockResolvedValue(null);

    await expect(checkOtp("member-xyz", "anything")).resolves.toBe(false);
    await expect(verifyOtp("member-xyz", "anything")).resolves.toBe(false);
    expect(prisma.profileOtp.findFirst).toHaveBeenCalledTimes(2);
    expect(prisma.profileOtp.update).not.toHaveBeenCalled();
  });

  it("checks an unverified, unexpired code without consuming it", async () => {
    vi.mocked(prisma.profileOtp.findFirst).mockResolvedValue({ id: "otp-1" } as never);

    await expect(checkOtp("member-xyz", "123456")).resolves.toBe(true);
    expect(prisma.profileOtp.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ memberId: "member-xyz", codeHash: hashOtp("123456"), verified: false }),
    }));
    expect(prisma.profileOtp.update).not.toHaveBeenCalled();
  });

  it("consumes only a matching unverified, unexpired code", async () => {
    vi.mocked(prisma.profileOtp.findFirst).mockResolvedValue({ id: "otp-1" } as never);

    await expect(verifyOtp("member-xyz", "123456")).resolves.toBe(true);
    expect(prisma.profileOtp.update).toHaveBeenCalledWith({ where: { id: "otp-1" }, data: { verified: true } });
  });
});
