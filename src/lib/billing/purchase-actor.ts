import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { onboardingActor } from "./onboarding-session";
import { PurchaseError, type PurchaseActor } from "./purchase-service";

export async function billingActor(chapterId: string): Promise<PurchaseActor> {
  const session = await auth();
  const access = await authorizeChapterAction(session, chapterId, "billing.manage");
  if (!access.ok) throw new PurchaseError(access.response.status, "Billing access denied");
  const user = await prisma.user.findUniqueOrThrow({ where: { id: access.actor.userId }, select: { email: true } });
  return { chapterId, actorUserId: access.actor.userId, customerEmail: user.email.toLowerCase() };
}
export async function purchaseActor(request: NextRequest, chapterId: string, allowCompleted = false) {
  const session = await auth();
  if (session?.user?.id) return billingActor(chapterId);
  const actor = await onboardingActor(request, allowCompleted);
  if (actor.chapterId !== chapterId) throw new PurchaseError(403, "Wrong onboarding chapter");
  return actor;
}
export function purchaseErrorResponse(error: unknown) {
  if (error instanceof PurchaseError) return NextResponse.json({ success: false, error: error.message }, { status: error.status });
  if (error instanceof SyntaxError) return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 });
  console.error("Commerce request failed", error instanceof Error ? error.name : "UnknownError");
  return NextResponse.json({ success: false, error: "Purchase could not be completed; retry the existing order" }, { status: 503 });
}
