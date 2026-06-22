import { describe, it, expect } from "vitest";
import { randomize } from "../randomize";
import type { RandomizeInput, Assignment } from "../randomize";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeSeat(
  seatNumber: number,
  opts: Partial<Assignment> = {}
): Assignment {
  return {
    seatNumber,
    assignmentType: "FREE",
    memberId: null,
    roleDefinitionId: null,
    isVisitorAnchor: false,
    ...opts,
  };
}

function memberIds(...ids: string[]): string[] {
  return ids;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("randomize()", () => {
  // -------------------------------------------------------------------------
  // Test 1: All FREE seats get assigned when enough active members exist
  // -------------------------------------------------------------------------
  it("assigns all FREE non-visitor seats when enough active members exist", () => {
    const input: RandomizeInput = {
      assignments: [
        makeSeat(1),
        makeSeat(2),
        makeSeat(3),
      ],
      activeMembers: memberIds("m1", "m2", "m3"),
      avoidancePairs: [],
    };

    const result = randomize(input);

    // Every seat should now have a member assigned
    expect(result.assignments).toHaveLength(3);
    const assignedIds = result.assignments.map((a) => a.memberId);
    expect(assignedIds).toContain("m1");
    expect(assignedIds).toContain("m2");
    expect(assignedIds).toContain("m3");
    // All should be FREE type (they were free seats assigned to members)
    result.assignments.forEach((a) => {
      expect(a.assignmentType).toBe("FREE");
      expect(a.memberId).not.toBeNull();
    });
  });

  // -------------------------------------------------------------------------
  // Test 2: LOCKED seats are not touched
  // -------------------------------------------------------------------------
  it("preserves PERSON_LOCKED and ROLE_LOCKED assignments unchanged", () => {
    const lockedPerson: Assignment = {
      seatNumber: 1,
      assignmentType: "PERSON_LOCKED",
      memberId: "locked-member",
      roleDefinitionId: null,
      isVisitorAnchor: false,
    };
    const lockedRole: Assignment = {
      seatNumber: 2,
      assignmentType: "ROLE_LOCKED",
      memberId: null,
      roleDefinitionId: "role-def-1",
      isVisitorAnchor: false,
    };
    const freeSeat: Assignment = makeSeat(3);

    const input: RandomizeInput = {
      assignments: [lockedPerson, lockedRole, freeSeat],
      activeMembers: memberIds("m1", "m2", "locked-member"),
      avoidancePairs: [],
    };

    const result = randomize(input);

    const seat1 = result.assignments.find((a) => a.seatNumber === 1)!;
    expect(seat1.assignmentType).toBe("PERSON_LOCKED");
    expect(seat1.memberId).toBe("locked-member");

    const seat2 = result.assignments.find((a) => a.seatNumber === 2)!;
    expect(seat2.assignmentType).toBe("ROLE_LOCKED");
    expect(seat2.roleDefinitionId).toBe("role-def-1");

    // Free seat should be filled with a non-locked member (m1 or m2)
    const seat3 = result.assignments.find((a) => a.seatNumber === 3)!;
    expect(["m1", "m2"]).toContain(seat3.memberId);
  });

  // -------------------------------------------------------------------------
  // Test 3: Visitor anchor seats remain EMPTY
  // -------------------------------------------------------------------------
  it("leaves visitor anchor seats as EMPTY regardless of free member pool", () => {
    const input: RandomizeInput = {
      assignments: [
        makeSeat(1, { isVisitorAnchor: true }),
        makeSeat(2),
        makeSeat(3),
      ],
      activeMembers: memberIds("m1", "m2", "m3"),
      avoidancePairs: [],
    };

    const result = randomize(input);

    const visitorSeat = result.assignments.find((a) => a.seatNumber === 1)!;
    expect(visitorSeat.isVisitorAnchor).toBe(true);
    expect(visitorSeat.memberId).toBeNull();
    expect(visitorSeat.assignmentType).toBe("EMPTY");

    // Other seats should be assigned
    const seat2 = result.assignments.find((a) => a.seatNumber === 2)!;
    const seat3 = result.assignments.find((a) => a.seatNumber === 3)!;
    expect(seat2.memberId).not.toBeNull();
    expect(seat3.memberId).not.toBeNull();
  });

  // -------------------------------------------------------------------------
  // Test 4: One avoidance pair — result has them non-adjacent
  // -------------------------------------------------------------------------
  it("places avoidance pair members in non-adjacent seats", () => {
    // Seats 1,2,3,4,5 — pairs must not be adjacent (|seatA - seatB| > 1)
    // With seats spread apart, we can always satisfy this.
    const input: RandomizeInput = {
      assignments: [
        makeSeat(1),
        makeSeat(2),
        makeSeat(3),
        makeSeat(4),
        makeSeat(5),
      ],
      activeMembers: memberIds("mA", "mB", "m3", "m4", "m5"),
      avoidancePairs: [{ memberAId: "mA", memberBId: "mB" }],
    };

    // Run multiple times to handle shuffle randomness
    for (let i = 0; i < 20; i++) {
      const result = randomize(input);
      const seatA = result.assignments.find((a) => a.memberId === "mA")!
        .seatNumber;
      const seatB = result.assignments.find((a) => a.memberId === "mB")!
        .seatNumber;
      expect(Math.abs(seatA - seatB)).toBeGreaterThan(1);
    }
  });

  // -------------------------------------------------------------------------
  // Test 5: All seats LOCKED → returns unchanged
  // -------------------------------------------------------------------------
  it("returns all assignments unchanged when every seat is locked", () => {
    const assignments: Assignment[] = [
      {
        seatNumber: 1,
        assignmentType: "PERSON_LOCKED",
        memberId: "m1",
        roleDefinitionId: null,
        isVisitorAnchor: false,
      },
      {
        seatNumber: 2,
        assignmentType: "PERSON_LOCKED",
        memberId: "m2",
        roleDefinitionId: null,
        isVisitorAnchor: false,
      },
      {
        seatNumber: 3,
        assignmentType: "ROLE_LOCKED",
        memberId: null,
        roleDefinitionId: "rd-1",
        isVisitorAnchor: false,
      },
    ];

    const input: RandomizeInput = {
      assignments,
      activeMembers: memberIds("m1", "m2"),
      avoidancePairs: [],
    };

    const result = randomize(input);

    // Should be identical to input (deep equality)
    expect(result.assignments).toEqual(assignments);
  });

  // -------------------------------------------------------------------------
  // Test 6: Unsatisfiable constraints → throws after 100 retries
  // -------------------------------------------------------------------------
  it("throws after 100 retries when constraints cannot be satisfied", () => {
    // Only 2 free seats (1 and 2), they are adjacent.
    // 2 members who must avoid each other. No way to seat them non-adjacent.
    const input: RandomizeInput = {
      assignments: [makeSeat(1), makeSeat(2)],
      activeMembers: memberIds("mA", "mB"),
      avoidancePairs: [{ memberAId: "mA", memberBId: "mB" }],
    };

    expect(() => randomize(input)).toThrow(
      "Cannot satisfy seating constraints after 100 retries"
    );
  });

  // -------------------------------------------------------------------------
  // Test 7: Fewer members than FREE seats → extra FREE seats become EMPTY
  // -------------------------------------------------------------------------
  it("leaves extra FREE seats as EMPTY when fewer active members than free seats", () => {
    const input: RandomizeInput = {
      assignments: [
        makeSeat(1),
        makeSeat(2),
        makeSeat(3),
        makeSeat(4),
        makeSeat(5),
      ],
      activeMembers: memberIds("m1", "m2"), // only 2 members for 5 seats
      avoidancePairs: [],
    };

    const result = randomize(input);

    const assigned = result.assignments.filter((a) => a.memberId !== null);
    const empty = result.assignments.filter((a) => a.memberId === null);

    expect(assigned).toHaveLength(2);
    expect(empty).toHaveLength(3);

    // Empty seats should be EMPTY type
    empty.forEach((a) => {
      expect(a.assignmentType).toBe("EMPTY");
    });

    // Assigned members should be m1 and m2
    const ids = assigned.map((a) => a.memberId);
    expect(ids).toContain("m1");
    expect(ids).toContain("m2");
  });

  // -------------------------------------------------------------------------
  // Test 8b: CSV-import scenario — FREE seats that already have memberIds are
  //           reshuffled (i.e., shuffle fills/moves imported members)
  // -------------------------------------------------------------------------
  it("reshuffles FREE seats that were pre-populated by CSV import (shuffle bug fix)", () => {
    // Simulate what the DB looks like right after an import:
    // 3 seats, all FREE, each already has a member assigned.
    const importedAssignments: Assignment[] = [
      { seatNumber: 10, assignmentType: "FREE", memberId: "m1", roleDefinitionId: null, isVisitorAnchor: false },
      { seatNumber: 20, assignmentType: "FREE", memberId: "m2", roleDefinitionId: null, isVisitorAnchor: false },
      { seatNumber: 30, assignmentType: "FREE", memberId: "m3", roleDefinitionId: null, isVisitorAnchor: false },
    ];

    // Run shuffle 20 times; at least once the order must differ from the import order.
    const observedOrders = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const result = randomize({
        assignments: importedAssignments,
        activeMembers: ["m1", "m2", "m3"],
        avoidancePairs: [],
      });
      // All seats must still be assigned
      expect(result.assignments.every((a) => a.memberId !== null)).toBe(true);
      // Record the order
      observedOrders.add(result.assignments.map((a) => a.memberId).join(","));
    }

    // If shuffle works, more than one arrangement must appear across 20 runs
    expect(observedOrders.size).toBeGreaterThan(1);
  });

  // -------------------------------------------------------------------------
  // Test 8: Invariants hold across multiple shuffles (no avoidance violations,
  //         all non-locked FREE non-anchor seats assigned)
  // -------------------------------------------------------------------------
  it("never places avoidance-pair members adjacent across 50 independent runs", () => {
    // 8 seats, 2 avoidance pairs
    const input: RandomizeInput = {
      assignments: [
        makeSeat(1),
        makeSeat(2),
        makeSeat(3),
        makeSeat(4),
        makeSeat(5),
        makeSeat(6),
        makeSeat(7),
        makeSeat(8),
      ],
      activeMembers: memberIds("m1", "m2", "m3", "m4", "m5", "m6", "m7", "m8"),
      avoidancePairs: [
        { memberAId: "m1", memberBId: "m2" },
        { memberAId: "m3", memberBId: "m4" },
      ],
    };

    for (let i = 0; i < 50; i++) {
      const result = randomize(input);

      // All 8 seats should be assigned
      expect(result.assignments.filter((a) => a.memberId !== null)).toHaveLength(8);

      // No avoidance violations
      const seatOf = (id: string) =>
        result.assignments.find((a) => a.memberId === id)!.seatNumber;

      expect(Math.abs(seatOf("m1") - seatOf("m2"))).toBeGreaterThan(1);
      expect(Math.abs(seatOf("m3") - seatOf("m4"))).toBeGreaterThan(1);
    }
  });
});
