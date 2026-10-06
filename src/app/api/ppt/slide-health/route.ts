import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { DEFAULT_STARTER_SLIDE_KEYS, SLIDE_CATALOG } from "@/lib/ppt-slides";
import { buildEnabledDict } from "@/lib/ppt/build-enabled-dict";
import { computeSlideStatus, type SlideHealthRow } from "@/lib/ppt/slide-health";
import { loadRulesBasedCounts } from "@/lib/ppt/rules-based-counts";
import { loadMemberCardRosterPreflight } from "@/lib/ppt/seating-members";
import { authorizePptChapterAction, pptAuthErrorResponse } from "@/lib/ppt/jobs/authorization";
import { prisma } from "@/lib/prisma";
import { loadSlideRoleLinks } from "@/lib/ppt/slide-role-links";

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

    const [roleLinksBySlideKey, rulesBasedCounts, definitions] = await Promise.all([
      loadSlideRoleLinks(chapterId),
      loadRulesBasedCounts(chapterId),
      prisma.slideDefinition.findMany({
        where: { chapterId, isArchived: false },
        select: { slideKey: true, label: true, slideType: true, section: true, templateKey: true, isEnabled: true },
      }),
    ]);

    // Weekly Presentation and Referrals & Testimonials expand the same
    // seating-aware member roster. Resolve these definitions through the same
    // enabled dictionary as generation: persisted settings win, missing
    // catalog rows retain their safe starter default.
    const persistedEnabledByKey = new Map(
      definitions.map((definition) => [definition.slideKey, definition.isEnabled]),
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

    const catalogSlideKeys = new Set(SLIDE_CATALOG.map((spec) => spec.id));
    const rowSpecs = [
      ...SLIDE_CATALOG.map((spec) => ({
        slideId: spec.id,
        label: spec.label,
        type: spec.type,
        section: spec.section,
      })),
      ...definitions
        .filter((definition) => !catalogSlideKeys.has(definition.slideKey))
        .map((definition) => ({
          slideId: definition.slideKey,
          label: definition.label,
          type: definition.slideType,
          section: definition.section,
        })),
    ];

    const rows: SlideHealthRow[] = rowSpecs.map((spec) => {
      if (
        enabledMemberCardKeys.has(spec.slideId) &&
        memberCardPreflight?.plannedCount === 0
      ) {
        return {
          slideId: spec.slideId,
          label: spec.label,
          type: spec.type,
          section: spec.section,
          status: "NO_DATA",
          issue: memberCardPreflight.zeroReason ?? "No member-card roster is available.",
        };
      }
      const mappingInfos = roleLinksBySlideKey.get(spec.slideId) ?? [];
      const { status, issue, linkedRole } = computeSlideStatus({
        slideId: spec.slideId, type: spec.type, mappings: mappingInfos, rulesBasedCounts,
      });
      return {
        slideId: spec.slideId, label: spec.label, type: spec.type, section: spec.section,
        status, issue, linkedRole,
      };
    });

    return NextResponse.json({ rows, rulesBasedCounts });
  } catch (e) {
    console.error("slide-health error:", e);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
