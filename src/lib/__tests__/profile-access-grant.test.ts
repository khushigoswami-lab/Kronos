import { describe, expect, it } from "vitest";
import {
  createProfileAccessGrantCookie,
  hashProfileAccessGrantNonce,
  readProfileAccessGrantCookie,
  PROFILE_ACCESS_GRANT_TTL_SECONDS,
} from "@/lib/profile-access-grant";

const signingKey = "test-profile-access-signing-key-that-is-never-a-production-secret";
const payload = {
  grantId: "8f285e0d-2c0c-4b6a-9d3d-e1d995565536",
  nonce: "test-nonce-for-profile-access-grant",
};

describe("profile access grant cookie", () => {
  it("fails closed when a persistent signing key is unavailable", () => {
    expect(createProfileAccessGrantCookie({ ...payload, signingKey: undefined })).toBeNull();
    expect(readProfileAccessGrantCookie("anything", undefined)).toBeNull();
  });

  it("signs an opaque grant ID and nonce with secure HTTP-only browser attributes", () => {
    const cookie = createProfileAccessGrantCookie({ ...payload, signingKey });

    expect(cookie).toEqual({
      name: "profile_access_grant",
      value: expect.any(String),
      options: {
        httpOnly: true,
        secure: true,
        sameSite: "lax",
        maxAge: PROFILE_ACCESS_GRANT_TTL_SECONDS,
        path: "/",
      },
    });
    expect(cookie?.value).not.toContain("chapter");
    expect(cookie?.value).not.toContain("member");
    expect(readProfileAccessGrantCookie(cookie!.value, signingKey)).toEqual(payload);
  });

  it("rejects a forged token and a different signing key", () => {
    const cookie = createProfileAccessGrantCookie({ ...payload, signingKey });
    expect(readProfileAccessGrantCookie(`${cookie!.value}x`, signingKey)).toBeNull();
    expect(readProfileAccessGrantCookie(cookie!.value, `${signingKey}-other`)).toBeNull();
  });

  it("derives the stored nonce hash without retaining the raw nonce", () => {
    const hash = hashProfileAccessGrantNonce(payload.nonce);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toContain(payload.nonce);
    expect(hashProfileAccessGrantNonce(`${payload.nonce}-other`)).not.toBe(hash);
  });
});
