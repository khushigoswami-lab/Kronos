import { prisma } from "@/lib/prisma";
import { loadRulesBasedCounts, type RulesBasedCounts } from "./rules-based-counts";
import { RULES_BASED_MAP } from "./slide-health.mjs";
import { computeSlideNumberingPure as _computeSlideNumberingPure } from "./slide-numbering.mjs";
import {
  computeDesignationSlideCount,
  SPONSOR_SEQUENCE_TEMPLATES,
  MULTI_MEMBER_TEMPLATES,
} from "./designation-slide-count.mjs";
import { designationRolePageSizes, resolveSponsorVideoUrl } from "./generators/designation-core.mjs";
import { resolveMaxSlidePages } from "./resolve-max-slide-pages.mjs";
import { slideHasMissingRequiredAsset } from "./slide-asset-check.mjs";
import {
  loadMemberCardRosterPreflight,
  type MemberCardRosterRequest,
} from "./seating-members";
import { countChampionPages } from "./champion-pages.mjs";

// Shape of each entry in RULES_BASED_MAP (imported from slide-health.mjs, which
// is authored as a .mjs so node:test can consume it without TS tooling).
type RulesBasedEntry = (counts: RulesBasedCounts) => { count: number; note: string };
const RULES_BASED_ENTRIES = RULES_BASED_MAP as Record<string, RulesBasedEntry | undefined>;

// Rule-based champions are not role assignments: eight per slide per category,
// whatever the champions role's per-slide size or page cap says.
function countPalmsChampionPages(counts: RulesBasedCounts): number {
  return countChampionPages({
    categoryWinnerCounts: {
      "Most Referrals": counts.championMostReferrals,
      "Most 1-2-1s": counts.championMost121s,
      "Most Visitors": counts.championMostVisitors,
      "Most TYFCB": counts.championMostTyfcb,
    },
  });
}

/**
 * Cumulative 1-based position of a rendered slide in the final deck. A row
 * that produces zero rendered slides (disabled, or enabled-but-empty) is
 * represented as `{ start: 0, end: 0 }`.
 */
export type SlideRange = { start: number; end: number };

/**
 * Minimum shape of a SlideDefinition consumed by the numbering logic.
 * Kept narrow so callers can pass Prisma rows or plain objects alike.
 */
export interface NumberingSlideDef {
  slideKey: string;
  slideType: string;
  templateKey: string;
  isEnabled: boolean;
  isArchived?: boolean;
}

/**
 * Pure, DB-free numbering function. See `slide-numbering.mjs` for the
 * implementation and rationale. Exported for unit tests and for callers
 * that already have per-slide render counts on hand.
 */
export function computeSlideNumberingPure(
  defs: NumberingSlideDef[],
  counts: Record<string, number>
): Record<string, SlideRange> {
  return _computeSlideNumberingPure(
    defs.map(def => def.isArchived ? { ...def, isEnabled: false } : def), counts,
  ) as Record<string, SlideRange>;
}

// DATA_DRIVEN slides that iterate over a `_cards` array and produce ONE
// rendered slide per active member.
const PER_ACTIVE_MEMBER_SLIDES = new Set<string>([
  "slide_46_weekly_presentation",
  "slide_66_referrals_testimonials",
]);

/**
 * Estimate how many rendered slides each SlideDefinition will produce, then
 * assign cumulative positions. Reads current DB state — the result is an
 * estimate: if the user has unsaved designation changes or if the PPT
 * pipeline behaves differently at generation time (e.g. inactive members
 * are filtered), the counts may drift by ±1 per row.
 *
 * For RULES_BASED slides (and any DATA_DRIVEN slide whose slideKey is covered
 * by `RULES_BASED_MAP` in `slide-health.mjs`) we consult the same per-chapter
 * counts the slide-health endpoint uses. If a rule produces 0 rows — e.g. no
 * Green Smiley qualifiers, no PALMS data for champions — the slide reports
 * count=0 and the pure numbering function hands back `{start: 0, end: 0}`
 * rather than burning a position on a slide the generator won't emit.
 */
