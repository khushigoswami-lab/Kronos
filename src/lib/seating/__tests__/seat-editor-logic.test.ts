import { describe, it, expect } from "vitest";
import {
  applyAssign,
  applyClear,
  applyRoleLock,
  getSeatedMemberIds,
  isEditable,
} from "../seat-editor-logic";
import type { ResolvedAssignment } from "@/types/seating";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeAssignment(
  seatNumber: number,
  opts: Partial<ResolvedAssignment> = {},
): ResolvedAssignment {
  return {
    seatNumber,
    assignmentType: "FREE",
    member: null,
    role: null,
    isVisitorAnchor: false,
    ...opts,
  };
}

const MEMBER_POOL: Array<{ id: string; firstName: string; lastName: string }> = [
  { id: "m1", firstName: "Alice", lastName: "Smith" },
  { id: "m2", firstName: "Bob", lastName: "Jones" },
  { id: "m3", firstName: "Carol", lastName: "Williams" },
];

// ---------------------------------------------------------------------------
// applyAssign
// ---------------------------------------------------------------------------

describe("applyAssign()", () => {
  it("sets correct member on target seat, sets type FREE, preserves other seats", () => {
    const assignments: ResolvedAssignment[] = [
      makeAssignment(1, { assignmentType: "EMPTY" }),
      makeAssignment(2, { assignmentType: "EMPTY" }),
      makeAssignment(3, { assignmentType: "EMPTY" }),
    ];

    const result = applyAssign(assignments, 2, "m1", MEMBER_POOL);

    const seat2 = result.find((a) => a.seatNumber === 2)!;
    expect(seat2.assignmentType).toBe("FREE");
    expect(seat2.member).toEqual({ id: "m1", firstName: "Alice", lastName: "Smith" });
    expect(seat2.role).toBeNull();

    // Other seats unchanged
    const seat1 = result.find((a) => a.seatNumber === 1)!;
    expect(seat1.assignmentType).toBe("EMPTY");
    expect(seat1.member).toBeNull();

    const seat3 = result.find((a) => a.seatNumber === 3)!;
    expect(seat3.assignmentType).toBe("EMPTY");
    expect(seat3.member).toBeNull();
  });

  it("preserves isVisitorAnchor when assigning a member", () => {
    const assignments: ResolvedAssignment[] = [
      makeAssignment(5, { assignmentType: "EMPTY", isVisitorAnchor: true }),
    ];

    const result = applyAssign(assignments, 5, "m2", MEMBER_POOL);

    const seat5 = result.find((a) => a.seatNumber === 5)!;
    expect(seat5.isVisitorAnchor).toBe(true);
    expect(seat5.member?.id).toBe("m2");
  });

  it("is a no-op when seatNumber does not exist in assignments", () => {
    const assignments: ResolvedAssignment[] = [
      makeAssignment(1, { assignmentType: "EMPTY" }),
    ];

    const result = applyAssign(assignments, 99, "m1", MEMBER_POOL);

    expect(result).toEqual(assignments);
  });

  it("does not assign to a ROLE_LOCKED seat (no-op)", () => {
    const assignments: ResolvedAssignment[] = [
      makeAssignment(7, {
        assignmentType: "ROLE_LOCKED",
        role: { id: "r1", name: "President", slug: "president" },
      }),
    ];

    const result = applyAssign(assignments, 7, "m3", MEMBER_POOL);

    const seat7 = result.find((a) => a.seatNumber === 7)!;
    expect(seat7.assignmentType).toBe("ROLE_LOCKED");
    expect(seat7.member).toBeNull();
  });

  it("does not assign to a PERSON_LOCKED seat (no-op)", () => {
    const assignments: ResolvedAssignment[] = [
      makeAssignment(7, {
        assignmentType: "PERSON_LOCKED",
        member: { id: "m1", firstName: "Alice", lastName: "Smith" },
      }),
    ];

    const result = applyAssign(assignments, 7, "m3", MEMBER_POOL);

    const seat7 = result.find((a) => a.seatNumber === 7)!;
    expect(seat7.assignmentType).toBe("PERSON_LOCKED");
    expect(seat7.member?.id).toBe("m1");
  });

  it("applyAssign with unknown memberId sets member to null", () => {
    const assignments: ResolvedAssignment[] = [
      makeAssignment(1, { assignmentType: "FREE" }),
    ];
    const result = applyAssign(assignments, 1, "unknown-id", []);
    expect(result[0].member).toBeNull();
    expect(result[0].assignmentType).toBe("FREE");
  });
});

// ---------------------------------------------------------------------------
// applyClear
// ---------------------------------------------------------------------------

