import type { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyOnboardingCapability } from "./onboarding-capability";
import { PurchaseError, type PurchaseActor } from "./purchase-service";

export const ONBOARDING_COOKIE = "bni_initial_purchase";
export function setOnboardingCookie(response: NextResponse, id: string, secret: string, expires: Date) {
  response.cookies.set(ONBOARDING_COOKIE, `${id}.${secret}`, { secure: true, httpOnly: true, sameSite: "lax", path: "/", expires });
}
export async function onboardingActor(request: NextRequest, allowCompleted = false): Promise<PurchaseActor> {
  const parts = request.cookies.get(ONBOARDING_COOKIE)?.value.split(".");
  if (!parts || parts.length !== 2) throw new PurchaseError(401, "Resume your pending signup to continue");
  const record = await prisma.pendingOnboarding.findUnique({ where: { id: parts[0] }, include: { adminUser: true } });
  if (!record) throw new PurchaseError(401, "Invalid onboarding capability");
  const result = verifyOnboardingCapability({ record: allowCompleted && record.status === "COMPLETED" ? { ...record, status: "PENDING" } : record, secret: parts[1], chapterId: record.chapterId, customerEmail: record.customerEmail, purpose: "INITIAL_PURCHASE", acceptedPlanHash: record.acceptedPlanHash, now: new Date() });
  if (result.outcome !== "VALID") throw new PurchaseError(result.outcome === "REVOKED" ? 403 : 401, "Onboarding capability is expired or unavailable");
  if (record.adminUser.status === "INACTIVE" && !record.adminUser.activationPending) throw new PurchaseError(403, "Account activation was revoked");
  return { chapterId: record.chapterId, customerEmail: record.customerEmail, pendingOnboardingId: record.id, capabilityHash: record.capabilityHash };
}
