import { computeDragEndUpdate } from "./compute-drag-end-update";
import { flattenIntoSectionBlocks } from "./section-flatten";

/**
 * R9 / M29 — section-block enforcement handlers.
 *
 * Both handlers are extracted from page.tsx so they can be unit-tested
 * without mounting the slide-manager component (which depends on chapter
 * context, react-query, dnd-kit, sonner). Each accepts its setters as
 * arguments and returns a closure the page can call directly.
 *
 * The contract both share: AFTER any local-state mutation, re-flatten the
 * resulting array into configured section blocks and re-emit
 * displayOrder = i + 1 across the whole deck. This guarantees the local
 * preview never shows interleaved sections, matching the configured
 * iteration order in groupedSlides.
 */
export interface SectionBlockSlide {
  id: string;
  section: string;
  displayOrder: number;
}

interface BuildDragEndDeps<T extends SectionBlockSlide> {
  configuredSections?: readonly string[];
  getSlides: () => T[] | null;
  setSlides: (next: T[]) => void;
  setHasUnsavedChanges: (dirty: boolean) => void;
  toastSuccess: (msg: string) => void;
}

interface DragEndArgs {
  activeId: string;
  overId: string;
}

/**
 * Build the handleDragEnd handler that runs after a @dnd-kit drag ends in
 * /slide-manager. Computes the new ordering via the existing
 * computeDragEndUpdate helper, re-flattens into section blocks, re-emits
 * sequential displayOrder, and fires a toast on cross-section moves.
 */
export function buildHandleSectionBlockDragEnd<T extends SectionBlockSlide>(
  deps: BuildDragEndDeps<T>,
) {
  return function handleDragEnd({ activeId, overId }: DragEndArgs): void {
    const slides = deps.getSlides();
    if (!slides) return;

    // Capture the dragged slide's source section before computing the
    // update — the post-update record carries the (possibly new) target
    // section, so we need the pre-state to detect cross-section moves.
    const sourceSection = slides.find((s) => s.id === activeId)?.section;

    const reordered = computeDragEndUpdate(slides, activeId, overId);
    if (!reordered) return;

    const reflatten = flattenIntoSectionBlocks(reordered, deps.configuredSections);
    const withNewOrder = reflatten.map((s, i) => ({
      ...s,
      displayOrder: i + 1,
    }));
    deps.setSlides(withNewOrder);
    deps.setHasUnsavedChanges(true);

    const dragged = withNewOrder.find((s) => s.id === activeId);
    if (
      dragged &&
      sourceSection !== undefined &&
      sourceSection !== dragged.section
    ) {
      deps.toastSuccess(`Moved to ${dragged.section}`);
    }
  };
}

interface BuildMoveSlideDeps<T extends SectionBlockSlide> {
  configuredSections?: readonly string[];
  getSlides: () => T[] | null;
  setSlides: (next: T[]) => void;
  setHasUnsavedChanges: (dirty: boolean) => void;
  toastSuccess: (msg: string) => void;
}

/**
 * Build the handleMoveSlide handler driven by the per-row Move-to-section
 * dropdown. Updates the chosen slide's section, re-flattens, re-emits
 * displayOrder, marks the page dirty, and fires a Sonner toast.
 */
export function buildHandleMoveSlide<T extends SectionBlockSlide>(
  deps: BuildMoveSlideDeps<T>,
) {
  return function handleMoveSlide(
    slideId: string,
    targetSection: string,
  ): void {
    const slides = deps.getSlides();
    if (!slides) return;

    // Bump the moved slide's displayOrder to the deck-wide max + 1 so the
    // section flattener (which sorts within section by displayOrder)
    // places it at the END of its new section's block. Without this bump
    // the moved slide would sort by its original displayOrder and land
    // somewhere inside the new section.
    const maxDisplayOrder = slides.reduce(
      (m, s) => (s.displayOrder > m ? s.displayOrder : m),
      0,
    );
    const updated = slides.map((s) =>
      s.id === slideId
        ? { ...s, section: targetSection, displayOrder: maxDisplayOrder + 1 }
        : s,
    );
    const reflatten = flattenIntoSectionBlocks(updated, deps.configuredSections);
    const withNewOrder = reflatten.map((s, i) => ({
      ...s,
      displayOrder: i + 1,
    }));
    deps.setSlides(withNewOrder);
    deps.setHasUnsavedChanges(true);
    deps.toastSuccess(`Moved to ${targetSection}`);
  };
}
