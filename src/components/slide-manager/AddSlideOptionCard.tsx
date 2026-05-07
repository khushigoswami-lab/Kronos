"use client";

/**
 * R10 / M31 — single option-card primitive used in the Add Slide dialog
 * step 1 grid. Five of these render side-by-side; clicking one moves the
 * dialog to step 2 with that option pre-selected.
 *
 * Presentational only — the parent owns selection state and step transitions.
 *
 * Accessibility:
 *   - Native <button> so keyboard activation (Enter/Space) works without
 *     extra handlers.
 *   - aria-pressed reflects selection state (toggle-button semantics).
 *   - 44px minimum touch target on small screens; the inner padding +
 *     icon row land us comfortably above that.
 *   - Visible focus ring via focus-visible:ring-* utilities.
 */

import * as React from "react";
import { cn } from "@/lib/utils";

export type AddSlideOptionValue = "a" | "b" | "c" | "d" | "e";

export interface AddSlideOptionCardProps {
  value: AddSlideOptionValue;
  label: string;
  description: string;
  icon?: React.ReactNode;
  selected: boolean;
  onClick: () => void;
}

export function AddSlideOptionCard({
  value,
  label,
  description,
  icon,
  selected,
  onClick,
}: AddSlideOptionCardProps) {
  return (
    <button
      type="button"
      data-option-value={value}
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        // Base card chrome.
        "group relative flex flex-col items-start gap-2 rounded-xl border bg-card p-4 text-left",
        "min-h-[7rem] sm:min-h-[8rem]",
        // Motion + interaction.
        "transition-all duration-150 ease-out",
        "hover:border-primary/50 hover:shadow-sm",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        "cursor-pointer",
        // Selected state.
        selected && "border-primary bg-primary/5 shadow-sm ring-1 ring-primary/40",
      )}
    >
      {icon && (
        <div
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-lg shrink-0",
            selected
              ? "bg-primary/15 text-primary"
              : "bg-muted text-muted-foreground group-hover:text-foreground",
          )}
          aria-hidden="true"
        >
          {icon}
        </div>
      )}
      <div className="flex-1 min-w-0">
        <div className="text-sm font-semibold leading-tight">{label}</div>
        <div className="mt-1 text-xs text-muted-foreground leading-snug">
          {description}
        </div>
      </div>
    </button>
  );
}