export async function fetchSlideNumbering(
  chapterId: string,
  defs: NumberingSlideDef[],
  rosterRequest: MemberCardRosterRequest = {},
): Promise<Record<string, SlideRange>> {
  // Use the exact shared roster resolver as Weekly Presentation and R&T
  // generation. When a seating roster is available, unseated active members
  // must not inflate planned slide positions.
  const weeklySlideCount = (await loadMemberCardRosterPreflight(chapterId, rosterRequest)).plannedCount;

  const chapterRow = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: { settings: true },
  });
  const chapterSettings = (chapterRow?.settings ?? {}) as {
    championsMaxSlidePages?: number;
  };
  const chapterChampionsMax =
    typeof chapterSettings.championsMaxSlidePages === "number"
      ? chapterSettings.championsMaxSlidePages
      : undefined;

  // C18: load power slot config so that slide_46a_power_slots contributes its
  // slot count to the slide numbering (each slot = 1 rendered slide position).
  const psRow = await prisma.slideDefinition.findUnique({
    where: { chapterId_slideKey: { chapterId, slideKey: "slide_46a_power_slots" }, isArchived: false },
    select: { isEnabled: true, config: true },
  });
  const powerSlotCount: number = (() => {
    if (!psRow?.isEnabled) return 0;
    const config = psRow.config as Record<string, unknown> | null;
    if (!config || !Array.isArray(config.power_slots)) return 0;
    return (config.power_slots as unknown[]).length;
  })();

  // One DB round-trip for all role-slide mappings in this chapter. We key by
  // the mapping's `slideId` (which stores the slideKey, not the SlideDefinition
  // primary key — see generators/designation.ts for the same convention).
  const mappings = await prisma.roleSlideMapping.findMany({
    where: { roleDefinition: { chapterId } },
    select: {
      slideId: true,
      templateKey: true,
      roleDefinitionId: true,
      roleDefinition: {
        select: {
          maxPerSlide: true,
          maxSlidePages: true,
          _count: {
            select: {
              designations: {
                where: { member: { status: "ACTIVE" } },
              },
            },
          },
        },
      },
    },
  });
  const mappingBySlideKey = new Map(mappings.map((m) => [m.slideId, m]));

  // Video overrides belong to a mapping's slide, so count per slide rather
  // than per role. Use exactly the generator's slot/profile source resolver.
  const sponsorMappings = mappings.filter((m) => SPONSOR_SEQUENCE_TEMPLATES.has(
    m.templateKey ?? defs.find((def) => def.slideKey === m.slideId)?.templateKey ?? "",
  ));
  const sponsorRoleIds = [...new Set(sponsorMappings.map((m) => m.roleDefinitionId))];
  const videoCountsBySlideKey = new Map<string, number>();
  if (sponsorMappings.length > 0) {
    const sponsorDesignations = await prisma.chapterDesignation.findMany({
      where: {
        chapterId,
        roleDefinitionId: { in: sponsorRoleIds },
        member: { status: "ACTIVE" },
      },
      select: {
        roleDefinitionId: true,
        member: { select: { id: true, profile: { select: { productServiceVideo: true } } } },
      },
    });
    const sponsorConfigs = await prisma.slideDefinition.findMany({
      where: { chapterId, slideKey: { in: sponsorMappings.map((m) => m.slideId) } },
      select: { slideKey: true, config: true },
    });
    const configBySlideKey = new Map(sponsorConfigs.map((row) => [row.slideKey, row.config]));
    for (const mapping of sponsorMappings) {
      const videoCount = sponsorDesignations.filter((d) =>
        d.roleDefinitionId === mapping.roleDefinitionId
        && resolveSponsorVideoUrl(d.member, configBySlideKey.get(mapping.slideId)),
      ).length;
      videoCountsBySlideKey.set(mapping.slideId, videoCount);
    }
  }

  // Rules-based per-slide counts (Green Smiley, club tiers, champions, weekly
  // SLIPS totals, PALMS referrals). Same loader as the slide-health endpoint.
  const rulesBasedCounts = await loadRulesBasedCounts(chapterId);

  // M12 (C25/C26): asset-required DATA_DRIVEN slides (image_slide, video) that
  // have no uploaded asset are skipped from generation. Mirror that here so
  // the slide-numbering UI shows "—" for those rows instead of stealing a
  // position from a slide that won't appear in the deck.
  const assetMissingKeys = new Set<string>();
  const assetCheckTemplates = new Set(["image_slide", "video"]);
  const assetCheckCandidates = defs.filter(
    (d) => d.isEnabled && !d.isArchived && assetCheckTemplates.has(d.templateKey)
  );
  if (assetCheckCandidates.length > 0) {
    const configs = await prisma.slideDefinition.findMany({
      where: {
        chapterId,
        slideKey: { in: assetCheckCandidates.map((d) => d.slideKey) },
      },
      select: { slideKey: true, templateKey: true, config: true },
    });
    for (const row of configs) {
      if (slideHasMissingRequiredAsset(row.slideKey, row.templateKey, row.config)) {
        assetMissingKeys.add(row.slideKey);
      }
    }
  }

  const counts: Record<string, number> = {};
  for (const def of defs) {
    if (!def.isEnabled || def.isArchived) {
      counts[def.slideKey] = 0;
      continue;
    }
    if (assetMissingKeys.has(def.slideKey)) {
      counts[def.slideKey] = 0;
      continue;
    }

    // Per-member slides are checked first — before the RULES_BASED type gate —
    // because slide_46_weekly_presentation carries slideType=RULES_BASED in the
    // DB even though it generates one rendered slide per seated member.
    if (PER_ACTIVE_MEMBER_SLIDES.has(def.slideKey)) {
      counts[def.slideKey] = weeklySlideCount;
      continue;
    }

    // C18: power slot slides — one rendered position per enabled slot.
    if (def.slideKey === "slide_46a_power_slots") {
      counts[def.slideKey] = powerSlotCount;
      continue;
    }

    // Rules-based slides (both explicitly typed RULES_BASED and DATA_DRIVEN
    // slides that are keyed into RULES_BASED_MAP) should number 0 when the
    // underlying rule would produce no rows.
    const rulesEntry = RULES_BASED_ENTRIES[def.slideKey];
    if (def.slideKey === "slide_37_champions") {
      const palmsPageCount = countPalmsChampionPages(rulesBasedCounts);
      if (palmsPageCount > 0) {
        counts[def.slideKey] = palmsPageCount;
        continue;
      }
      // PALMS has no positive champion. A DESIGNATION champions slide must
      // proceed to its mapping below so every manual fallback page is counted.
      if (def.slideType === "DESIGNATION") {
        // Fall through to the DESIGNATION accounting block.
      } else if (rulesEntry) {
        counts[def.slideKey] = 0;
        continue;
      }
    }
    if (def.slideType === "RULES_BASED" || (rulesEntry && def.slideType !== "DESIGNATION")) {
      if (rulesEntry) {
        // For RULES_BASED slides, rawCount is a data quantity (e.g. referral
        // count, member count for a tier, sum of champion winners across
        // categories) — the generator emits exactly 1 slide when data is
        // present and 0 when it isn't. R11 M35: slide_37_champions used to
        // render one slide per category, but champions_auto now puts ALL
        // winners on a single grid slide regardless of count, so numbering
        // matches every other RULES_BASED slide here.
        // C20: slide_03a_birthdays is the lone exception — paginates at 8
        // per page → ceil(count/8) slides.
        const isBirthdays = def.slideKey === "slide_03a_birthdays";
        const rawCount = rulesEntry(rulesBasedCounts).count;
        if (isBirthdays) {
          counts[def.slideKey] = rawCount > 0 ? Math.ceil(rawCount / 8) : 0;
        } else {
          counts[def.slideKey] = rawCount > 0 ? 1 : 0;
        }
      } else {
        // RULES_BASED slide we don't have a rule-counter for — default to 1
        // so it still appears in the numbering. Same safe fallback the pure
        // function uses for unknown keys.
        counts[def.slideKey] = 1;
      }
      continue;
    }

    if (def.slideType === "DESIGNATION") {
      const mapping = mappingBySlideKey.get(def.slideKey);
      if (!mapping) {
        // R11 M33: Phantom DESIGNATION (no RoleSlideMapping) renders as a
        // placeholder slide regardless. Python's slide_templates.py emits a
        // slide whenever `template_name in TEMPLATE_MAP` (lines 72-107) — the
        // empty-data path doesn't short-circuit. Pre-R11 we returned 0 here,
        // which compounded a +1 deck offset for every subsequent slide past
        // the phantom. Now we return 1 to match the renderer's behavior so
        // the helper's slide # matches the deck position 1:1.
        counts[def.slideKey] = 1;
        continue;
      }
      const memberCount = mapping.roleDefinition._count.designations;
      const templateKey = (mapping.templateKey ?? def.templateKey) as string;
      const videoCount = SPONSOR_SEQUENCE_TEMPLATES.has(templateKey)
        ? videoCountsBySlideKey.get(def.slideKey) ?? 0
        : 0;
      if (MULTI_MEMBER_TEMPLATES.has(templateKey)) {
        counts[def.slideKey] = designationRolePageSizes(memberCount, templateKey, mapping.roleDefinition.maxPerSlide).length;
        continue;
      }
      counts[def.slideKey] = computeDesignationSlideCount({
        templateKey,
        memberCount,
        maxPerSlide: mapping.roleDefinition.maxPerSlide,
        maxSlidePages: resolveMaxSlidePages({
          templateKey,
          roleMaxSlidePages: mapping.roleDefinition.maxSlidePages,
          chapterChampionsMaxSlidePages: chapterChampionsMax,
        }),
        videoCount,
      });
      continue;
    }

    // STATIC or unknown DATA_DRIVEN (e.g. slide_28_global_stats,
    // slide_87_membership_this_week) — default to 1. These always render
    // exactly one slide with a single big value or stat block.
    counts[def.slideKey] = 1;
  }

  return computeSlideNumberingPure(defs, counts);
}
