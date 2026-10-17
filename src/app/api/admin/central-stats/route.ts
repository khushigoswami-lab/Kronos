import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizePlatformAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import {
  getPlatformCentralStats,
  updateCentralStatsSchema,
} from "@/lib/central-stats";

// GET /api/admin/central-stats - Fetch platform-wide central stats (super admin only)
export async function GET() {
  const session = await auth();
  const access = await authorizePlatformAction(session, "central-stats.read");
  if (!access.ok) return access.response;

  const stats = await getPlatformCentralStats();
  return NextResponse.json({ data: stats });
}

// PATCH /api/admin/central-stats - Update platform-wide central stats (super admin only)
export async function PATCH(request: NextRequest) {
  const session = await auth();
  const access = await authorizePlatformAction(session, "central-stats.manage");
  if (!access.ok) return access.response;

  const body = await request.json();
  const parsed = updateCentralStatsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation error", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const updateData: Record<string, unknown> = {
    updatedBy: access.actor.userId,
  };

  if (parsed.data.globalStats !== undefined) {
    updateData.centralGlobalStats = parsed.data.globalStats;
  }
  if (parsed.data.indiaStats !== undefined) {
    updateData.centralIndiaStats = parsed.data.indiaStats;
  }

  await prisma.platformSettings.upsert({
    where: { id: "singleton" },
    create: { id: "singleton", ...updateData },
    update: updateData,
  });

  const updatedStats = await getPlatformCentralStats();
  return NextResponse.json({ data: updatedStats });
}
