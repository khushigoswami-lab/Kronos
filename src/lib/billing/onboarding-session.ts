import type { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyOnboardingCapability } from "./onboarding-capability";
import { verifyOnboardingAccessGrant } from "./onboarding-access-grant";
import { PurchaseError, type PurchaseActor } from "./purchase-service";

export const ONBOARDING_COOKIE = "bni_initial_purchase";
export const ONBOARDING_ACCESS_GRANT_COOKIE = "bni_initial_purchase_grant";
export function setOnboardingCookie(response: NextResponse, id: string, secret: string, expires: Date) {
  response.cookies.set(ONBOARDING_COOKIE, `${id}.${secret}`, { secure: true, httpOnly: true, sameSite: "lax", path: "/", expires });
}
export function setOnboardingAccessGrantCookie(response: NextResponse, id: string, secret: string, expires: Date) {
  response.cookies.set(ONBOARDING_ACCESS_GRANT_COOKIE, `${id}.${secret}`, { secure: true, httpOnly: true, sameSite: "lax", path: "/", expires });
}
export async function onboardingActor(request: NextRequest, allowCompleted = false): Promise<PurchaseActor> {
  const parts = request.cookies.get(ONBOARDING_COOKIE)?.value.split(".");
  if (parts?.length === 2) {
    const record = await prisma.pendingOnboarding.findUnique({ where: { id: parts[0] }, include: { adminUser: true } });
    if (!record) throw new PurchaseError(401, "Invalid onboarding capability");
    const result = verifyOnboardingCapability({ record: allowCompleted && record.status === "COMPLETED" ? { ...record, status: "PENDING" } : record, secret: parts[1], chapterId: record.chapterId, customerEmail: record.customerEmail, purpose: "INITIAL_PURCHASE", acceptedPlanHash: record.acceptedPlanHash, now: new Date() });
    if (result.outcome !== "VALID") throw new PurchaseError(result.outcome === "REVOKED" ? 403 : 401, "Onboarding capability is expired or unavailable");
    if (record.adminUser.status === "INACTIVE" && !record.adminUser.activationPending) throw new PurchaseError(403, "Account activation was revoked");
    return { chapterId: record.chapterId, customerEmail: record.customerEmail, pendingOnboardingId: record.id, capabilityHash: record.capabilityHash };
  }
  const grantParts = request.cookies.get(ONBOARDING_ACCESS_GRANT_COOKIE)?.value.split(".");
  if (!grantParts || grantParts.length !== 2) throw new PurchaseError(401, "Resume your pending signup to continue");
  const grant = await prisma.onboardingAccessGrant.findUnique({ where: { id: grantParts[0] }, include: { pendingOnboarding: { include: { adminUser: true } }, user: true } });
  const result = verifyOnboardingAccessGrant(grant, grantParts[1], new Date());
  if (result === "EXPLICIT") throw new PurchaseError(403, "Onboarding access was revoked");
  if (result !== "VALID" && !(allowCompleted && result === "COMPLETED")) throw new PurchaseError(401, "Onboarding access is expired or unavailable");
  if (!grant || grant.pendingOnboardingId !== grant.pendingOnboarding.id || grant.userId !== grant.pendingOnboarding.adminUserId || grant.user.id !== grant.pendingOnboarding.adminUserId) throw new PurchaseError(403, "Onboarding access binding is invalid");
  const pending = grant.pendingOnboarding;
  if (pending.adminUser.status === "INACTIVE" && !pending.adminUser.activationPending) throw new PurchaseError(403, "Account activation was revoked");
  if (result === "COMPLETED") {
    if (pending.status !== "COMPLETED" || grant.revocationReason !== "COMPLETED") throw new PurchaseError(403, "Onboarding access binding is invalid");
  } else if (pending.status !== "PENDING" || pending.adminUser.status !== "INACTIVE" || !pending.adminUser.activationPending) {
    throw new PurchaseError(403, "Onboarding is unavailable");
  }
  return { chapterId: pending.chapterId, customerEmail: pending.customerEmail, pendingOnboardingId: pending.id, capabilityHash: pending.capabilityHash, onboardingAccessGrantId: grant.id, onboardingAccessGrantHash: grant.capabilityHash };
}
