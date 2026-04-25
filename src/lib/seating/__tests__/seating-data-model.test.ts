// Unit tests for seating data model invariants.
//
// These are pure unit tests — no DB required. They test:
//   1. normalizePair — avoidance pair lexicographic canonicalization
//   2. Duplicate seat number prevention — application-level uniqueness check
//   3. Cascade delete behavior — modeled as pure JS (structural invariant)
//   4. Migration script idempotency — the `if (existing)` guard logic

import { describe, it, expect } from "vitest";
import { normalizePair } from "../normalize-pair";
import { shouldSkipMigration } from "../migration-guard";

// ── 1. normalizePair ─────────────────────────────────────────────────────────

describe("normalizePair", () => {
  it("always returns the lexicographically smaller id as memberAId", () => {
    const result = normalizePair("Z-member", "A-member");
    expect(result.memberAId).toBe("A-member");
    expect(result.memberBId).toBe("Z-member");
  });

  it("is idempotent — normalizing (A, B) equals normalizing (B, A)", () => {
    const forward = normalizePair("alpha", "beta");
    const reversed = normalizePair("beta", "alpha");
    expect(forward).toEqual(reversed);
  });

  it("preserves order when first arg is already lexicographically smaller", () => {
    const result = normalizePair("aaa", "zzz");
    expect(result.memberAId).toBe("aaa");
    expect(result.memberBId).toBe("zzz");
  });

  it("handles equal ids (degenerate case — same member pairing)", () => {
    const result = normalizePair("same-id", "same-id");
    expect(result.memberAId).toBe("same-id");
    expect(result.memberBId).toBe("same-id");
  });

  it("treats UUID-shaped strings the same as plain strings — first char comparison", () => {
    // UUID: "1abc..." < "9xyz..." lexicographically
    const result = normalizePair(
      "9xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
      "1xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
    );
    expect(result.memberAId).toBe("1xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx");
    expect(result.memberBId).toBe("9xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx");
  });
});

// ── 2. Duplicate seat number prevention ─────────────────────────────────────
// The @@unique([orderId, seatNumber]) constraint is enforced by the DB.
// At the application level we test a helper that validates uniqueness
// before attempting a bulk insert, mirroring what the API layer will do.

describe("seat number uniqueness guard", () => {
  it("detects no duplicates in a valid assignment list", () => {
    const assignments = [
      { seatNumber: 1 },
      { seatNumber: 2 },
      { seatNumber: 3 },
    ];
    const duplicates = findDuplicateSeatNumbers(assignments);
    expect(duplicates).toHaveLength(0);
  });

  it("returns the duplicated seat numbers when duplicates exist", () => {
    const assignments = [
      { seatNumber: 1 },
      { seatNumber: 2 },
      { seatNumber: 2 }, // duplicate
      { seatNumber: 5 },
      { seatNumber: 5 }, // duplicate
    ];
    const duplicates = findDuplicateSeatNumbers(assignments);
    expect(duplicates.sort()).toEqual([2, 5]);
  });

  it("returns empty for a single-element list", () => {
    expect(findDuplicateSeatNumbers([{ seatNumber: 42 }])).toHaveLength(0);
  });

  it("returns empty for an empty list", () => {
    expect(findDuplicateSeatNumbers([])).toHaveLength(0);
  });
});

/** Pure helper — lives here as it's only needed for these tests */
function findDuplicateSeatNumbers(
  assignments: Array<{ seatNumber: number }>
): number[] {
  const seen = new Set<number>();
  const dupes = new Set<number>();
  for (const a of assignments) {
    if (seen.has(a.seatNumber)) {
      dupes.add(a.seatNumber);
    }
    seen.add(a.seatNumber);
  }
  return Array.from(dupes);
}

// ── 3. Cascade delete behavior ───────────────────────────────────────────────
// The onDelete: Cascade on SeatingAssignment.orderId means deleting a
// SeatingOrder removes its assignments. We model this structural invariant
// as a pure JS test over an in-memory object graph.

describe("cascade delete structural invariant", () => {
  it("deleting an order removes all its child assignments from the store", () => {
    type Order = { id: string; assignments: Assignment[] };
    type Assignment = { id: string; orderId: string };

    const orders = new Map<string, Order>();
    const assignments = new Map<string, Assignment>();

    function createOrder(id: string): Order {
      const o: Order = { id, assignments: [] };
      orders.set(id, o);
      return o;
    }

    function createAssignment(id: string, orderId: string): Assignment {
      const a: Assignment = { id, orderId };
      assignments.set(id, a);
      const o = orders.get(orderId);
      if (o) o.assignments.push(a);
      return a;
    }

    function deleteOrder(orderId: string) {
      const o = orders.get(orderId);
      if (o) {
        for (const a of o.assignments) {
          assignments.delete(a.id);
        }
        orders.delete(orderId);
      }
    }

    // Setup
    createOrder("order-1");
    createOrder("order-2");
    createAssignment("assign-1", "order-1");
    createAssignment("assign-2", "order-1");
    createAssignment("assign-3", "order-2");

    expect(assignments.size).toBe(3);

    // Delete order-1 — cascades to assign-1 and assign-2
    deleteOrder("order-1");

    expect(orders.has("order-1")).toBe(false);
    expect(assignments.has("assign-1")).toBe(false);
    expect(assignments.has("assign-2")).toBe(false);

    // order-2 and its assignment survive
    expect(orders.has("order-2")).toBe(true);
    expect(assignments.has("assign-3")).toBe(true);
    expect(assignments.size).toBe(1);
  });

  it("deleting an order with no assignments is a no-op on the assignment store", () => {
    const assignments = new Map<string, { orderId: string }>();
    assignments.set("a1", { orderId: "other-order" });

    // Nothing to cascade; "empty-order" has no assignments
    const deletedOrderId = "empty-order";
    for (const [id, a] of assignments) {
      if (a.orderId === deletedOrderId) assignments.delete(id);
    }

    expect(assignments.size).toBe(1);
  });
});

// ── 4. Migration script idempotency guard ────────────────────────────────────

describe("shouldSkipMigration", () => {
  it("returns true when a PUBLISHED order already exists for the chapter", () => {
    const existingOrder = {
      id: "order-123",
      chapterId: "chapter-abc",
      status: "PUBLISHED",
    };
    expect(shouldSkipMigration(existingOrder)).toBe(true);
  });

  it("returns false when no existing order is found (null)", () => {
    expect(shouldSkipMigration(null)).toBe(false);
  });

  it("returns false when no existing order is found (undefined)", () => {
    expect(shouldSkipMigration(undefined)).toBe(false);
  });
});
