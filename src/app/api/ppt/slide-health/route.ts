import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SLIDE_CATALOG } from "@/lib/ppt-slides";
import { computeSlideStatus, type SlideHealthRow } from "@/lib/ppt/slide-health";
import { loadRulesBasedCounts } from "@/lib/ppt/rules-based-counts";

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const requestedChapterId = searchParams.get("chapterId");
    const chapterId =
      session.user.role === "SUPER_ADMIN" && requestedChapterId
        ? requestedChapterId
        : (session.user.chapterId ?? (await prisma.chapter.findFirst({ where: { status: "ACTIVE" }, select: { id: true } }))?.id ?? null);

    if (!chapterId) return NextResponse.json({ rows: [] });

    const mappings = await prisma.roleSlideMapping.findMany({
      where: { chapterId },
      include: {
        roleDefinition: {
          include: { _count: { select: { designations: { where: { chapterId } } } } },
        },
      },
    });

    type MappingInfo = { roleId: string; roleName: string; memberCount: number };
    const bySlide = new Map<string, MappingInfo[]>();
    for (const m of mappings) {
      const arr = bySlide.get(m.slideId) ?? [];
      arr.push({
        roleId: m.roleDefinition.id,
        roleName: m.roleDefinition.name,
        memberCount: m.roleDefinition._count.designations,
      });
      bySlide.set(m.slideId, arr);
    }

    const rulesBasedCounts = await loadRulesBasedCounts(chapterId);

    const rows: SlideHealthRow[] = SLIDE_CATALOG.map((spec) => {
      const mappingInfos = bySlide.get(spec.id) ?? [];
      const { status, issue, linkedRole } = computeSlideStatus({
        slideId: spec.id, type: spec.type, mappings: mappingInfos, rulesBasedCounts,
      });
      return {
        slideId: spec.id, label: spec.label, type: spec.type, section: spec.section,
        status, issue, linkedRole,
      };
    });

    return NextResponse.json({ rows, rulesBasedCounts });
  } catch (e) {
    console.error("slide-health error:", e);
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
