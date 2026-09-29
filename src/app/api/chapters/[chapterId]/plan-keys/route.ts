import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { assertChapterRouteAccess } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { revokeUnpaidAddonModuleSubscriptions } from "@/lib/seed-active-modules";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

/**
 * GET /api/chapters/:chapterId/plan-keys
 * Active module keys for the chapter (after deactivating unpaid addon gifts).
 * Used by Sidebar so Super Admin sees the same Reports nav as the chapter.
 */
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { chapterId: chapterIdOrSlug } = await params;
    const access = await assertChapterRouteAccess(session.user, chapterIdOrSlug);
    if (access instanceof NextResponse) return access;

    const chapterId = access.chapter.id;
    await revokeUnpaidAddonModuleSubscriptions(prisma, chapterId);

    const activeSubs = await prisma.chapterModuleSubscription.findMany({
      where: { chapterId, status: "ACTIVE" },
      include: { module: { select: { key: true } } },
    });

    return NextResponse.json({
      data: {
        chapterId,
        planKeys: activeSubs.map((s) => s.module.key),
      },
    });
  } catch (error) {
    console.error("Error fetching chapter plan keys:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
