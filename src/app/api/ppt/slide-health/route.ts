import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { DEFAULT_STARTER_SLIDE_KEYS, SLIDE_CATALOG } from "@/lib/ppt-slides";
import { buildEnabledDict } from "@/lib/ppt/build-enabled-dict";
import { computeSlideStatus, type SlideHealthRow } from "@/lib/ppt/slide-health";
import { loadRulesBasedCounts } from "@/lib/ppt/rules-based-counts";
import { loadMemberCardRosterPreflight } from "@/lib/ppt/seating-members";
import { authorizePptChapterAction, pptAuthErrorResponse } from "@/lib/ppt/jobs/authorization";

const MEMBER_CARD_SLIDE_KEYS = [
  "slide_46_weekly_presentation",
  "slide_66_referrals_testimonials",
] as const;

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    const { searchParams } = new URL(request.url);
    const requestedChapterId = searchParams.get("chapterId");
    const authorization = await authorizePptChapterAction(session, requestedChapterId, "ppt.read");
    if (!authorization.ok) return pptAuthErrorResponse(authorization);
    const chapterId = authorization.chapterId;
    const definitions = await prisma.slideDefinition.findMany({ where: { chapterId }, select: { slideKey: true, copyOfSlideId: true, isArchived: true } });
    const archivedKeys = new Set(definitions.filter(def => def.isArchived).map(def => def.slideKey));
    const copyKeys = new Set(definitions.filter(def => def.copyOfSlideId && !def.isArchived).map(def => def.slideKey));

    const mappings = await prisma.roleSlideMapping.findMany({
      where: { chapterId },
      include: {
        roleDefinition: {
          include: { _count: { select: { designations: {
            where: { chapterId, member: { chapterId, status: "ACTIVE" } },
          } } } },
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

    // Weekly Presentation and Referrals & Testimonials expand the same
    // seating-aware member roster. Resolve these definitions through the same
    // enabled dictionary as generation: persisted settings win, missing
    // catalog rows retain their safe starter default.
    const memberCardDefinitions = await prisma.slideDefinition.findMany({
      where: {
        chapterId,
        slideKey: { in: [...MEMBER_CARD_SLIDE_KEYS] },
      },
      select: { slideKey: true, isEnabled: true, isArchived: true },
    });
    const persistedEnabledByKey = new Map(
      memberCardDefinitions.map((definition) => [definition.slideKey, definition.isEnabled && !definition.isArchived]),
    );
    const enabledByKey = buildEnabledDict(
      MEMBER_CARD_SLIDE_KEYS.map((slideKey) => ({
        slideKey,
        isEnabled: persistedEnabledByKey.get(slideKey) ?? DEFAULT_STARTER_SLIDE_KEYS.has(slideKey),
      })),
      {},
    );
    const enabledMemberCardKeys = new Set<string>(
      MEMBER_CARD_SLIDE_KEYS.filter((slideKey) => enabledByKey[slideKey]),
    );
    const memberCardPreflight = enabledMemberCardKeys.size > 0
      ? await loadMemberCardRosterPreflight(chapterId)
      : null;

    const customDefinitions = await prisma.slideDefinition.findMany({
      where: {
        chapterId,
        isCustom: true,
        isArchived: false,
      },
      select: {
        id: true,
        slideKey: true,
        label: true,
        slideType: true,
        section: true,
        copyOfSlideId: true,
      },
      orderBy: { displayOrder: "asc" },
    });

    const rows: SlideHealthRow[] = SLIDE_CATALOG.filter(spec => !archivedKeys.has(spec.id)).map((spec) => {
      if (copyKeys.has(spec.id)) return { slideId: spec.id, label: spec.label, type: spec.type, section: spec.section, status: 'OK' };
      if (
        enabledMemberCardKeys.has(spec.id) &&
        memberCardPreflight?.plannedCount === 0
      ) {
        return {
          slideId: spec.id,
          label: spec.label,
          type: spec.type,
          section: spec.section,
          status: "NO_DATA",
          issue: memberCardPreflight.zeroReason ?? "No member-card roster is available.",
        };
      }
      const mappingInfos = bySlide.get(spec.id) ?? [];
      const { status, issue, linkedRole } = computeSlideStatus({
        slideId: spec.id, type: spec.type, mappings: mappingInfos, rulesBasedCounts,
      });
      return {
        slideId: spec.id, label: spec.label, type: spec.type, section: spec.section,
        status, issue, linkedRole,
      };
    });

    for (const custom of customDefinitions) {
      if (copyKeys.has(custom.slideKey) || custom.copyOfSlideId) {
        rows.push({
          slideId: custom.slideKey,
          label: custom.label,
          type: custom.slideType,
          section: custom.section,
          status: "OK",
        });
        continue;
      }
      const mappingInfos = bySlide.get(custom.slideKey) ?? bySlide.get(custom.id) ?? [];
      const { status, issue, linkedRole } = computeSlideStatus({
        slideId: custom.slideKey,
        type: custom.slideType,
        mappings: mappingInfos,
        rulesBasedCounts,
        isCustom: true,
      });
      rows.push({
        slideId: custom.slideKey,
        label: custom.label,
        type: custom.slideType,
        section: custom.section,
        status,
        issue,
        linkedRole,
      });
    }

    return NextResponse.json({ rows, rulesBasedCounts });
  } catch (e) {
    console.error("slide-health error:", e);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
