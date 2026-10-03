import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { purchaseActor, purchaseErrorResponse } from "@/lib/billing/purchase-actor";
import { loadChapterModuleEntitlements } from "@/lib/billing/module-entitlements";
import { MEMBER_BANDS } from "@/lib/validations/member-bands";
export async function GET(request: NextRequest) {
  try {
    const chapterId = request.nextUrl.searchParams.get("chapterId");
    if (chapterId) await purchaseActor(request, chapterId, true);
    const modules = await prisma.module.findMany({ where: { status: "ACTIVE" }, orderBy: { displayOrder: "asc" }, include: { subFeatures: { where: { isActive: true }, orderBy: { displayOrder: "asc" } } } });
    const chapter = chapterId ? await prisma.chapter.findUnique({ where: { id: chapterId }, select: { seatCeiling: true } }) : null;
    const entitlements = chapterId ? await loadChapterModuleEntitlements(prisma, chapterId) : null;
    return NextResponse.json({ data: modules.map(m => ({ key: m.key, name: m.name, description: m.description, currency: m.currency, pricePerMemberPerTenure: Number(m.pricePerMemberPerTenure), billingModel: m.billingModel, oneTimePricePaise: m.oneTimePricePaise, requiresModuleKey: m.requiresModuleKey, voucherEligible: m.voucherEligible, purchasableAtSignup: m.purchasableAtSignup, subFeatures: m.subFeatures.map(f => f.name), servicePurchase: entitlements?.services.find(s => s.key === m.key) ?? null, purchaseState: entitlements?.serviceKeys.includes(m.key) ? "PURCHASED" : entitlements?.modules.find(s => s.key === m.key)?.state ?? "AVAILABLE" })), chapterSeatCeiling: chapter?.seatCeiling, activeModuleKeys: entitlements?.planKeys ?? [], memberBands: MEMBER_BANDS });
  } catch (error) { return purchaseErrorResponse(error); }
}
