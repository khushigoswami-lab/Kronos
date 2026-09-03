import type { SlideDefinition } from "@/hooks/useSlideDefinitions";

/**
 * Predicate gating which slides expose the Pencil edit button (and the
 * "Content set / Needs content" badge) in /slide-manager.
 *
 * - DATA_DRIVEN: VP/admin uploads content via Python schema.
 * - STATIC: VP/admin uploads content (e.g. Silver Sponsor A-F video, custom
 *   image_slide / title_only / text_content / big_value). Round 5 N3 lifted
 *   the gate to STATIC; R12 keeps that and additionally lets admins edit
 *   custom DESIGNATION rows (label-only, since member assignments come from
 *   /designations).
 * - DESIGNATION (system): configured in /designations, no inline edit.
 * - RULES_BASED: rule-coupled, no inline edit.
 */
export function isEditableContent(
  slide: Pick<SlideDefinition, "slideType" | "isCustom"> & { slideKey?: string },
): boolean {
  if (slide.slideKey === "slide_58_referral_last_month") return true;
  if (slide.slideType === "DATA_DRIVEN") return true;
  if (slide.slideType === "STATIC") return true;
  if (slide.slideType === "DESIGNATION" && slide.isCustom) return true;
  return false;
}
