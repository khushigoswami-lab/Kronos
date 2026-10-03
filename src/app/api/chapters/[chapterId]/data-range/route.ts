import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

// GET /api/chapters/:chapterId/data-range - Get available data range
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const session = await auth();

    const access = await authorizeChapterAction(session, chapterId, "traffic-lights.read");
    if (!access.ok) return access.response;

    // Get the earliest and latest months with data
    const [earliest, latest] = await Promise.all([
      prisma.monthlyScore.findFirst({
        where: { chapterId },
        orderBy: { month: "asc" },
        select: { month: true },
      }),
      prisma.monthlyScore.findFirst({
        where: { chapterId },
        orderBy: { month: "desc" },
        select: { month: true },
      }),
    ]);

    // Get list of all years with data
    const yearsWithData = await prisma.monthlyScore.findMany({
      where: { chapterId },
      select: { month: true },
      distinct: ["month"],
    });

    const years = [...new Set(yearsWithData.map(m => parseInt(m.month.split("-")[0])))].sort((a, b) => b - a);

    // Calculate recommended 6-month range ending at latest month
    let recommendedStart = null;
    let recommendedEnd = latest?.month || null;

    if (latest?.month) {
      const [year, month] = latest.month.split("-").map(Number);
      let startMonth = month - 5;
      let startYear = year;

      while (startMonth <= 0) {
        startMonth += 12;
        startYear--;
      }

      recommendedStart = `${startYear}-${String(startMonth).padStart(2, "0")}`;
    }

    return NextResponse.json({
      data: {
        hasData: !!earliest,
        earliestMonth: earliest?.month || null,
        latestMonth: latest?.month || null,
        latestYear: latest?.month ? parseInt(latest.month.split("-")[0]) : null,
        yearsWithData: years,
        recommended: {
          startMonth: recommendedStart,
          endMonth: recommendedEnd,
        },
      },
    });
  } catch (error) {
    console.error("Error fetching data range:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
