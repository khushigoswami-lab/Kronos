import { describe, it, expect, vi, afterEach } from "vitest";
import { randomize } from "../randomize";
import { arePhysicallyAdjacent } from "../seat-layout";
import type { Assignment, RandomizeInput } from "../randomize";
import type { SeatingLayout } from "@/types/seating";

const layout: SeatingLayout = {
  ltSeats: 3, innerPerSide: 2, middlePerSide: 0, outerPerSide: 0,
};

function seat(seatNumber: number, opts: Partial<Assignment> = {}): Assignment {
  return {
    seatNumber, assignmentType: "FREE", memberId: null,
    roleDefinitionId: null, isVisitorAnchor: false, ...opts,
  };
}

function input(overrides: Partial<RandomizeInput> = {}): RandomizeInput {
  return { assignments: [], activeMembers: ["m1", "m2", "m3"], avoidancePairs: [], layout, ...overrides };
}

afterEach(() => vi.restoreAllMocks());

describe("randomize members-only seating", () => {
  it("allocates all active members from an empty draft using configured positions", () => {
    const result = randomize(input({ activeMembers: ["m1", "m2", "m3", "m4", "m5", "m6", "m7"] }));
    expect(result.assignments.map(a => a.seatNumber).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(result.assignments.map(a => a.memberId).sort()).toEqual(["m1", "m2", "m3", "m4", "m5", "m6", "m7"]);
  });

  it("includes active members not assigned in a sparse draft", () => {
    const result = randomize(input({ assignments: [seat(5, { memberId: "m1" })] }));
    expect(result.assignments.map(a => a.memberId).sort()).toEqual(["m1", "m2", "m3"]);
    expect(new Set(result.assignments.map(a => a.seatNumber)).size).toBe(3);
  });

  it("uses every ring of the configured layout", () => {
    const result = randomize(input({
      layout: { ltSeats: 1, innerPerSide: 1, middlePerSide: 1, outerPerSide: 1 },
      activeMembers: ["m1", "m2", "m3", "m4", "m5", "m6", "m7"],
    }));
    expect(result.assignments.map(a => a.seatNumber).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("retains valid person and resolved role locks while including the remaining roster once", () => {
    const lockedPerson = seat(1, { assignmentType: "PERSON_LOCKED", memberId: "m1" });
    const lockedRole = seat(4, { assignmentType: "ROLE_LOCKED", memberId: "m2", roleDefinitionId: "role1" });
    const result = randomize(input({ assignments: [lockedPerson, lockedRole] }));
    expect(result.assignments.find(a => a.seatNumber === 1)).toEqual(lockedPerson);
    expect(result.assignments.find(a => a.seatNumber === 4)).toEqual(lockedRole);
    expect(result.assignments.map(a => a.memberId).sort()).toEqual(["m1", "m2", "m3"]);
  });

  it.each(["PERSON_LOCKED", "ROLE_LOCKED"] as const)("rejects an empty %s with a recovery message", assignmentType => {
    expect(() => randomize(input({ assignments: [seat(1, { assignmentType, roleDefinitionId: assignmentType === "ROLE_LOCKED" ? "role1" : null })] })))
      .toThrow(/seat 1.*(unlock|clear|resolve)/i);
  });

  it("rejects a lock on a member outside the eligible active roster", () => {
    expect(() => randomize(input({ assignments: [seat(1, { assignmentType: "PERSON_LOCKED", memberId: "inactive" })] })))
      .toThrow(/seat 1.*(active|eligible)/i);
  });

  it("rejects a person lock with an attached role", () => {
    expect(() => randomize(input({ assignments: [seat(1, { assignmentType: "PERSON_LOCKED", memberId: "m1", roleDefinitionId: "role1" })] })))
      .toThrow(/seat 1.*lock/i);
  });

  it("rejects a role lock without a role", () => {
    expect(() => randomize(input({ assignments: [seat(1, { assignmentType: "ROLE_LOCKED", memberId: "m1" })] })))
      .toThrow(/seat 1.*role/i);
  });

  it("reports required and available counts when the full layout is too small", () => {
    expect(() => randomize(input({ layout: { ltSeats: 2, innerPerSide: 0, middlePerSide: 0, outerPerSide: 0 } })))
      .toThrow(/3.*members.*2.*seats/i);
  });

  it("rejects duplicate active roster IDs instead of silently omitting a member", () => {
    expect(() => randomize(input({ activeMembers: ["m1", "m1", "m2"] }))).toThrow(/duplicate.*m1/i);
  });

  it("rejects the same member locked at two seats", () => {
    expect(() => randomize(input({ assignments: [
      seat(1, { assignmentType: "PERSON_LOCKED", memberId: "m1" }),
      seat(2, { assignmentType: "PERSON_LOCKED", memberId: "m1" }),
    ] }))).toThrow(/m1.*(multiple|twice|duplicate)/i);
  });

  it("rejects duplicate seat rows", () => {
    expect(() => randomize(input({ assignments: [seat(1), seat(1)] }))).toThrow(/duplicate.*seat 1/i);
  });

  it("rejects an assignment outside the configured layout", () => {
    expect(() => randomize(input({ assignments: [seat(8)] }))).toThrow(/seat 8.*layout/i);
  });

  it("uses legacy visitor positions as ordinary capacity and returns only actual members", () => {
    const result = randomize(input({ assignments: [seat(1, { isVisitorAnchor: true })] }));
    expect(result.assignments).toHaveLength(3);
    expect(result.assignments.every(a => a.memberId !== null && !a.isVisitorAnchor && a.assignmentType === "FREE")).toBe(true);
  });

  it("detects an avoidance violation between fixed locks before attempting shuffle", () => {
    const rng = vi.spyOn(Math, "random");
    expect(() => randomize(input({ assignments: [
      seat(1, { assignmentType: "PERSON_LOCKED", memberId: "m1" }),
      seat(2, { assignmentType: "PERSON_LOCKED", memberId: "m2" }),
    ], avoidancePairs: [{ memberAId: "m1", memberBId: "m2" }] })))
      .toThrow(/locked.*(adjacent|avoidance).*(unlock|clear)/i);
    expect(rng).not.toHaveBeenCalled();
  });

  it("reports impossible avoidance constraints without changing its input", () => {
    const original = input({
      assignments: [seat(1), seat(2)], activeMembers: ["m1", "m2"],
      layout: { ltSeats: 2, innerPerSide: 0, middlePerSide: 0, outerPerSide: 0 },
      avoidancePairs: [{ memberAId: "m1", memberBId: "m2" }],
    });
    const before = structuredClone(original);
    expect(() => randomize(original)).toThrow(/cannot satisfy seating constraints/i);
    expect(original).toEqual(before);
  });

  it("keeps avoidance pairs apart and returns the entire roster exactly once", () => {
    const original = input({ assignments: [seat(1, { assignmentType: "PERSON_LOCKED", memberId: "m1" })],
      activeMembers: ["m1", "m2", "m3", "m4", "m5", "m6", "m7"],
      avoidancePairs: [{ memberAId: "m1", memberBId: "m2" }, { memberAId: "m3", memberBId: "m4" }],
    });
    const before = structuredClone(original);
    for (let i = 0; i < 25; i++) {
      const result = randomize(original);
      const seatOf = (id: string) => result.assignments.find(a => a.memberId === id)!.seatNumber;
      expect(seatOf("m1")).toBe(1);
      expect(arePhysicallyAdjacent(seatOf("m1"), seatOf("m2"), layout)).toBe(false);
      expect(arePhysicallyAdjacent(seatOf("m3"), seatOf("m4"), layout)).toBe(false);
      expect(result.assignments.map(a => a.memberId).sort()).toEqual(["m1", "m2", "m3", "m4", "m5", "m6", "m7"]);
    }
    expect(original).toEqual(before);
  });
});
