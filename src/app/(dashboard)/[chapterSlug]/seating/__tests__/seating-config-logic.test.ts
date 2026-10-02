/**
 * MR-4 pure-logic unit tests for seating config derivations.
 * These functions will be extracted from page.tsx.
 *
 * TDD: Write tests first (RED), then implement.
 */

import { describe, it, expect } from "vitest";
import {
  getDisplayAssignments,
  isChartEditable,
} from "../seating-config-logic";
import type { ResolvedAssignment, SeatingOrder } from "@/types/seating";

// ── Helpers ──────────────────────────────────────────────────────────────────

function makeOrder(
  id: string,
  assignments: ResolvedAssignment[]
): SeatingOrder {
  return {
    id,
    chapterId: "ch1",
    status: "DRAFT",
    monthLabel: "June 2026",
    publishedAt: null,
    updatedAt: "2026-10-02T10:00:00.000Z",
    assignments,
  };
}

const draftAssignment: ResolvedAssignment = {
  seatNumber: 1,
  assignmentType: "FREE",
  member: { id: "m1", firstName: "Alice", lastName: "Smith" },
  role: null,
  isVisitorAnchor: false,
};

const publishedAssignment: ResolvedAssignment = {
  seatNumber: 1,
  assignmentType: "PERSON_LOCKED",
  member: { id: "m2", firstName: "Bob", lastName: "Jones" },
  role: null,
  isVisitorAnchor: false,
};

const draft = makeOrder("draft-1", [draftAssignment]);
const published = makeOrder("pub-1", [publishedAssignment]);
published.status = "PUBLISHED";

// ── getDisplayAssignments ────────────────────────────────────────────────────

describe("getDisplayAssignments", () => {
  it("returns draft assignments when viewingPublished=false and draft exists", () => {
    const result = getDisplayAssignments(draft, published, false);
    expect(result).toEqual([draftAssignment]);
  });

  it("returns published assignments when viewingPublished=true and both exist", () => {
    const result = getDisplayAssignments(draft, published, true);
    expect(result).toEqual([publishedAssignment]);
  });

  it("returns draft assignments when viewingPublished=true but published is null", () => {
    const result = getDisplayAssignments(draft, null, true);
    expect(result).toEqual([draftAssignment]);
  });

  it("returns published assignments when draft is null (viewingPublished irrelevant)", () => {
    const result = getDisplayAssignments(null, published, false);
    expect(result).toEqual([publishedAssignment]);
  });

  it("returns empty array when both are null", () => {
    const result = getDisplayAssignments(null, null, false);
    expect(result).toEqual([]);
  });
});

// ── isChartEditable ─────────────────────────────────────────────────────────

describe("isChartEditable", () => {
  it("is editable when isDraft=true, isDesktop=true, viewingPublished=false", () => {
    expect(isChartEditable(true, true, false)).toBe(true);
  });

  it("is NOT editable when viewingPublished=true", () => {
    expect(isChartEditable(true, true, true)).toBe(false);
  });

  it("is NOT editable when isDraft=false", () => {
    expect(isChartEditable(false, true, false)).toBe(false);
  });

  it("is NOT editable on mobile (isDesktop=false)", () => {
    expect(isChartEditable(true, false, false)).toBe(false);
  });

  it("is NOT editable when isDraft=false and viewingPublished=true", () => {
    expect(isChartEditable(false, true, true)).toBe(false);
  });
});
