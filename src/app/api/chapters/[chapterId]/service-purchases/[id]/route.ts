import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { billingActor, purchaseErrorResponse } from "@/lib/billing/purchase-actor";
import { PurchaseError } from "@/lib/billing/purchase-service";
export async function PATCH(request: NextRequest, context: { params: Promise<{ chapterId: string; id: string }> }) {
  try {
    const { chapterId, id } = await context.params;
    const actor = await billingActor(chapterId);
    const input = z.object({ status: z.enum(["REQUESTED", "FULFILLED", "CANCELLED"]), note: z.string().trim().min(1).max(2000) }).strict().safeParse(await request.json());
    if (!input.success) throw new PurchaseError(400, "Fulfillment status and evidence note are required");
    const data = await prisma.$transaction(async tx => {
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "ChapterServicePurchase" WHERE "id" = ${id} AND "chapterId" = ${chapterId} FOR UPDATE`;
      if (!rows.length) throw new PurchaseError(404, "Service purchase not found");
      const result = await tx.chapterServicePurchase.update({ where: { id }, data: { fulfillmentStatus: input.data.status, fulfilledAt: input.data.status === "FULFILLED" ? new Date() : null } });
      await tx.chapterServiceFulfillmentAudit.create({ data: { servicePurchaseId: id, actorUserId: actor.actorUserId, status: input.data.status, note: input.data.note } });
      return { id: result.id, fulfillmentStatus: result.fulfillmentStatus, fulfilledAt: result.fulfilledAt };
    });
    return NextResponse.json({ data });
  } catch (error) { return purchaseErrorResponse(error); }
}
