import type { SlideDefinition } from "@/hooks/useSlideDefinitions";

/**
 * Build the slide enable/disable toggle handler used by SlideManagerPage.
 *
 * Post-deploy fix #5: prior to this extraction the toggle handler only
 * mutated local state and set `hasUnsavedChanges = true`, requiring the
 * user to click "Save Changes" to persist. Users reported the toggle
 * appeared to do nothing — they didn't realise the explicit-save step
 * existed. This handler now persists immediately via `updateSlideAsync`,
 * with optimistic local-state update and rollback on API failure.
 *
 * Pure function — accepts the dependencies as arguments and returns the
 * async handler. Lets us unit-test the behaviour without mounting the
 * full SlideManagerPage (which depends on chapter context, react-query,
 * dnd-kit, etc.).
 */
export function buildSlideToggleHandler({
  slides,
  setSlides,
  updateSlideAsync,
  onError,
}: {
  slides: SlideDefinition[] | null;
  setSlides: (next: SlideDefinition[] | null) => void;
  updateSlideAsync: (args: { slideId: string; isEnabled: boolean }) => Promise<unknown>;
  onError?: (err: unknown) => void;
}) {
  return async function handleToggle(slideId: string, enabled: boolean): Promise<void> {
    if (!slides) return;
    // Optimistic local update — UI reflects new state immediately.
    const optimistic = slides.map((s) =>
      s.id === slideId ? { ...s, isEnabled: enabled } : s,
    );
    setSlides(optimistic);
    try {
      await updateSlideAsync({ slideId, isEnabled: enabled });
    } catch (err) {
      // Roll back to the original snapshot so the UI doesn't lie about state.
      setSlides(slides);
      onError?.(err);
    }
  };
}
