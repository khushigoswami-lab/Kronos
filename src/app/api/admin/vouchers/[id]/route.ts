import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { authorizePlatformAction } from "@/lib/authorization/chapter-action";
import { saveVoucherRule, serializeVoucherRule } from "@/lib/billing/voucher-rule-snapshot";
import { purchaseErrorResponse } from "@/lib/billing/purchase-actor";
type Context = { params: Promise<{ id: string }> };
export async function GET(_request: NextRequest, context: Context) {
  const access = await authorizePlatformAction(await auth(), "chapter-access.manage"); if (!access.ok) return access.response;
  const { id } = await context.params; const row = await prisma.voucher.findUnique({ where: { id } });
  return row ? NextResponse.json({ success: true, data: serializeVoucherRule(row) }) : NextResponse.json({ error: "Voucher not found" }, { status: 404 });
}
export async function PATCH(request: NextRequest, context: Context) {
  const access = await authorizePlatformAction(await auth(), "chapter-access.manage"); if (!access.ok) return access.response;
  try { const { id } = await context.params; return NextResponse.json({ success: true, data: serializeVoucherRule(await saveVoucherRule(prisma, id, await request.json(), access.actor.userId)) }); }
  catch (error) { return purchaseErrorResponse(error); }
}
export async function DELETE(_request: NextRequest, context: Context) {
  const access = await authorizePlatformAction(await auth(), "chapter-access.manage"); if (!access.ok) return access.response;
  try { const { id } = await context.params; await saveVoucherRule(prisma, id, { isActive: false }, access.actor.userId); return NextResponse.json({ success: true, message: "Voucher disabled; purchase history retained" }); }
  catch (error) { return purchaseErrorResponse(error); }
}
