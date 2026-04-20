import { prisma } from "@/lib/prisma";
import { loadRulesBasedCounts, type RulesBasedCounts } from "./rules-based-counts";
import { RULES_BASED_MAP } from "./slide-health.mjs";
import { computeSlideNumberingPure as _computeSlideNumberingPure } from "./slide-numbering.mjs";

// Shape of each entry in RULES_BASED_MAP (imported from slide-health.mjs, which
// is authored as a .mjs so node:test can consume it without TS tooling).
type RulesBasedEntry = (counts: RulesBasedCounts) => { count: number; note: string };
const RULES_BASED_ENTRIES = RULES_BASED_MAP as Record<string, RulesBasedEntry | undefined>;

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
  return _computeSlideNumberingPure(defs, counts) as Record<string, SlideRange>;
}

// Templates that render a list of members and therefore split across
// multiple slides when a role has more members than `maxPerSlide`. Mirrors
// `MULTI_MEMBER_TEMPLATES` in `./generators/designation.ts`.
const MULTI_MEMBER_TEMPLATES = new Set<string>(["multi_person"]);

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
  defs: NumberingSlideDef[]
): Promise<Record<string, SlideRange>> {
  // One DB round-trip for active members used by per-member DATA_DRIVEN slides
  const activeMemberCount = await prisma.member.count({
    where: { chapterId, status: "ACTIVE" },
  });

  // One DB round-trip for all role-slide mappings in this chapter. We key by
  // the mapping's `slideId` (which stores the slideKey, not the SlideDefinition
  // primary key — see generators/designation.ts for the same convention).
  const mappings = await prisma.roleSlideMapping.findMany({
    where: { roleDefinition: { chapterId } },
    select: {
      slideId: true,
      templateKey: true,
      roleDefinition: {
        select: {
          maxPerSlide: true,
          _count: { select: { designations: true } },
        },
      },
    },
  });
  const mappingBySlideKey = new Map(mappings.map((m) => [m.slideId, m]));

  // Rules-based per-slide counts (Green Smiley, club tiers, champions, weekly
  // SLIPS totals, PALMS referrals). Same loader as the slide-health endpoint.
  const rulesBasedCounts = await loadRulesBasedCounts(chapterId);

  const counts: Record<string, number> = {};
  for (const def of defs) {
    if (!def.isEnabled) {
      counts[def.slideKey] = 0;
      continue;
    }

    // Rules-based slides (both explicitly typed RULES_BASED and DATA_DRIVEN
    // slides that are keyed into RULES_BASED_MAP) should number 0 when the
    // underlying rule would produce no rows.
    const rulesEntry = RULES_BASED_ENTRIES[def.slideKey];
    if (def.slideType === "RULES_BASED" || rulesEntry) {
      if (rulesEntry) {
        counts[def.slideKey] = rulesEntry(rulesBasedCounts).count > 0 ? 1 : 0;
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
        // No role assigned — slide will render empty or skip. Treat as 0 so
        // we don't mis-allocate a position to a row that won't appear.
        counts[def.slideKey] = 0;
        continue;
      }
      const memberCount = mapping.roleDefinition._count.designations;
      if (memberCount === 0) {
        counts[def.slideKey] = 0;
        continue;
      }
      const templateKey = mapping.templateKey ?? def.templateKey;
      if (MULTI_MEMBER_TEMPLATES.has(templateKey)) {
        const max = mapping.roleDefinition.maxPerSlide || 8;
        counts[def.slideKey] = Math.max(1, Math.ceil(memberCount / max));
      } else {
        // single_person / side_by_side / committee → always one rendered slide
        counts[def.slideKey] = 1;
      }
      continue;
    }

    if (def.slideType === "DATA_DRIVEN" && PER_ACTIVE_MEMBER_SLIDES.has(def.slideKey)) {
      counts[def.slideKey] = activeMemberCount;
      continue;
    }

    // STATIC or unknown DATA_DRIVEN (e.g. slide_28_global_stats,
    // slide_87_membership_this_week) — default to 1. These always render
    // exactly one slide with a single big value or stat block.
    counts[def.slideKey] = 1;
  }

  return computeSlideNumberingPure(defs, counts);
}
