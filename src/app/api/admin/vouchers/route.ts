import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { authorizePlatformAction } from "@/lib/authorization/chapter-action";
import { saveVoucherRule, serializeVoucherRule } from "@/lib/billing/voucher-rule-snapshot";
import { purchaseErrorResponse } from "@/lib/billing/purchase-actor";
export async function GET(request: NextRequest) {
  const access = await authorizePlatformAction(await auth(), "chapter-access.manage"); if (!access.ok) return access.response;
  const search = request.nextUrl.searchParams.get("search");
  const status = request.nextUrl.searchParams.get("status");
  const rows = await prisma.voucher.findMany({ where: { ...(search ? { OR: [{ code: { contains: search, mode: "insensitive" } }, { description: { contains: search, mode: "insensitive" } }] } : {}), ...(["active", "inactive"].includes(status ?? "") ? { isActive: status === "active" } : {}) }, orderBy: { createdAt: "desc" } });
  return NextResponse.json({ success: true, data: rows.map(serializeVoucherRule) });
}
export async function POST(request: NextRequest) {
  const access = await authorizePlatformAction(await auth(), "chapter-access.manage"); if (!access.ok) return access.response;
  try { return NextResponse.json({ success: true, data: serializeVoucherRule(await saveVoucherRule(prisma, null, await request.json(), access.actor.userId)) }, { status: 201 }); }
  catch (error) { return purchaseErrorResponse(error); }
}
