import { describe, it, expect, beforeAll } from "vitest";
import { render, screen } from "@testing-library/react";
import { SeatingChart } from "../SeatingChart";
import type { ResolvedAssignment, SeatingLayout } from "@/types/seating";

// SeatingChart uses ResizeObserver for auto-scaling — stub it for jsdom.
beforeAll(() => {
  global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

// Small layout: 1 LT seat + 2 inner per side + 2 outer per side.
// With ltSeats=1: innerRight=[2,4], innerLeft=[3,5], outerRight=[6,8], outerLeft=[7,9]
const LAYOUT: SeatingLayout = {
  ltSeats: 1,
  innerPerSide: 2,
  middlePerSide: 0,
  outerPerSide: 2,
};

const ID1 = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";
const ID2 = "bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb";
const ID3 = "cccccccc-cccc-4ccc-cccc-cccccccccccc";
const ID4 = "dddddddd-dddd-4ddd-dddd-dddddddddddd";

function makeAssignment(seatNumber: number, memberId: string): ResolvedAssignment {
  return {
    seatNumber,
    assignmentType: "FREE",
    member: { id: memberId, firstName: "Member", lastName: String(seatNumber) },
    role: null,
    isVisitorAnchor: false,
  };
}

// All 3 showrunners in arm seats (not the LT head table seat):
// seat 2 = innerRight[0] → ID1
// seat 3 = innerLeft[0]  → ID2
// seat 4 = innerRight[1] → ID3
// seat 5 = innerLeft[1]  → ID4 (non-showrunner)
const assignments: ResolvedAssignment[] = [
  makeAssignment(2, ID1),
  makeAssignment(3, ID2),
  makeAssignment(4, ID3),
  makeAssignment(5, ID4),
];

describe("SeatingChart — multi-showrunner star indicators", () => {
  it("stars all 3 showrunner seats and leaves non-showrunner seats unstarred", () => {
    render(
      <SeatingChart
        layout={LAYOUT}
        assignments={assignments}
        editable
        showrunnerMemberIds={[ID1, ID2, ID3]}
      />,
    );

    // All 3 showrunner seats must render the aria-label="Showrunner" star
    const stars = screen.getAllByLabelText("Showrunner");
    expect(stars).toHaveLength(3);

    // queryAllByLabelText returning exactly 3 (not 4) confirms ID4 is not starred
    expect(screen.queryAllByLabelText("Showrunner")).toHaveLength(3);
  });
});

describe("SeatingChart — power team P badge", () => {
  it("renders P badge for power team members and not for others", () => {
    // ID1 and ID2 are power team; ID3 and ID4 are not
    render(
      <SeatingChart
        layout={LAYOUT}
        assignments={assignments}
        editable
        showrunnerMemberIds={[]}
        powerTeamMemberIds={[ID1, ID2]}
      />,
    );

    // 2 power team seats must render the aria-label="Power Team" badge
    const badges = screen.getAllByLabelText("Power Team");
    expect(badges).toHaveLength(2);

    // Exactly 2, confirming ID3 and ID4 don't get the badge
    expect(screen.queryAllByLabelText("Power Team")).toHaveLength(2);
  });

  it("renders no P badges when powerTeamMemberIds is empty", () => {
    render(
      <SeatingChart
        layout={LAYOUT}
        assignments={assignments}
        editable
        showrunnerMemberIds={[]}
        powerTeamMemberIds={[]}
      />,
    );

    expect(screen.queryAllByLabelText("Power Team")).toHaveLength(0);
  });

  it("preserves showrunner stars independently of power team badges", () => {
    // ID1 is both a showrunner AND power team
    render(
      <SeatingChart
        layout={LAYOUT}
        assignments={assignments}
        editable
        showrunnerMemberIds={[ID1]}
        powerTeamMemberIds={[ID1]}
      />,
    );

    expect(screen.getAllByLabelText("Showrunner")).toHaveLength(1);
    expect(screen.getAllByLabelText("Power Team")).toHaveLength(1);
  });
});

describe("SeatingChart — head table showrunner star + power team badge", () => {
  // ltSeats=3 → head seats are 1 (President), 2 (VP), 3 (Sec/Treasurer).
  const HEAD_LAYOUT: SeatingLayout = {
    ltSeats: 3,
    innerPerSide: 1,
    middlePerSide: 0,
    outerPerSide: 0,
  };

  // Seat 1 → ID1 (showrunner AND power team), Seat 2 → ID2 (plain — neither).
  // Seat 3 is left empty. Arm seats (4,5) are unassigned → no indicators there.
  const headAssignments: ResolvedAssignment[] = [
    makeAssignment(1, ID1),
    makeAssignment(2, ID2),
  ];

  it("renders the showrunner star and P badge on the head seat hosting a power-team showrunner", () => {
    render(
      <SeatingChart
        layout={HEAD_LAYOUT}
        assignments={headAssignments}
        showrunnerMemberIds={[ID1]}
        powerTeamMemberIds={[ID1]}
      />,
    );

    // Exactly one of each — from ID1's head seat. ID2 (plain) adds neither.
    expect(screen.getAllByLabelText("Showrunner")).toHaveLength(1);
    expect(screen.getAllByLabelText("Power Team")).toHaveLength(1);
  });

  it("renders neither indicator when no head member is a showrunner or power team", () => {
    render(
      <SeatingChart
        layout={HEAD_LAYOUT}
        assignments={headAssignments}
        showrunnerMemberIds={[]}
        powerTeamMemberIds={[]}
      />,
    );

    // Plain head members show neither a star nor a P badge.
    expect(screen.queryAllByLabelText("Showrunner")).toHaveLength(0);
    expect(screen.queryAllByLabelText("Power Team")).toHaveLength(0);
  });
});
