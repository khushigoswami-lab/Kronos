import { prisma } from "@/lib/prisma";
import { computeSlideNumberingPure as _computeSlideNumberingPure } from "./slide-numbering.mjs";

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

  const counts: Record<string, number> = {};
  for (const def of defs) {
    if (!def.isEnabled) {
      counts[def.slideKey] = 0;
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

    // STATIC, RULES_BASED, or unknown DATA_DRIVEN — default to 1. The pure
    // function also defaults to 1 when the key is missing; we set it
    // explicitly for clarity.
    counts[def.slideKey] = 1;
  }

  return computeSlideNumberingPure(defs, counts);
}