describe("applyClear()", () => {
  it("sets EMPTY, nulls member and role, preserves isVisitorAnchor", () => {
    const assignments: ResolvedAssignment[] = [
      makeAssignment(3, {
        assignmentType: "FREE",
        member: { id: "m1", firstName: "Alice", lastName: "Smith" },
        isVisitorAnchor: true,
      }),
    ];

    const result = applyClear(assignments, 3);

    const seat3 = result.find((a) => a.seatNumber === 3)!;
    expect(seat3.assignmentType).toBe("EMPTY");
    expect(seat3.member).toBeNull();
    expect(seat3.role).toBeNull();
    expect(seat3.isVisitorAnchor).toBe(true);
  });

  it("does not clear a PERSON_LOCKED seat (no-op)", () => {
    const assignments: ResolvedAssignment[] = [
      makeAssignment(3, {
        assignmentType: "PERSON_LOCKED",
        member: { id: "m1", firstName: "Alice", lastName: "Smith" },
      }),
    ];

    const result = applyClear(assignments, 3);
    const seat3 = result.find((a) => a.seatNumber === 3)!;
    expect(seat3.assignmentType).toBe("PERSON_LOCKED");
    expect(seat3.member?.id).toBe("m1");
  });

  it("does not clear a ROLE_LOCKED seat (no-op)", () => {
    const assignments: ResolvedAssignment[] = [
      makeAssignment(1, {
        assignmentType: "ROLE_LOCKED",
        role: { id: "r1", name: "President", slug: "president" },
      }),
    ];

    const result = applyClear(assignments, 1);
    const seat1 = result.find((a) => a.seatNumber === 1)!;
    expect(seat1.assignmentType).toBe("ROLE_LOCKED");
  });

  it("is a no-op when seatNumber does not exist in assignments", () => {
    const assignments: ResolvedAssignment[] = [makeAssignment(1, { assignmentType: "FREE" })];
    const result = applyClear(assignments, 99);
    expect(result).toHaveLength(1);
    expect(result[0].seatNumber).toBe(1);
  });

  it("preserves other seats when clearing one seat", () => {
    const assignments: ResolvedAssignment[] = [
      makeAssignment(1, {
        assignmentType: "FREE",
        member: { id: "m1", firstName: "Alice", lastName: "Smith" },
      }),
      makeAssignment(2, {
        assignmentType: "FREE",
        member: { id: "m2", firstName: "Bob", lastName: "Jones" },
      }),
    ];

    const result = applyClear(assignments, 1);

    // seat 1 cleared
    const seat1 = result.find((a) => a.seatNumber === 1)!;
    expect(seat1.assignmentType).toBe("EMPTY");
    expect(seat1.member).toBeNull();

    // seat 2 untouched
    const seat2 = result.find((a) => a.seatNumber === 2)!;
    expect(seat2.assignmentType).toBe("FREE");
    expect(seat2.member?.id).toBe("m2");
  });
});

// ---------------------------------------------------------------------------
// getSeatedMemberIds
// ---------------------------------------------------------------------------

describe("getSeatedMemberIds()", () => {
  it("returns IDs of all seats that have a non-null member", () => {
    const assignments: ResolvedAssignment[] = [
      makeAssignment(1, { member: { id: "m1", firstName: "Alice", lastName: "Smith" } }),
      makeAssignment(2, { member: null }),
      makeAssignment(3, { member: { id: "m3", firstName: "Carol", lastName: "Williams" } }),
      makeAssignment(4, { assignmentType: "EMPTY", member: null }),
    ];

    const ids = getSeatedMemberIds(assignments);

    expect(ids).toHaveLength(2);
    expect(ids).toContain("m1");
    expect(ids).toContain("m3");
  });

  it("returns empty array when no seats have a member", () => {
    const assignments: ResolvedAssignment[] = [
      makeAssignment(1, { assignmentType: "EMPTY", member: null }),
      makeAssignment(2, { assignmentType: "EMPTY", member: null }),
    ];

    const ids = getSeatedMemberIds(assignments);

    expect(ids).toHaveLength(0);
  });

  it("handles duplicate member assignments (same member in two seats)", () => {
    const m = { id: "m1", firstName: "A", lastName: "B" };
    const assignments: ResolvedAssignment[] = [
      makeAssignment(1, { member: m }),
      makeAssignment(2, { member: m }),
    ];
    const ids = getSeatedMemberIds(assignments);
    expect(ids).toEqual(["m1", "m1"]);
  });
});

// ---------------------------------------------------------------------------
// isEditable
// ---------------------------------------------------------------------------

