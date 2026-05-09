"use client";

import { useCallback, useState } from "react";
import { Loader2, Shuffle } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type ShuffleButtonProps = {
  /** Disabled when there is no DRAFT to shuffle. */
  disabled?: boolean;
  /** Currently in flight. */
  isPending?: boolean;
  /** Called after the user confirms the overwrite. */
  onConfirm: () => void;
  /** Optional label override (defaults to the action button copy). */
  label?: string;
  /** Render as full-width side-panel row instead of a primary button. */
  variant?: "panel" | "primary";
};

/**
 * Shuffle button — ALWAYS confirms before overwriting the current draft.
 *
 * The confirmation step is the single source of truth for this UX. Lock /
 * visitor-anchor seats are preserved by the API, but the user-facing copy
 * still flags it as a destructive action.
 */
export function ShuffleButton({
  disabled = false,
  isPending = false,
  onConfirm,
  label = "Shuffle free seats",
  variant = "panel",
}: ShuffleButtonProps) {
  const [open, setOpen] = useState(false);

  const handleClick = useCallback(() => setOpen(true), []);
  const handleConfirm = useCallback(() => {
    setOpen(false);
    onConfirm();
  }, [onConfirm]);

  if (variant === "panel") {
    return (
      <>
        <button
          type="button"
          disabled={disabled || isPending}
          onClick={handleClick}
          className="w-full flex items-center justify-between text-left px-[10px] py-[7px] rounded-[5px] cursor-pointer transition-all duration-150 mb-1 disabled:opacity-50 disabled:cursor-not-allowed"
          style={{
            background: "var(--card)",
            border: "1px solid var(--border)",
            color: "var(--foreground)",
            fontSize: "12px",
            fontWeight: 500,
            fontFamily: "inherit",
          }}
          onMouseEnter={(e) => {
            if (disabled || isPending) return;
            const el = e.currentTarget;
            el.style.background = "var(--card-hover, var(--accent))";
            el.style.borderColor = "var(--border-strong, var(--border))";
          }}
          onMouseLeave={(e) => {
            const el = e.currentTarget;
            el.style.background = "var(--card)";
            el.style.borderColor = "var(--border)";
          }}
        >
          <span className="flex items-center gap-2">
            {isPending ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Shuffle className="w-3 h-3" />
            )}
            {label}
          </span>
          <span
            aria-hidden="true"
            style={{
              color: "var(--text-subtle, var(--muted-foreground))",
              fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
            }}
          >
            ⇆
          </span>
        </button>
        <ConfirmShuffleDialog
          open={open}
          onCancel={() => setOpen(false)}
          onConfirm={handleConfirm}
        />
      </>
    );
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        disabled={disabled || isPending}
        onClick={handleClick}
        className="gap-2"
      >
        {isPending ? (
          <Loader2 className="w-3 h-3 animate-spin" />
        ) : (
          <Shuffle className="w-3 h-3" />
        )}
        {label}
      </Button>
      <ConfirmShuffleDialog
        open={open}
        onCancel={() => setOpen(false)}
        onConfirm={handleConfirm}
      />
    </>
  );
}

function ConfirmShuffleDialog({
  open,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Shuffle free seats?</DialogTitle>
          <DialogDescription>
            This will randomly re-assign every free (unlocked, non-visitor)
            seat in the current draft. Locked seats and visitor anchors are
            preserved. Avoidance pairs are respected. The published seating is
            unchanged.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button onClick={onConfirm}>Shuffle</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
