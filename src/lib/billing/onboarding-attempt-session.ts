import type { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createOnboardingAttemptCapability, OnboardingAttemptError, verifyOnboardingAttemptCapability, type OnboardingAttemptAuthority } from "./onboarding-attempt";

export const ONBOARDING_ATTEMPT_COOKIE = "bni_signup_attempt";
export const ONBOARDING_ATTEMPT_HEADER = "x-onboarding-attempt-id";
type UnavailableCode = "ATTEMPT_INVALID" | "ATTEMPT_EXPIRED" | "ATTEMPT_REVOKED";
export class OnboardingAttemptSessionError extends OnboardingAttemptError {
  constructor(public code: UnavailableCode) { super(401, "Your signup session is unavailable. Restart signup deliberately to continue."); }
}

async function readPersistedAttempt(request: NextRequest) {
  const parts = request.cookies.get(ONBOARDING_ATTEMPT_COOKIE)?.value.split(".");
  const remembered = request.headers.get(ONBOARDING_ATTEMPT_HEADER);
  if (!parts || parts.length !== 2 || !/^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/.test(parts[0]) || (remembered !== null && remembered !== parts[0])) throw new OnboardingAttemptSessionError("ATTEMPT_INVALID");
  const record = await prisma.onboardingAttempt.findUnique({ where: { id: parts[0] } });
  const now = new Date();
  // Prove possession before reporting expiry/revocation. This does not grant authority.
  if (!record || !Number.isFinite(record.expiresAt.getTime()) || !verifyOnboardingAttemptCapability({ ...record, expiresAt: new Date(now.getTime() + 1), revokedAt: null }, parts[1], now)) throw new OnboardingAttemptSessionError("ATTEMPT_INVALID");
  if (record.revokedAt !== null) throw new OnboardingAttemptSessionError("ATTEMPT_REVOKED");
  if (record.expiresAt <= now) throw new OnboardingAttemptSessionError("ATTEMPT_EXPIRED");
  return { record, secret: parts[1] };
}

/** Precheck only: the provisioning transaction revalidates and binds under a row lock. */
export async function readOnboardingAttemptAuthority(request: NextRequest): Promise<OnboardingAttemptAuthority> {
  const { record, secret } = await readPersistedAttempt(request);
  return { kind: "ONBOARDING_ATTEMPT", attemptId: record.id, capabilitySecret: secret };
}

export async function bootstrapOnboardingAttempt(request: NextRequest) {
  if (request.cookies.has(ONBOARDING_ATTEMPT_COOKIE) || request.headers.has(ONBOARDING_ATTEMPT_HEADER)) {
    return { ...await readPersistedAttempt(request), created: false };
  }
  const issued = createOnboardingAttemptCapability();
  const record = await prisma.onboardingAttempt.create({ data: issued.record });
  return { record, secret: issued.secret, created: true };
}

export function setOnboardingAttemptCookie(response: NextResponse, value: string, expires: Date) {
  response.cookies.set(ONBOARDING_ATTEMPT_COOKIE, value, { secure: true, httpOnly: true, sameSite: "lax", path: "/api/public/signup", expires });
}
