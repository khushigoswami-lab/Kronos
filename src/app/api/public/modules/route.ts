import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getPlatformSettings } from "@/lib/billing-settings";
import {
  bandUpgradeDelta,
  monthsRemainingUntil,
  recommendMemberBandForCount,
  DEFAULT_TENURE_MONTHS,
} from "@/lib/billing/proration";
import { MEMBER_BANDS } from "@/lib/validations/member-bands";

// GET /api/public/modules — active module catalog for public display
// (pricing preview on /welcome, informational panel on /onboarding/purchase).
// Optional ?chapterId= resolves seat ceiling + overflow upgrade quote so the
// purchase page can charge remaining seats (delta) instead of the full band.
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const chapterId = searchParams.get("chapterId");

  const [modules, chapter] = await Promise.all([
    prisma.module.findMany({
      where: { status: "ACTIVE" },
      orderBy: { displayOrder: "asc" },
      select: {
        key: true,
        name: true,
        description: true,
        pricePerMemberPerTenure: true,
        currency: true,
        purchasableAtSignup: true,
        subFeatures: {
          where: { isActive: true },
          orderBy: { displayOrder: "asc" },
          select: { name: true },
        },
      },
    }),
    chapterId
      ? prisma.chapter.findUnique({
          where: { id: chapterId },
          select: {
            id: true,
            seatCeiling: true,
            subscriptionRenewalDate: true,
            moduleSubscriptions: {
              where: { status: "ACTIVE" },
              select: { module: { select: { key: true } } },
            },
          },
        })
      : Promise.resolve(null),
  ]);

  const activeMemberCount = chapterId
    ? await prisma.member.count({ where: { chapterId, status: "ACTIVE" } })
    : 0;

  const mappedModules = modules.map((m) => ({
    ...m,
    pricePerMemberPerTenure: Number(m.pricePerMemberPerTenure),
    subFeatures: m.subFeatures.map((f) => f.name),
  }));

  const seatCeiling = chapter?.seatCeiling ?? null;
  const activeModuleKeys =
    chapter?.moduleSubscriptions.map((s) => s.module.key) ?? [];

  let seatUpgrade: null | {
    isOverflow: boolean;
    currentSeatCeiling: number;
    activeMemberCount: number;
    recommendedBandId: string;
    recommendedBandLabel: string;
    recommendedSeatCeiling: number;
    remainingSeats: number;
    monthsRemaining: number;
    tenureMonths: number;
    estimatedTotal: number;
    lineItems: Array<{ key: string; name: string; unitPrice: number; lineTotal: number }>;
  } = null;

  if (seatCeiling !== null && activeMemberCount > seatCeiling) {
    const settings = await getPlatformSettings();
    const tenureMonths = settings.tenureMonths || DEFAULT_TENURE_MONTHS;
    const recommended = recommendMemberBandForCount(activeMemberCount);
    const remainingSeats = Math.max(0, recommended.upperBound - seatCeiling);
    const monthsRemaining = monthsRemainingUntil(
      chapter?.subscriptionRenewalDate ?? null,
      new Date(),
      tenureMonths,
    );

    const pricedModules =
      activeModuleKeys.length > 0
        ? mappedModules.filter((m) => activeModuleKeys.includes(m.key))
        : mappedModules;

    const lineItems = pricedModules.map((m) => ({
      key: m.key,
      name: m.name,
      unitPrice: m.pricePerMemberPerTenure,
      lineTotal: bandUpgradeDelta(
        seatCeiling,
        recommended.upperBound,
        m.pricePerMemberPerTenure,
        monthsRemaining,
        tenureMonths,
      ),
    }));

    seatUpgrade = {
      isOverflow: true,
      currentSeatCeiling: seatCeiling,
      activeMemberCount,
      recommendedBandId: recommended.id,
      recommendedBandLabel: recommended.label,
      recommendedSeatCeiling: recommended.upperBound,
      remainingSeats,
      monthsRemaining: Math.round(monthsRemaining * 10) / 10,
      tenureMonths,
      estimatedTotal: lineItems.reduce((sum, row) => sum + row.lineTotal, 0),
      lineItems,
    };
  }

  return NextResponse.json({
    data: mappedModules,
    chapterSeatCeiling: seatCeiling,
    activeModuleKeys,
    memberBands: MEMBER_BANDS.map((b) => ({
      id: b.id,
      label: b.label,
      upperBound: b.upperBound,
    })),
    seatUpgrade,
  });
}
