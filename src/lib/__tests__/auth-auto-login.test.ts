import { describe, it, expect } from "vitest";
import { generateAutoLoginToken, verifyAutoLoginToken } from "@/lib/auth-utils";

describe("auth-utils autoLoginToken", () => {
  it("generates and verifies valid auto-login token", () => {
    const token = generateAutoLoginToken("user-123", "admin@chapter.com");
    expect(token).toBeTruthy();
    expect(verifyAutoLoginToken(token, "admin@chapter.com")).toBe(true);
    expect(verifyAutoLoginToken(token, "ADMIN@CHAPTER.COM")).toBe(true);
  });

  it("rejects token when email does not match", () => {
    const token = generateAutoLoginToken("user-123", "admin@chapter.com");
    expect(verifyAutoLoginToken(token, "other@chapter.com")).toBe(false);
  });

  it("rejects invalid or tampered tokens", () => {
    expect(verifyAutoLoginToken("invalid.token", "admin@chapter.com")).toBe(false);
    expect(verifyAutoLoginToken("", "admin@chapter.com")).toBe(false);

    const token = generateAutoLoginToken("user-123", "admin@chapter.com");
    const [payload, sig] = token.split(".");
    const tamperedToken = `${payload}.tamperedSig123`;
    expect(verifyAutoLoginToken(tamperedToken, "admin@chapter.com")).toBe(false);
  });
});
