"use client";

import { useDraggable, useDroppable } from "@dnd-kit/core";
import { Lock, Unlock, Star } from "lucide-react";
import type { ResolvedAssignment } from "@/types/seating";
import { SeatCell } from "./SeatCell";

export type SeatChipProps = {
  assignment: ResolvedAssignment;
  /** True when this seat hosts the showrunner member (renders a small star). */
  isShowrunner?: boolean;
  /** True when drag-drop should be enabled (DRAFT mode + desktop only). */
  draggable?: boolean;
  isSelected?: boolean;
  onClick?: (seatNumber: number) => void;
  /** Click on the lock icon — toggles PERSON_LOCKED <-> FREE. */
  onLockToggle?: (seatNumber: number) => void;
  /** True when this member is in the power team (renders a "P" badge on the seat cell). */
  isPowerTeam?: boolean;
};

/**
 * SeatChip — thin drag-drop wrapper around SeatCell.
 *
 * Adds:
 *   - dnd-kit draggable handle (whole chip is the drag handle when `draggable`)
 *   - lock-icon affordance (click to toggle PERSON_LOCKED <-> FREE)
 *   - showrunner star indicator
 *
 * The underlying visual (variant colours, name, seat number) is delegated to
 * SeatCell so we never duplicate the styling rules.
 */
export function SeatChip({
  assignment,
  isShowrunner = false,
  draggable = false,
  isSelected,
  onClick,
  onLockToggle,
  isPowerTeam = false,
}: SeatChipProps) {
  const seatId = `seat-${assignment.seatNumber}`;
  const isLocked =
    assignment.assignmentType === "PERSON_LOCKED" ||
    assignment.assignmentType === "ROLE_LOCKED";
  const isEmpty = assignment.assignmentType === "EMPTY";
  const hasMember = assignment.member !== null;

  // Drag origin: only unlocked seats with a member can be dragged.
  // Locked members and empty cells cannot be dragged.
  const dragEnabled = draggable && hasMember && !isLocked;

  const {
    attributes,
    listeners,
    setNodeRef: setDragRef,
    isDragging,
  } = useDraggable({
    id: seatId,
    disabled: !dragEnabled,
    data: { seatNumber: assignment.seatNumber },
  });

  // Drop target: cannot drop onto locked seats or when not in editable draft mode
  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: seatId,
    disabled: !draggable || isLocked,
    data: { seatNumber: assignment.seatNumber },
  });

  // Combine drag + drop refs onto the same DOM node
  const setRefs = (el: HTMLDivElement | null) => {
    setDragRef(el);
    setDropRef(el);
  };

  return (
    <div
      ref={setRefs}
      // Spread drag listeners ONLY when draggable; otherwise SeatCell's onClick
      // would race with PointerDown handlers.
      {...(dragEnabled ? attributes : {})}
      {...(dragEnabled ? listeners : {})}
      style={{
        position: "relative",
        cursor: dragEnabled ? "grab" : isLocked && draggable ? "not-allowed" : undefined,
        opacity: isDragging ? 0.4 : 1,
        outline: isOver && draggable && !isLocked ? "2px solid var(--bni-red, #CF202E)" : undefined,
        outlineOffset: isOver ? "2px" : undefined,
        borderRadius: "4px",
        transition: "outline 80ms ease",
      }}
      data-dragging={isDragging || undefined}
      data-drop-target={isOver || undefined}
    >
      <SeatCell
        assignment={assignment}
        isSelected={isSelected}
        onClick={onClick}
        isPowerTeam={isPowerTeam}
        onLockToggle={draggable ? onLockToggle : undefined}
      />

      {/* Showrunner star — top-left corner, doesn't conflict with the tag in top-right */}
      {isShowrunner && !isEmpty && (
        <span
          aria-label="Showrunner"
          title="Showrunner"
          style={{
            position: "absolute",
            top: "1px",
            left: "1px",
            color: "var(--bni-red, #CF202E)",
            pointerEvents: "none",
            display: "flex",
            alignItems: "center",
          }}
        >
          <Star size={9} fill="currentColor" strokeWidth={1.5} />
        </span>
      )}

      {/* Lock toggle for unlocked seats in draft mode — click to lock */}
      {draggable && !isEmpty && !isLocked && onLockToggle && (
        <button
          type="button"
          aria-label="Lock seat"
          title="Lock seat"
          onPointerDown={(e) => {
            // Block dnd-kit from picking up this PointerDown as a drag start
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.stopPropagation();
            onLockToggle(assignment.seatNumber);
          }}
          style={{
            position: "absolute",
            bottom: "2px",
            right: "3px",
            background: "transparent",
            border: "none",
            padding: "0",
            margin: "0",
            cursor: "pointer",
            color: "var(--text-subtle, var(--muted-foreground))",
            display: "flex",
            alignItems: "center",
            opacity: 0.45,
            lineHeight: 0,
          }}
        >
          <Unlock size={9} strokeWidth={2} />
        </button>
      )}
    </div>
  );
}
