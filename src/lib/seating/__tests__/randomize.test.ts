import { describe, it, expect } from "vitest";
import { randomize } from "../randomize";
import { arePhysicallyAdjacent } from "../seat-layout";
import type { Assignment, RandomizeInput } from "../randomize";
import type { SeatingLayout } from "@/types/seating";

const DEFAULT_LAYOUT: SeatingLayout = {
  ltSeats: 3,
  innerPerSide: 26,
  middlePerSide: 0,
  outerPerSide: 27,
};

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
  it("places avoidance pair members in physically non-adjacent seats", () => {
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
      const seatA = result.assignments.find((a) => a.memberId === "mA")!.seatNumber;
      const seatB = result.assignments.find((a) => a.memberId === "mB")!.seatNumber;
      expect(arePhysicallyAdjacent(seatA, seatB, DEFAULT_LAYOUT)).toBe(false);
    }
  });

  // -------------------------------------------------------------------------
  // Test 5: All seats LOCKED → returns unchanged
  // -------------------------------------------------------------------------
  it("returns all assignments unchanged when every seat is locked", () => {
    const locked1: Assignment = {
      seatNumber: 1,
      assignmentType: "PERSON_LOCKED",
      memberId: "m1",
      roleDefinitionId: null,
      isVisitorAnchor: false,
    };
    const locked2: Assignment = {
      seatNumber: 2,
      assignmentType: "PERSON_LOCKED",
      memberId: "m2",
      roleDefinitionId: null,
      isVisitorAnchor: false,
    };

    const input: RandomizeInput = {
      assignments: [locked1, locked2],
      activeMembers: memberIds("m1", "m2"),
      avoidancePairs: [],
    };

    const result = randomize(input);
    expect(result.assignments).toEqual([locked1, locked2]);
  });

  // -------------------------------------------------------------------------
  // Test 6: Impossible constraints → throws error after MAX_RETRIES
  // -------------------------------------------------------------------------
  it("throws after 100 retries when constraints cannot be satisfied", () => {
    // 2 seats that are physically adjacent (e.g. seats 5 and 7 on the innerLeft arm)
    // with 2 members that must avoid each other — impossible to place them!
    const input: RandomizeInput = {
      assignments: [makeSeat(5), makeSeat(7)],
      activeMembers: memberIds("mA", "mB"),
      avoidancePairs: [{ memberAId: "mA", memberBId: "mB" }],
    };

    expect(() => randomize(input)).toThrow(
      "Cannot satisfy seating constraints after 100 retries"
    );
  });

  // -------------------------------------------------------------------------
  // Test 7: Fewer active members than free seats → extras marked EMPTY
  // -------------------------------------------------------------------------
  it("leaves extra FREE seats as EMPTY when fewer active members than free seats", () => {
    const input: RandomizeInput = {
      assignments: [makeSeat(1), makeSeat(2), makeSeat(3), makeSeat(4)],
      activeMembers: memberIds("m1", "m2"),
      avoidancePairs: [],
    };

    const result = randomize(input);

    const assigned = result.assignments.filter((a) => a.memberId !== null);
    const empty = result.assignments.filter((a) => a.assignmentType === "EMPTY");

    expect(assigned).toHaveLength(2);
    expect(empty).toHaveLength(2);
  });

  // -------------------------------------------------------------------------
  // Test 8: Invariants hold across multiple shuffles (no avoidance violations)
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

      // No avoidance violations physically
      const seatOf = (id: string) =>
        result.assignments.find((a) => a.memberId === id)!.seatNumber;

      expect(arePhysicallyAdjacent(seatOf("m1"), seatOf("m2"), DEFAULT_LAYOUT)).toBe(false);
      expect(arePhysicallyAdjacent(seatOf("m3"), seatOf("m4"), DEFAULT_LAYOUT)).toBe(false);
    }
  });

  // -------------------------------------------------------------------------
  // Test 9: EMPTY seats participate in shuffle and can be assigned to members
  // -------------------------------------------------------------------------
  it("includes EMPTY seats in the shuffle pool so members can move to empty seats", () => {
    // Seats 1 and 2 are FREE with m1 and m2; seat 3 is EMPTY
    const input: RandomizeInput = {
      assignments: [
        makeSeat(4, { assignmentType: "FREE", memberId: "m1" }),
        makeSeat(5, { assignmentType: "FREE", memberId: "m2" }),
        makeSeat(6, { assignmentType: "EMPTY", memberId: null }),
      ],
      activeMembers: memberIds("m1", "m2"),
      avoidancePairs: [],
    };

    // Across multiple runs, seat 6 should be populated at least once
    let seat6Populated = false;
    for (let i = 0; i < 20; i++) {
      const result = randomize(input);
      const seat6 = result.assignments.find((a) => a.seatNumber === 6)!;
      if (seat6.memberId !== null) {
        seat6Populated = true;
        break;
      }
    }
    expect(seat6Populated).toBe(true);
  });

  // -------------------------------------------------------------------------
  // Test 10: Locked members remain completely fixed during shuffle
  // -------------------------------------------------------------------------
  it("keeps locked members strictly in their seats while unlocked members shuffle", () => {
    const lockedSeat: Assignment = {
      seatNumber: 4,
      assignmentType: "PERSON_LOCKED",
      memberId: "locked-alice",
      roleDefinitionId: null,
      isVisitorAnchor: false,
    };
    const input: RandomizeInput = {
      assignments: [
        lockedSeat,
        makeSeat(5, { assignmentType: "FREE", memberId: "m1" }),
        makeSeat(6, { assignmentType: "FREE", memberId: "m2" }),
        makeSeat(7, { assignmentType: "FREE", memberId: "m3" }),
      ],
      activeMembers: memberIds("locked-alice", "m1", "m2", "m3"),
      avoidancePairs: [],
    };

    for (let i = 0; i < 15; i++) {
      const result = randomize(input);
      const seat4 = result.assignments.find((a) => a.seatNumber === 4)!;
      expect(seat4.memberId).toBe("locked-alice");
      expect(seat4.assignmentType).toBe("PERSON_LOCKED");
    }
  });
});
