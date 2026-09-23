import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ chapterId: string }> }
) {
  try {
    const user = await requireAuth();
    const { chapterId } = await params;

    // Verify access to chapter
    if (
      user.role !== "SUPER_ADMIN" &&
      !(await userMayAccessChapterRoute(user, chapterId))
    ) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }

    const now = new Date();
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

    // Calculate months needed
    const monthsNeeded: string[] = [];
    const monthsNeededForEvolution: string[] = [];

    // Need 6 months for current calculations (current + 5 past)
    for (let i = 0; i < 6; i++) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      monthsNeeded.push(month);
    }

    // Need 18 months for evolution tracking
    for (let i = 0; i < 18; i++) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      monthsNeededForEvolution.push(month);
    }

    // Get available months from RawActivityData (MONTHLY type = PALMS)
    const availableData = await prisma.rawActivityData.findMany({
      where: {
        chapterId,
        reportType: "MONTHLY",
      },
      select: {
        reportMonth: true,
        importedAt: true,
      },
      distinct: ["reportMonth"],
      orderBy: { importedAt: "desc" },
    });

    const monthsAvailable = [...new Set(availableData.map((d) => d.reportMonth))];
    const lastPalmsImport = availableData[0]?.importedAt || null;

    // Calculate missing months
    const missingForCalculation = monthsNeeded.filter(
      (m) => !monthsAvailable.includes(m)
    );
    const missingForEvolution = monthsNeededForEvolution.filter(
      (m) => !monthsAvailable.includes(m)
    );

    // Check for sponsor data in current month
    const sponsorData = await prisma.rawActivityData.findFirst({
      where: {
        chapterId,
        reportMonth: currentMonth,
        sponsorships: { gt: 0 },
      },
      select: { importedAt: true },
      orderBy: { importedAt: "desc" },
    });

    // Check for slips data (CURRENT_MONTH type)
    const slipsData = await prisma.rawActivityData.findFirst({
      where: {
        chapterId,
        reportType: "CURRENT_MONTH",
        reportMonth: currentMonth,
      },
      select: { importedAt: true },
      orderBy: { importedAt: "desc" },
    });

    // Also check import batches for more accurate tracking
    const recentImports = await prisma.importBatch.findMany({
      where: {
        chapterId,
      },
      select: {
        reportType: true,
        reportMonth: true,
        importedAt: true,
      },
      orderBy: { importedAt: "desc" },
      take: 10,
    });

    // Find most recent sponsor-related import (check fileName or assume from MONTHLY)
    const lastSponsorImport = recentImports.find(
      (i) => i.reportMonth === currentMonth && i.reportType === "MONTHLY"
    )?.importedAt;

    // Find most recent slips import
    const lastSlipsImport = recentImports.find(
      (i) => i.reportType === "CURRENT_MONTH"
    )?.importedAt;

    // Determine if current week has slips data
    // Consider "current week" as within the last 7 days
    const oneWeekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const hasCurrentWeekSlips =
      slipsData?.importedAt && slipsData.importedAt > oneWeekAgo;

    return NextResponse.json({
      palms: {
        currentMonth: monthsAvailable.includes(currentMonth),
        lastImportDate: lastPalmsImport?.toISOString() || null,
        monthsAvailable,
        monthsNeeded,
        missingForCalculation,
        missingForEvolution,
      },
      sponsor: {
        currentPeriod: !!sponsorData,
        lastImportDate: lastSponsorImport?.toISOString() || sponsorData?.importedAt?.toISOString() || null,
      },
      slips: {
        currentWeek: !!hasCurrentWeekSlips,
        lastImportDate: lastSlipsImport?.toISOString() || slipsData?.importedAt?.toISOString() || null,
      },
    });
  } catch (error) {
    console.error("Report status error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to get report status" },
      { status: 500 }
    );
  }
}
