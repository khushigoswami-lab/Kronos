import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { InProgressBadge } from "../InProgressBadge";

describe("InProgressBadge", () => {
  it("renders meetings-so-far / expected count", () => {
    render(<InProgressBadge meetingsSoFar={4} meetingsExpected={5} />);
    const badge = screen.getByTestId("in-progress-badge");
    expect(badge).toHaveTextContent(/In progress/i);
    expect(badge).toHaveTextContent(/4 of ~5 meetings so far/);
  });

  it('uses ARIA role="status" so screen readers announce', () => {
    render(<InProgressBadge meetingsSoFar={1} meetingsExpected={4} />);
    expect(screen.getByTestId("in-progress-badge")).toHaveAttribute("role", "status");
  });

  it("does not cap or round when soFar > expected (handles 27+ extra-meetings cases)", () => {
    render(<InProgressBadge meetingsSoFar={27} meetingsExpected={26} />);
    expect(screen.getByTestId("in-progress-badge")).toHaveTextContent(/27 of ~26/);
  });

  it("renders simple mode (no counts) when meetingsSoFar is omitted", () => {
    render(<InProgressBadge />);
    const badge = screen.getByTestId("in-progress-badge");
    expect(badge).toHaveTextContent(/In progress/i);
    expect(badge).not.toHaveTextContent(/meetings so far/);
  });

  it("renders simple mode when meetingsSoFar is null (pre-backfill data)", () => {
    render(<InProgressBadge meetingsSoFar={null} meetingsExpected={26} />);
    expect(screen.getByTestId("in-progress-badge")).not.toHaveTextContent(/meetings so far/);
  });
});
