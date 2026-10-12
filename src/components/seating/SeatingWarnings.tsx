import type { SeatingDeckImpact } from "@/lib/seating/deck-impact";

export function SeatingWarnings({ impact, viewingDraft }: { impact?: SeatingDeckImpact; viewingDraft: boolean }) {
  if (!impact) return null;
  const dropped = impact.droppedSeats.length;
  const unseated = impact.unseatedActiveMemberIds.length;
  const mismatch = viewingDraft && impact.draftDiffersFromPublished;
  if (!dropped && !unseated && !mismatch) return null;
  return (
    <div role="status" aria-label="Deck seating notices" className="shrink-0 space-y-2 border-b border-border bg-card px-4 py-3 text-sm text-foreground">
      {dropped > 0 && (
        <p>{dropped} seated {dropped === 1 ? "member is" : "members are"} dropped from the deck. {impact.source} seating: {dropped === 1 ? "seat" : "seats"} {impact.droppedSeats.map(s => s.seatNumber).join(", ")}. Replace or clear these occupants.</p>
      )}
      {unseated > 0 && <p>{unseated} ACTIVE {unseated === 1 ? "member is" : "members are"} unseated in the deck&apos;s {impact.source === "ACTIVE_MEMBERS" ? "active roster" : `${impact.source} seating`}. Assign a seat in the order used by the deck.</p>}
      {mismatch && <p><strong>deck uses PUBLISHED, you are looking at DRAFT</strong>. Publish the draft to use these changes in the deck.</p>}
    </div>
  );
}
