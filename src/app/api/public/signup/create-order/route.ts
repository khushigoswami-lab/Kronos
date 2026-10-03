import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { acceptPurchaseQuote, PurchaseError } from "@/lib/billing/purchase-service";
import { purchaseActor, purchaseErrorResponse } from "@/lib/billing/purchase-actor";
import { configuredProvider, issueProviderSession } from "@/lib/billing/zoho-settlement";
import { resolvePublicAppOrigin } from "@/lib/zoho/public-origin";
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    if (typeof body?.quoteId !== "string") throw new PurchaseError(400, "quoteId is required");
    const quote = await prisma.checkoutQuote.findUnique({ where: { id: body.quoteId }, select: { chapterId: true, totalPaise: true } });
    if (!quote) throw new PurchaseError(404, "Quote not found");
    const actor = await purchaseActor(request, quote.chapterId);
    const order = await acceptPurchaseQuote(prisma, actor, body, new Date(), quote.totalPaise > BigInt(0) ? configuredProvider() : undefined);
    const result = await issueProviderSession(prisma, order.referenceId, resolvePublicAppOrigin(request));
    return NextResponse.json({ success: true, data: result });
  } catch (error) { return purchaseErrorResponse(error); }
}
