import { describe, expect, it } from "vitest";
import {
  paymentReturnPathForContext,
  safePaymentReturnPath,
} from "../payment-return-path";

describe("paymentReturnPathForContext", () => {
  it("returns chapter billing for addon", () => {
    expect(paymentReturnPathForContext("addon", "test-kronos")).toBe("/test-kronos/billing");
  });

  it("returns onboarding purchase for signup", () => {
    expect(paymentReturnPathForContext("signup", "test-kronos")).toBe("/onboarding/purchase");
  });
});

describe("safePaymentReturnPath", () => {
  it("rejects external URLs", () => {
    expect(safePaymentReturnPath("//evil.com")).toBe("/onboarding/purchase");
  });

  it("accepts relative paths", () => {
    expect(safePaymentReturnPath("/my-chapter/billing")).toBe("/my-chapter/billing");
  });
});
