import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { onboardingActor } from "@/lib/billing/onboarding-session";
import { createPurchaseQuote } from "@/lib/billing/purchase-service";
import { purchaseErrorResponse } from "@/lib/billing/purchase-actor";
export async function POST(request: NextRequest) {
  try { const actor = await onboardingActor(request); return NextResponse.json({ data: await createPurchaseQuote(prisma, actor, await request.json()) }); }
  catch (error) { return purchaseErrorResponse(error); }
}
