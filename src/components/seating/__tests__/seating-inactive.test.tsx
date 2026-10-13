import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SeatCell } from "../SeatCell";
import { AtAGlance } from "../AtAGlance";

const member = { id: "test-inactive", firstName: "Test", lastName: "Holder", status: "INACTIVE" };
const inactive = { seatNumber: 1, assignmentType: "FREE" as const, member, role: null, isVisitorAnchor: false };
describe("06B seating display", () => {
  it.each(["INACTIVE", "ON_LEAVE"])("shows a visible and accessible replacement marker for %s", status => {
    const row = { ...inactive, member: { ...member, status } };
    render(<SeatCell assignment={row} />);
    expect(screen.getByText("inactive - replace")).toBeVisible();
    expect(screen.getByRole("button", { name: /Test Holder.*inactive - replace/i })).toBeInTheDocument();
  });
  it("counts only ACTIVE members as seated while keeping physical empty seats accurate", () => {
    const active = { ...inactive, seatNumber: 2, member: { ...member, id: "test-active", status: "ACTIVE" } };
    render(<AtAGlance assignments={[inactive, active]} layout={{ ltSeats: 3, innerPerSide: 1, middlePerSide: 0, outerPerSide: 0 }} />);
    expect(screen.getByLabelText("Seated: 1")).toBeInTheDocument();
    expect(screen.getByLabelText("Empty: 3")).toBeInTheDocument();
  });
});
