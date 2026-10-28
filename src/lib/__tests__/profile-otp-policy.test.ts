import { describe, expect, it } from "vitest";
import {
  getProfileOtpPolicy,
  requireProfileOtpSettingPatch,
  resolveTrustedProfileOtpRecipient,
} from "@/lib/profile-otp-policy";

describe("profile OTP policy", () => {
  it("keeps chapters without a persisted key OFF while honouring explicit values", () => {
    expect(getProfileOtpPolicy(undefined)).toEqual({ required: false });
    expect(getProfileOtpPolicy({ maxPerSlide: 6 })).toEqual({ required: false });
    expect(getProfileOtpPolicy({ requireProfileOtp: false })).toEqual({ required: false });
    expect(getProfileOtpPolicy({ requireProfileOtp: true })).toEqual({ required: true });
  });

  it("does not infer an enabled policy from malformed legacy JSON", () => {
    expect(getProfileOtpPolicy(null)).toEqual({ required: false });
    expect(getProfileOtpPolicy([])).toEqual({ required: false });
    expect(getProfileOtpPolicy({ requireProfileOtp: "true" })).toEqual({ required: false });
  });

  it("produces only the persisted policy key for a settings merge", () => {
    expect(requireProfileOtpSettingPatch(true)).toEqual({ requireProfileOtp: true });
    expect(requireProfileOtpSettingPatch(false)).toEqual({ requireProfileOtp: false });
  });
});

describe("trusted profile OTP recipient", () => {
  it("uses only the member's persisted, normalized email address", () => {
    expect(resolveTrustedProfileOtpRecipient("  Owner@company.co.in ")).toBe("owner@company.co.in");
  });

  it.each([undefined, null, "", "pending-member@example.test", "not-an-email", "a@"])(
    "rejects non-trusted recipient %p",
    (email) => {
      expect(resolveTrustedProfileOtpRecipient(email)).toBeNull();
    },
  );
});
