import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { billingActor, purchaseErrorResponse } from "@/lib/billing/purchase-actor";
import { createPurchaseQuote } from "@/lib/billing/purchase-service";
export async function POST(request: NextRequest, context: { params: Promise<{ chapterId: string }> }) {
  try { const { chapterId } = await context.params; const actor = await billingActor(chapterId); const input = await request.json(); return NextResponse.json({ data: await createPurchaseQuote(prisma, actor, { ...input, purchaseContext: "renewal" }) }); }
  catch (error) { return purchaseErrorResponse(error); }
}
