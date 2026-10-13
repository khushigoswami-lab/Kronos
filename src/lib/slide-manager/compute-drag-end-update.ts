export interface DragSlide {
  id: string;
  displayOrder: number;
  section: string;
}

const SECTION_PREFIX = "section:";

/**
 * Compute the new slides array after a drag-end event in /slide-manager.
 *
 * Pure function so it can be unit-tested without React or @dnd-kit's runtime.
 * Handles both branches of the existing handleDragEnd:
 *   - overId is a slide id -> same-section moves land at the target index;
 *     cross-section moves land before the target and adopt its section.
 *   - overId starts with `section:` -> append the dragged slide at the end of
 *     that section (and update its section).
 *
 * Returns null on no-ops (no actual change) so the caller can skip a setState.
 *
 * The bug this replaces: the previous implementation in page.tsx computed
 * newIndex against the pre-removal array but forgot to decrement by 1 after
 * splice(oldIndex, 1) shifted later indices down. That made forward
 * cross-section drags land one slot past their target — which on the deck's
 * last slide put the dragged slide at the very end of the deck. Using
 * post-removal indexing (or @dnd-kit's arrayMove with the same calculation
 * applied) makes the math correct in every direction.
 */
export function computeDragEndUpdate<T extends DragSlide>(
  slides: ReadonlyArray<T>,
  activeId: string,
  overId: string,
): T[] | null {
  if (!overId) return null;

  const oldIndex = slides.findIndex((s) => s.id === activeId);
  if (oldIndex === -1) return null;

  const isSectionDrop = overId.startsWith(SECTION_PREFIX);

  if (isSectionDrop) {
    const targetSection = overId.slice(SECTION_PREFIX.length);
    return moveToEndOfSection(slides, oldIndex, targetSection);
  }

  if (activeId === overId) return null;

  const overIndex = slides.findIndex((s) => s.id === overId);
  if (overIndex === -1) return null;

  const targetSection = slides[overIndex].section;
  const movedSection = slides[oldIndex].section;
  if (oldIndex === overIndex && movedSection === targetSection) return null;

  const without = slides.slice();
  const [moved] = without.splice(oldIndex, 1);
  const insertAt = movedSection === targetSection
    ? overIndex
    : overIndex > oldIndex ? overIndex - 1 : overIndex;
  without.splice(insertAt, 0, { ...moved, section: targetSection });

  return renumber(without);
}

function moveToEndOfSection<T extends DragSlide>(
  slides: ReadonlyArray<T>,
  oldIndex: number,
  targetSection: string,
): T[] | null {
  const moved = slides[oldIndex];
  const without = slides.slice();
  without.splice(oldIndex, 1);

  let insertAt = without.length;
  for (let i = without.length - 1; i >= 0; i -= 1) {
    if (without[i].section === targetSection) {
      insertAt = i + 1;
      break;
    }
  }

  if (
    moved.section === targetSection &&
    insertAt === oldIndex
  ) {
    return null;
  }

  without.splice(insertAt, 0, { ...moved, section: targetSection });
  return renumber(without);
}

function renumber<T extends DragSlide>(slides: T[]): T[] {
  return slides.map((s, i) => ({ ...s, displayOrder: i + 1 }));
}
