import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const PROFILE_ACCESS_GRANT_COOKIE = "profile_access_grant";
export const PROFILE_ACCESS_GRANT_TTL_SECONDS = 30 * 60;

export const PROFILE_ACCESS_GRANT_PURPOSE = "PROFILE_EDIT" as const;

export type ProfileAccessGrantCookiePayload = {
  grantId: string;
  nonce: string;
};

export type ProfileAccessGrantCookie = {
  name: typeof PROFILE_ACCESS_GRANT_COOKIE;
  value: string;
  options: {
    httpOnly: true;
    secure: true;
    sameSite: "lax";
    maxAge: typeof PROFILE_ACCESS_GRANT_TTL_SECONDS;
    path: "/";
  };
};

function validSigningKey(signingKey: string | undefined): signingKey is string {
  return typeof signingKey === "string" && signingKey.trim().length > 0;
}

function encodePayload(payload: ProfileAccessGrantCookiePayload): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

function sign(encodedPayload: string, signingKey: string): string {
  return createHmac("sha256", signingKey).update(encodedPayload).digest("base64url");
}

function hasMatchingSignature(
  encodedPayload: string,
  suppliedSignature: string,
  signingKey: string,
): boolean {
  const expected = Buffer.from(sign(encodedPayload, signingKey), "utf8");
  const supplied = Buffer.from(suppliedSignature, "utf8");
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

function isOpaquePayload(value: unknown): value is ProfileAccessGrantCookiePayload {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const payload = value as Record<string, unknown>;
  return (
    typeof payload.grantId === "string" &&
    payload.grantId.length > 0 &&
    typeof payload.nonce === "string" &&
    payload.nonce.length >= 16
  );
}

/** Returns undefined rather than a fallback so profile access fails closed. */
export function getProfileAccessSigningKey(): string | undefined {
  const key = process.env.PROFILE_ACCESS_SIGNING_KEY;
  return validSigningKey(key) ? key : undefined;
}

/** Hash the bearer nonce before persistence; never retain its raw value in DB. */
export function hashProfileAccessGrantNonce(nonce: string): string {
  return createHash("sha256").update(nonce, "utf8").digest("hex");
}

/** Retain only a digest of the trusted recipient in the durable grant row. */
export function hashProfileAccessGrantRecipient(recipient: string): string {
  return createHash("sha256").update(recipient, "utf8").digest("hex");
}

export function profileAccessGrantNonceMatches(nonce: string, storedHash: string): boolean {
  const candidate = Buffer.from(hashProfileAccessGrantNonce(nonce), "utf8");
  const stored = Buffer.from(storedHash, "utf8");
  return candidate.length === stored.length && timingSafeEqual(candidate, stored);
}

export function profileAccessGrantRecipientMatches(recipient: string, storedHash: string): boolean {
  const candidate = Buffer.from(hashProfileAccessGrantRecipient(recipient), "utf8");
  const stored = Buffer.from(storedHash, "utf8");
  return candidate.length === stored.length && timingSafeEqual(candidate, stored);
}

export function createProfileAccessGrantCookie(input: ProfileAccessGrantCookiePayload & {
  signingKey?: string;
}): ProfileAccessGrantCookie | null {
  if (!validSigningKey(input.signingKey) || !isOpaquePayload(input)) return null;

  const payload = encodePayload({ grantId: input.grantId, nonce: input.nonce });
  const signature = sign(payload, input.signingKey);
  return {
    name: PROFILE_ACCESS_GRANT_COOKIE,
    value: `${payload}.${signature}`,
    options: {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      maxAge: PROFILE_ACCESS_GRANT_TTL_SECONDS,
      path: "/",
    },
  };
}

export function readProfileAccessGrantCookie(
  value: string | undefined,
  signingKey: string | undefined,
): ProfileAccessGrantCookiePayload | null {
  if (!value || !validSigningKey(signingKey)) return null;
  const parts = value.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [encodedPayload, signature] = parts;
  if (!hasMatchingSignature(encodedPayload, signature, signingKey)) return null;

  try {
    const decoded = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8")) as unknown;
    return isOpaquePayload(decoded) ? decoded : null;
  } catch {
    return null;
  }
}
