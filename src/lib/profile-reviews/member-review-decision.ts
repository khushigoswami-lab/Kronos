export type ReviewDecisionStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface ReviewDecisionRow {
  id: string;
  status: ReviewDecisionStatus;
  rejectReason: string | null;
  reviewedAt: Date | null;
  decisionAcknowledgedAt: Date | null;
}

export interface MemberReviewDecision {
  id: string;
  status: "APPROVED" | "REJECTED";
  rejectReason: string | null;
  reviewedAt: string;
}

const SUPERSEDED_REASON = "Superseded by approved submission";

/**
 * Pick the one review outcome to show the member as a popup.
 * Approvals win over auto-rejected sibling submissions.
 */
export function pickMemberReviewDecision(
  rows: ReviewDecisionRow[],
): MemberReviewDecision | null {
  const unacked = rows.filter(
    (row) =>
      (row.status === "APPROVED" || row.status === "REJECTED") &&
      row.decisionAcknowledgedAt == null &&
      row.reviewedAt != null &&
      row.rejectReason !== SUPERSEDED_REASON,
  );

  const approved = unacked.find((row) => row.status === "APPROVED");
  const chosen = approved ?? unacked[0];
  if (!chosen || !chosen.reviewedAt) return null;

  return {
    id: chosen.id,
    status: chosen.status === "REJECTED" ? "REJECTED" : "APPROVED",
    rejectReason: chosen.rejectReason,
    reviewedAt: chosen.reviewedAt.toISOString(),
  };
}
