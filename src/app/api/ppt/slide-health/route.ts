import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SLIDE_CATALOG } from "@/lib/ppt-slides";
import { computeSlideStatus, type SlideHealthRow } from "@/lib/ppt/slide-health";
import { loadRulesBasedCounts } from "@/lib/ppt/rules-based-counts";

async function getChapterId(): Promise<string | null> {
  const chapter = await prisma.chapter.findFirst({
    where: { status: "ACTIVE" }, select: { id: true },
  });
  return chapter?.id ?? null;
}

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const chapterId = await getChapterId();
    if (!chapterId) return NextResponse.json({ rows: [] });

    const mappings = await prisma.roleSlideMapping.findMany({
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
