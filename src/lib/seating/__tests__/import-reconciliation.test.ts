import { describe, expect, it } from "vitest";
import { reconcileSeatingImport } from "../import-reconciliation";

const roster = [
  { id: "alice", firstName: "Alice", lastName: "Smith", email: "alice@test.com" },
  { id: "bob", firstName: "Bob", lastName: "Jones", email: "bob@test.com" },
  { id: "fake", firstName: "Missing", lastName: "Person", email: "seat1.abcd@seating.placeholder" },
];
const row = (seat: number, memberName: string, rowIndex = seat + 1) => ({
  seat, memberName, rowIndex, source: { seatCell: `A${rowIndex}`, nameCell: `B${rowIndex}` },
});

describe("member-only import reconciliation", () => {
  it("keeps actual seat numbers and excludes labels and blanks before matching", () => {
    const out = reconcileSeatingImport({ rows: [row(1, "VISITOR"), row(2, "vacant   category"), row(3, ""), row(8, "ALICE SMITH")], roster, totalSeats: 10 });
    expect(out.canApply).toBe(true);
    expect(out.excluded).toEqual({ labels: 2, blanks: 1, duplicates: 0 });
    expect(out.assignments).toEqual([{ seatNumber: 8, memberId: "alice", assignmentType: "FREE", roleDefinitionId: null, isVisitorAnchor: false }]);
  });

  it("requires explicit retained and excluded choices for repeated members", () => {
    const rows = [row(1, "Alice Smith"), row(9, "alice smith")];
    expect(reconcileSeatingImport({ rows, roster, totalSeats: 10 }).canApply).toBe(false);
    const out = reconcileSeatingImport({ rows, roster, totalSeats: 10, resolutions: {
      "A2:B2": { memberId: "alice" }, "A10:B10": { memberId: null, exclude: true },
    } });
    expect(out.canApply).toBe(true);
    expect(out.assignments.map((item) => item.seatNumber)).toEqual([1]);
    expect(out.excluded.duplicates).toBe(1);
  });

  it("never resolves unmatched or ambiguous names to placeholder identities", () => {
    const out = reconcileSeatingImport({ rows: [row(1, "Missing Person"), row(2, "Alice Smith")], roster: [...roster,
      { id: "alice2", firstName: "Alice", lastName: "Smith", email: "other@test.com" }], totalSeats: 10 });
    expect(out.canApply).toBe(false);
    expect(out.rows.map((item) => item.status)).toEqual(["unresolved", "unresolved"]);
    expect(out.rows[0].candidates).toEqual([]);
    expect(out.rows[1].candidates).toEqual(["alice", "alice2"]);
    expect(out.roster.map((member) => member.id)).not.toContain("fake");
  });

  it("blocks duplicate seat cells before replacement and accepts explicit member mappings", () => {
    const duplicate = reconcileSeatingImport({ rows: [row(4, "Alice Smith", 2), row(4, "Bob Jones", 3)], roster, totalSeats: 10 });
    expect(duplicate.canApply).toBe(false);
    expect(duplicate.issues.some((issue) => /duplicate seat/i.test(issue.message))).toBe(true);
    const mapped = reconcileSeatingImport({ rows: [row(7, "Ally")], roster, totalSeats: 10, resolutions: { "A8:B8": { memberId: "alice" } } });
    expect(mapped.canApply).toBe(true);
    expect(mapped.assignments[0].memberId).toBe("alice");
  });

  it("rejects forged mappings, arbitrary exclusions and unknown source decisions", () => {
    const out = reconcileSeatingImport({ rows: [row(1, "Alice Smith")], roster, totalSeats: 10, resolutions: {
      "A2:B2": { memberId: "fake" }, "A99:B99": { memberId: "bob" },
    } });
    expect(out.canApply).toBe(false);
    expect(out.issues).toHaveLength(2);
    expect(reconcileSeatingImport({ rows: [row(1, "Alice Smith")], roster, totalSeats: 10,
      resolutions: { "A2:B2": { memberId: null, exclude: true } } }).canApply).toBe(false);
  });

  it("preserves a consistent explicit lock and blocks a changed lock occupant", () => {
    const currentAssignments = [{ seatNumber: 3, memberId: "alice", assignmentType: "PERSON_LOCKED" as const, roleDefinitionId: null, isVisitorAnchor: false }];
    const preserved = reconcileSeatingImport({ rows: [row(3, "Alice Smith")], roster, totalSeats: 10, currentAssignments });
    expect(preserved.canApply).toBe(true);
    expect(preserved.assignments[0].assignmentType).toBe("PERSON_LOCKED");
    const conflict = reconcileSeatingImport({ rows: [row(3, "Bob Jones")], roster, totalSeats: 10, currentAssignments });
    expect(conflict.canApply).toBe(false);
    expect(conflict.locks).toHaveLength(1);
  });

  it("requires a retained occurrence when every duplicate was excluded", () => {
    const out = reconcileSeatingImport({ rows: [row(1, "Alice Smith"), row(9, "Alice Smith")], roster, totalSeats: 10,
      resolutions: { "A2:B2": { memberId: null, exclude: true }, "A10:B10": { memberId: null, exclude: true } } });
    expect(out.canApply).toBe(false);
    expect(out.issues.some((issue) => /retained occurrence/i.test(issue.message))).toBe(true);
  });

  it("allows explicit duplicate exclusion after different workbook aliases map to one member", () => {
    const out = reconcileSeatingImport({ rows: [row(1, "Ally"), row(9, "Alice Smith")], roster, totalSeats: 10,
      resolutions: { "A2:B2": { memberId: "alice", exclude: true }, "A10:B10": { memberId: "alice" } } });
    expect(out.canApply).toBe(true);
    expect(out.assignments.map((assignment) => assignment.seatNumber)).toEqual([9]);
  });

  it("requires explicit confirmation of the retained alias after a duplicate exclusion", () => {
    const out = reconcileSeatingImport({ rows: [row(1, "Ally"), row(9, "Alice Smith")], roster, totalSeats: 10,
      resolutions: { "A2:B2": { memberId: "alice", exclude: true } } });
    expect(out.canApply).toBe(false);
    expect(out.rows.find((item) => item.seat === 9)?.issues).toContain("Confirm this retained seat for the repeated member.");
  });

  it("shows repeated workbook names before their spelling is mapped to a canonical member", () => {
    const input = { rows: [row(1, "Ally"), row(9, "ALLY")], roster, totalSeats: 10 };
    const unresolved = reconcileSeatingImport(input);
    expect(unresolved.rows.every((item) => item.issues.some((message) => /multiple seats/i.test(message)))).toBe(true);
    const resolved = reconcileSeatingImport({ ...input, resolutions: {
      "A2:B2": { memberId: "alice" }, "A10:B10": { memberId: null, exclude: true },
    } });
    expect(resolved.canApply).toBe(true);
    expect(resolved.assignments.map((assignment) => assignment.seatNumber)).toEqual([1]);
  });
});
