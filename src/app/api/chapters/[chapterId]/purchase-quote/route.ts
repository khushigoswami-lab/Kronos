import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createPurchaseQuote } from "@/lib/billing/purchase-service";
import { billingActor, purchaseErrorResponse } from "@/lib/billing/purchase-actor";
export async function POST(request: NextRequest, context: { params: Promise<{ chapterId: string }> }) {
  try { const { chapterId } = await context.params; const actor = await billingActor(chapterId); return NextResponse.json({ data: await createPurchaseQuote(prisma, actor, await request.json()) }); }
  catch (error) { return purchaseErrorResponse(error); }
}
