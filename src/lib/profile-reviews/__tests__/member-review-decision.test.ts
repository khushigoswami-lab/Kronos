import { describe, it, expect } from "vitest";
import { pickMemberReviewDecision, type ReviewDecisionRow } from "../member-review-decision";

function row(overrides: Partial<ReviewDecisionRow> & Pick<ReviewDecisionRow, "id" | "status">): ReviewDecisionRow {
  return {
    rejectReason: null,
    reviewedAt: new Date("2026-08-18T10:00:00Z"),
    decisionAcknowledgedAt: null,
    ...overrides,
  };
}

describe("pickMemberReviewDecision", () => {
  it("returns null when there is nothing to show", () => {
    expect(pickMemberReviewDecision([])).toBeNull();
    expect(
      pickMemberReviewDecision([row({ id: "p", status: "PENDING", reviewedAt: null })]),
    ).toBeNull();
  });

  it("returns an unacknowledged approval", () => {
    const decision = pickMemberReviewDecision([
      row({ id: "a1", status: "APPROVED" }),
    ]);
    expect(decision).toEqual({
      id: "a1",
      status: "APPROVED",
      rejectReason: null,
      reviewedAt: "2026-08-18T10:00:00.000Z",
    });
  });

  it("returns an unacknowledged rejection with the VP reason", () => {
    const decision = pickMemberReviewDecision([
      row({
        id: "r1",
        status: "REJECTED",
        rejectReason: "Please match the BNI roster name",
      }),
    ]);
    expect(decision?.status).toBe("REJECTED");
    expect(decision?.rejectReason).toBe("Please match the BNI roster name");
  });

  it("ignores decisions the member already dismissed", () => {
    expect(
      pickMemberReviewDecision([
        row({
          id: "a1",
          status: "APPROVED",
          decisionAcknowledgedAt: new Date("2026-08-18T11:00:00Z"),
        }),
      ]),
    ).toBeNull();
  });

  it("prefers the approval over a superseded sibling rejection", () => {
    const decision = pickMemberReviewDecision([
      row({
        id: "r-old",
        status: "REJECTED",
        rejectReason: "Superseded by approved submission",
        reviewedAt: new Date("2026-08-18T10:01:00Z"),
      }),
      row({ id: "a1", status: "APPROVED", reviewedAt: new Date("2026-08-18T10:01:00Z") }),
    ]);
    expect(decision?.id).toBe("a1");
    expect(decision?.status).toBe("APPROVED");
  });
});