describe("isEditable()", () => {
  it("returns false for ROLE_LOCKED even when isDraft is true", () => {
    const assignment = makeAssignment(1, { assignmentType: "ROLE_LOCKED" });
    expect(isEditable(assignment, true)).toBe(false);
  });

  it("returns true for FREE seat when isDraft is true", () => {
    const assignment = makeAssignment(1, { assignmentType: "FREE" });
    expect(isEditable(assignment, true)).toBe(true);
  });

  it("returns false for FREE seat when isDraft is false (published order)", () => {
    const assignment = makeAssignment(1, { assignmentType: "FREE" });
    expect(isEditable(assignment, false)).toBe(false);
  });

  it("returns true for EMPTY seat when isDraft is true", () => {
    const assignment = makeAssignment(1, { assignmentType: "EMPTY" });
    expect(isEditable(assignment, true)).toBe(true);
  });

  it("returns true for PERSON_LOCKED seat when isDraft is true", () => {
    const assignment = makeAssignment(1, { assignmentType: "PERSON_LOCKED" });
    expect(isEditable(assignment, true)).toBe(true);
  });

  it("returns false for ROLE_LOCKED even when isDraft is false", () => {
    const assignment = makeAssignment(1, { assignmentType: "ROLE_LOCKED" });
    expect(isEditable(assignment, false)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// applyRoleLock
// ---------------------------------------------------------------------------

describe("applyRoleLock()", () => {
  it("sets ROLE_LOCKED + role, clears member", () => {
    const assignments: ResolvedAssignment[] = [
      makeAssignment(3, {
        assignmentType: "FREE",
        member: { id: "m1", firstName: "Alice", lastName: "Smith" },
        role: null,
      }),
    ];

    const result = applyRoleLock(assignments, 3, "r1", "President", "president");

    const seat3 = result.find((a) => a.seatNumber === 3)!;
    expect(seat3.assignmentType).toBe("ROLE_LOCKED");
    expect(seat3.member).toBeNull();
    expect(seat3.role).toEqual({ id: "r1", name: "President", slug: "president" });
  });

  it("no-op if already locked to the same role", () => {
    const assignment = makeAssignment(5, {
      assignmentType: "ROLE_LOCKED",
      role: { id: "r2", name: "VP Membership", slug: "vp-membership" },
    });
    const assignments: ResolvedAssignment[] = [assignment];

    const result = applyRoleLock(assignments, 5, "r2", "VP Membership", "vp-membership");

    // Should return the exact same object reference (no-op path)
    expect(result[0]).toBe(assignment);
  });

  it("returns array unchanged for non-existent seat", () => {
    const assignments: ResolvedAssignment[] = [
      makeAssignment(1, { assignmentType: "EMPTY" }),
      makeAssignment(2, { assignmentType: "FREE" }),
    ];

    const result = applyRoleLock(assignments, 99, "r1", "President", "president");

    // Every element should be the same reference
    expect(result[0]).toBe(assignments[0]);
    expect(result[1]).toBe(assignments[1]);
    expect(result).toHaveLength(2);
  });

  it("preserves isVisitorAnchor when applying role lock", () => {
    const assignments: ResolvedAssignment[] = [
      makeAssignment(7, {
        assignmentType: "FREE",
        member: { id: "m2", firstName: "Bob", lastName: "Jones" },
        isVisitorAnchor: true,
      }),
    ];

    const result = applyRoleLock(assignments, 7, "r3", "Treasurer", "treasurer");

    const seat7 = result.find((a) => a.seatNumber === 7)!;
    expect(seat7.isVisitorAnchor).toBe(true);
    expect(seat7.assignmentType).toBe("ROLE_LOCKED");
  });

  it("changes from FREE to ROLE_LOCKED and updates to a different role", () => {
    const assignments: ResolvedAssignment[] = [
      makeAssignment(10, {
        assignmentType: "FREE",
        member: null,
        role: null,
      }),
    ];

    const result = applyRoleLock(assignments, 10, "r4", "Secretary", "secretary");

    const seat10 = result.find((a) => a.seatNumber === 10)!;
    expect(seat10.assignmentType).toBe("ROLE_LOCKED");
    expect(seat10.role).toEqual({ id: "r4", name: "Secretary", slug: "secretary" });
    expect(seat10.member).toBeNull();
  });

  it("overwrites an existing ROLE_LOCKED seat with a different role", () => {
    const assignments: ResolvedAssignment[] = [
      makeAssignment(2, {
        assignmentType: "ROLE_LOCKED",
        role: { id: "r1", name: "President", slug: "president" },
      }),
    ];

    const result = applyRoleLock(assignments, 2, "r2", "VP Education", "vp-education");

    const seat2 = result.find((a) => a.seatNumber === 2)!;
    expect(seat2.assignmentType).toBe("ROLE_LOCKED");
    expect(seat2.role).toEqual({ id: "r2", name: "VP Education", slug: "vp-education" });
    expect(seat2.member).toBeNull();
  });

  it("no-ops on a PERSON_LOCKED seat (person lock cannot be overwritten by role lock)", () => {
    const assignments: ResolvedAssignment[] = [
      makeAssignment(1, {
        assignmentType: "PERSON_LOCKED",
        member: { id: "m1", firstName: "Alice", lastName: "Smith" },
      }),
    ];
    const result = applyRoleLock(assignments, 1, "role-1", "President", "pres");
    expect(result[0].assignmentType).toBe("PERSON_LOCKED");
    expect(result[0].member?.id).toBe("m1");
  });
});
