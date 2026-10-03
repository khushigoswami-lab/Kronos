import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { PurchaseError } from "@/lib/billing/purchase-service";
import { purchaseActor, purchaseErrorResponse } from "@/lib/billing/purchase-actor";
import { inspectAndSettle } from "@/lib/billing/zoho-settlement";
const input = z.object({ reference_id: z.string().min(1) }).strict();
export async function POST(request: NextRequest) {
  try {
    const parsed = input.safeParse(await request.json());
    if (!parsed.success) throw new PurchaseError(400, "Only the existing checkout reference is accepted");
    const order = await prisma.pendingCheckout.findUnique({ where: { referenceId: parsed.data.reference_id }, include: { quote: true } });
    if (!order) throw new PurchaseError(404, "Checkout not found");
    const actor = await purchaseActor(request, order.chapterId, true);
    if (order.quote?.pendingOnboardingId && order.quote.pendingOnboardingId !== actor.pendingOnboardingId) throw new PurchaseError(404, "Checkout not found");
    const result = await inspectAndSettle(prisma, order.referenceId);
    return NextResponse.json({ success: result.state === "COMPLETED" || result.state === "REPLAYED", data: { ...result, referenceId: order.referenceId } }, { status: result.state === "PAID_REVIEW" ? 409 : 200 });
  } catch (error) { return purchaseErrorResponse(error); }
}
