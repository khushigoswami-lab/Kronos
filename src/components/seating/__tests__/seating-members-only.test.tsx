import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SeatCell } from "../SeatCell";
import { AtAGlance } from "../AtAGlance";
import type { ResolvedAssignment } from "@/types/seating";

const member = { id: "a", firstName: "Alice", lastName: "Zed", status: "ACTIVE" };
const assignment: ResolvedAssignment = { seatNumber: 7, assignmentType: "FREE", member, role: null, isVisitorAnchor: true };
describe("member only seating display", () => {
  it("displays a member as an ordinary seat despite a legacy visitor flag", () => {
    render(<SeatCell assignment={assignment} />);
    expect(screen.getByRole("button", { name: "Seat 007: Alice Zed" })).toHaveAttribute("data-variant", "free");
    expect(screen.queryByText("V")).not.toBeInTheDocument();
  });
  it("counts every configured empty position for a sparse member draft", () => {
    render(<AtAGlance assignments={[assignment]} layout={{ ltSeats: 3, innerPerSide: 2, middlePerSide: 0, outerPerSide: 1 }} />);
    expect(screen.getByLabelText("Empty: 8")).toBeInTheDocument();
    expect(screen.getByLabelText("Seated: 1")).toBeInTheDocument();
    expect(screen.queryByText(/visitor/i)).not.toBeInTheDocument();
  });
});
