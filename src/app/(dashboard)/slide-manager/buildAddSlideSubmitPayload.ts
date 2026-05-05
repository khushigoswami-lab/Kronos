/**
 * Pure helper extracted from `AddSlideDialog` (slide-manager/page.tsx).
 *
 * After M22, the Add Slide dialog only creates STATIC custom slides — the
 * 4-option Type picker is gone. The user picks a Section, an "Insert After"
 * anchor, and a Template (default `"blank"`). This helper builds the POST
 * body so the dialog component stays declarative and the payload shape is
 * unit-testable in isolation.
 *
 * Insert-After semantics:
 *   - "__end__" sentinel → omit `displayOrder`; the API appends.
 *   - "__start__" sentinel → land before the section's first slide. We do
 *     this by passing the first slide's `displayOrder`; the server shifts
 *     it (and everything ≥ it) up by 1, so the new slide takes that slot.
 *   - any other value is a slide id → `displayOrder = target.displayOrder + 1`.
 *
 * Section is preserved separately on the row (it isn't derived from the
 * insert-after target — the Section select is the authoritative choice).
 *
 * The submitted slide is always:
 *   - slideType: "STATIC"     (hardcoded — no DATA_DRIVEN / DESIGNATION /
 *                              RULES_BASED from this dialog anymore)
 *   - isCustom: true (server-side)
 *
 * config defaults:
 *   - "image_slide" → `{ full_slide: "true" }` to match the legacy
 *     "phones on silent" full-bleed default that admins relied on.
 *   - everything else → `undefined` (server defaults to `{}`).
 */

import type { SlideDefinition } from "@/hooks/useSlideDefinitions";

export const INSERT_AT_END = "__end__" as const;
export const INSERT_AT_START = "__start__" as const;

export interface AddSlideFormState {
  label: string;
  section: string;
  templateKey: string;
  /** Either a slide id, INSERT_AT_END, or INSERT_AT_START. */
  insertAfterId: string;
}

export interface AddSlideSubmitPayload {
  label: string;
  slideType: "STATIC";
  section: string;
  templateKey: string;
  config?: Record<string, unknown>;
  displayOrder?: number;
}

export function buildAddSlideSubmitPayload(
  form: AddSlideFormState,
  slides: SlideDefinition[]
): AddSlideSubmitPayload {
  const label = form.label.trim();
  const section = form.section;
  const templateKey = form.templateKey;

  const config: Record<string, unknown> | undefined =
    templateKey === "image_slide" ? { full_slide: "true" } : undefined;

  let displayOrder: number | undefined;
  const sectionSlides = slides
    .filter((s) => s.section === section)
    .sort((a, b) => a.displayOrder - b.displayOrder);

  if (form.insertAfterId === INSERT_AT_END) {
    // Omit displayOrder — server appends to the end of the deck.
    displayOrder = undefined;
  } else if (form.insertAfterId === INSERT_AT_START) {
    if (sectionSlides.length > 0) {
      displayOrder = sectionSlides[0].displayOrder;
    }
    // empty section → fall through to undefined → server appends.
  } else {
    const target = slides.find((s) => s.id === form.insertAfterId);
    if (target) displayOrder = target.displayOrder + 1;
  }

  const payload: AddSlideSubmitPayload = {
    label,
    slideType: "STATIC",
    section,
    templateKey,
  };
  if (config !== undefined) payload.config = config;
  if (displayOrder !== undefined) payload.displayOrder = displayOrder;
  return payload;
}
