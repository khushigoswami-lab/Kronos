import type { SlideDefinition } from "@/hooks/useSlideDefinitions";

/**
 * Predicate gating which slides expose the Pencil edit button (and the
 * "Content set / Needs content" badge) in /slide-manager.
 *
 * Both DATA_DRIVEN and STATIC slides are "VP/admin uploads content" rows per
 * the catalog comments. STATIC was previously excluded, which left Silver
 * Sponsor A-F video slides (seeded as STATIC, templateKey="video") with no
 * way to open the upload sheet. DESIGNATION and RULES_BASED slides are
 * configured elsewhere (Designations editor / rule-coupled) and do not get
 * the inline editor.
 */
export function isEditableContent(slide: Pick<SlideDefinition, "slideType">): boolean {
  return slide.slideType === "DATA_DRIVEN" || slide.slideType === "STATIC";
}
