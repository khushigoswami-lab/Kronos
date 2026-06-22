import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { SeatCell } from "../SeatCell";
import type { ResolvedAssignment } from "@/types/seating";

function makeAssignment(opts: Partial<ResolvedAssignment> = {}): ResolvedAssignment {
  return {
    seatNumber: 5,
    assignmentType: "FREE",
    member: null,
    role: null,
    isVisitorAnchor: false,
    ...opts,
  };
}

describe("SeatCell resolveTag — no phantom LT tag", () => {
  it("renders no tag span for PERSON_LOCKED seat with no role", () => {
    // This is the post-CSV-import scenario: seat is locked to a person but has no role.
    // Before the fix this rendered an "LT" tag; after the fix it must render nothing.
    render(
      <SeatCell
        assignment={makeAssignment({
          seatNumber: 4,
          assignmentType: "PERSON_LOCKED",
          member: { id: "m1", firstName: "Alice", lastName: "Smith" },
          role: null,
        })}
      />,
    );

    // The tag element is the only span with textContent "LT" — must not exist
    const allSpans = document.querySelectorAll("span");
    const ltSpan = Array.from(allSpans).find((s) => s.textContent === "LT");
    expect(ltSpan).toBeUndefined();
  });

  it("renders no tag span for ROLE_LOCKED seat with no role object", () => {
    render(
      <SeatCell
        assignment={makeAssignment({
          seatNumber: 6,
          assignmentType: "ROLE_LOCKED",
          member: null,
          role: null,
        })}
      />,
    );

    const allSpans = document.querySelectorAll("span");
    const ltSpan = Array.from(allSpans).find((s) => s.textContent === "LT");
    expect(ltSpan).toBeUndefined();
  });

  it("renders the role slug tag for PERSON_LOCKED seat WITH a role", () => {
    render(
      <SeatCell
        assignment={makeAssignment({
          seatNumber: 1,
          assignmentType: "PERSON_LOCKED",
          member: { id: "m1", firstName: "Alice", lastName: "Smith" },
          role: { id: "r1", name: "Leadership Team", slug: "lt" },
        })}
      />,
    );

    // The LT slug should still show when role is actually present
    const allSpans = document.querySelectorAll("span");
    const ltSpan = Array.from(allSpans).find((s) => s.textContent === "LT");
    expect(ltSpan).toBeDefined();
  });

  it("renders V tag for visitor anchor seat", () => {
    render(
      <SeatCell
        assignment={makeAssignment({
          seatNumber: 7,
          assignmentType: "FREE",
          member: null,
          role: null,
          isVisitorAnchor: true,
        })}
      />,
    );

    const allSpans = document.querySelectorAll("span");
    const vSpan = Array.from(allSpans).find((s) => s.textContent === "V");
    expect(vSpan).toBeDefined();
  });

  it("renders no tag for a plain FREE seat", () => {
    render(
      <SeatCell
        assignment={makeAssignment({
          seatNumber: 8,
          assignmentType: "FREE",
          member: { id: "m2", firstName: "Bob", lastName: "Jones" },
          role: null,
        })}
      />,
    );

    // aria-label should not contain parenthetical tag
    const btn = screen.getByRole("button");
    expect(btn.getAttribute("aria-label")).not.toMatch(/\(/);
  });
});
