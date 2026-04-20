"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Save, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface UnsavedChangesBarProps {
  /**
   * Whether there are unsaved edits. When false, the bar renders nothing so
   * the clean state has zero visual footprint.
   */
  hasChanges: boolean;
  /**
   * Optional count of individual changes. When provided and >0, the bar shows
   * "N unsaved change(s)". Falsy values fall back to "Unsaved changes".
   */
  changeCount?: number;
  /** True while the save mutation is in flight. */
  isSaving: boolean;
  /**
   * False when saving is blocked (e.g. duplicate sub-role titles). Disables
   * the Save button and the Cmd/Ctrl+S shortcut. The beforeunload guard still
   * fires while `hasChanges=true` — we don't want to silently let the user
   * discard unsaved work just because it can't be saved.
   */
  canSave: boolean;
  /** Tooltip explaining why the Save button is disabled when !canSave. */
  disabledReason?: string;
  onSave: () => void | Promise<void>;
}

const SAVED_CONFIRMATION_MS = 1000;

/**
 * Sticky "Unsaved Changes" save bar for long forms.
 *
 * - Clean state (no unsaved edits): renders nothing.
 * - Dirty state: slides in and stays until saved.
 * - After successful save: briefly shows a green "Saved" flash, then fades.
 * - Keyboard: Cmd/Ctrl+S triggers the save handler (when canSave).
 * - Navigation guard: blocks window unload while there are unsaved changes.
 *
 * Responsive:
 * - <640px: anchored to the bottom of the viewport with safe-area padding,
 *   full-width primary button stacked under a dirty indicator.
 * - >=640px: anchored to the top of the scroll container, single horizontal
 *   row with the dirty indicator on the left and the Save button on the right.
 *   Inner content is constrained to max-w-7xl so ultra-wide monitors still
 *   show the save button inside the user's focal zone.
 */
export function UnsavedChangesBar({
  hasChanges,
  changeCount,
  isSaving,
  canSave,
  disabledReason,
  onSave,
}: UnsavedChangesBarProps) {
  // Track the transient "Saved" green flash. We hold onto it long enough for
  // the user to register the confirmation, then fade the whole bar out.
  const [flashSaved, setFlashSaved] = useState(false);
  const wasSaving = useRef(false);

  // Detect the isSaving=true -> false transition *while* still hasChanges was
  // true at the moment the save started, so we can decide whether the save
  // succeeded (transitions to hasChanges=false) or failed (stays true).
  const hadChangesAtSaveStart = useRef(false);

  useEffect(() => {
    if (isSaving && !wasSaving.current) {
      // Save just started — remember whether we had work pending.
      hadChangesAtSaveStart.current = hasChanges;
    }
    if (!isSaving && wasSaving.current) {
      // Save just finished. If changes cleared, show the success flash.
      if (hadChangesAtSaveStart.current && !hasChanges) {
        setFlashSaved(true);
        const t = window.setTimeout(() => setFlashSaved(false), SAVED_CONFIRMATION_MS);
        return () => window.clearTimeout(t);
      }
    }
    wasSaving.current = isSaving;
  }, [isSaving, hasChanges]);

  // Cmd/Ctrl+S shortcut. Attach even when !canSave so we can preventDefault
  // and avoid letting the browser pop its "Save Page As" dialog during a
  // review — but don't actually call onSave unless saving is permitted.
  useEffect(() => {
    if (!hasChanges) return;
    const handler = (e: KeyboardEvent) => {
      const isSaveKey =
        (e.key === "s" || e.key === "S") && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey;
      if (!isSaveKey) return;
      e.preventDefault();
      if (canSave && !isSaving) {
        void onSave();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [hasChanges, canSave, isSaving, onSave]);

  // beforeunload guard. Runs while hasChanges is true regardless of canSave —
  // blocking an unsaveable tab close is still preferable to silently losing
  // the user's edits.
  useEffect(() => {
    if (!hasChanges) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Modern browsers ignore the returnValue string but still require it
      // to be set for the prompt to appear.
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [hasChanges]);

  // Render nothing in the fully clean steady state.
  if (!hasChanges && !flashSaved) return null;

  const showSuccess = flashSaved && !hasChanges;
  const label = showSuccess
    ? "Saved"
    : typeof changeCount === "number" && changeCount > 0
      ? `${changeCount} ${changeCount === 1 ? "unsaved change" : "unsaved changes"}`
      : "Unsaved changes";

  return (
    <div
      data-testid="unsaved-changes-bar"
      role="region"
      aria-label={showSuccess ? "Changes saved" : "Unsaved changes"}
      aria-live="polite"
      className={cn(
        // Positioning:
        // - Mobile (<sm): fixed to the bottom edge, full-width.
        // - Tablet+ (sm:): fixed to the top edge. Left-offset matches the
        //   dashboard layout's 256px fixed sidebar at lg+ so the bar sits
        //   flush with the main content area instead of overlapping the nav.
        "z-30 border backdrop-blur-md",
        "fixed bottom-0 left-0 right-0 sm:bottom-auto sm:top-0 lg:left-64",
        // Safe-area padding on mobile for iPhone bottom bar / gesture areas.
        "pb-[env(safe-area-inset-bottom)] sm:pb-0",
        // Motion (entry). Respect reduced-motion via motion-safe:*.
        "motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200",
        "motion-safe:slide-in-from-bottom-4 sm:motion-safe:slide-in-from-top-4",
        // Color — amber while dirty, green while flashing "Saved".
        showSuccess
          ? "border-b-0 sm:border-b border-t border-emerald-500/50 bg-emerald-50/90 text-emerald-900 dark:bg-emerald-950/80 dark:text-emerald-100 motion-safe:animate-out motion-safe:fade-out motion-safe:duration-500 motion-safe:fill-mode-forwards"
          : "border-b-0 sm:border-b border-t border-amber-500/50 bg-amber-50/90 text-amber-900 dark:bg-amber-950/80 dark:text-amber-100",
      )}
    >
      <div
        className={cn(
          // Inner content is constrained so ultrawide screens don't push the
          // Save button into the far corner.
          "mx-auto flex max-w-7xl items-center gap-3 px-4 sm:px-6",
          // Phones: stacked vertically, bar ~72px tall with a big CTA.
          "h-auto min-h-[72px] flex-col py-2",
          // Tablet+: single 56px horizontal row.
          "sm:h-14 sm:min-h-0 sm:flex-row sm:justify-between sm:py-0",
        )}
      >
        <div className="flex w-full items-center gap-2 sm:w-auto">
          {showSuccess ? (
            <CheckCircle2
              className="h-4 w-4 flex-shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
          ) : (
            <span
              className={cn(
                "inline-block h-2 w-2 flex-shrink-0 rounded-full bg-amber-500",
                "motion-safe:animate-pulse",
              )}
              aria-hidden="true"
            />
          )}
          <span className="text-sm font-medium">{label}</span>
        </div>

        {!showSuccess && (
          <Button
            onClick={() => void onSave()}
            disabled={!canSave || isSaving}
            title={!canSave ? disabledReason : "Save changes (Ctrl/Cmd+S)"}
            className={cn(
              "w-full gap-2 sm:w-auto sm:min-w-[160px]",
              // 44pt touch target on phones.
              "h-11 sm:h-9",
              // Error ring when blocked (e.g. duplicate sub-roles).
              !canSave && "ring-2 ring-destructive/70",
            )}
          >
            {isSaving ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-4 w-4" aria-hidden="true" />
            )}
            Save Changes
          </Button>
        )}
      </div>
    </div>
  );
}
