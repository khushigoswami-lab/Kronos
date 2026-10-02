import { describe, expect, it } from "vitest";
import { seatingOrderUpdateSchema } from "@/lib/validations/seating";

const memberId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const expectedUpdatedAt = "2026-10-02T10:49:17.364Z";
const assignment = {
  seatNumber: 1, assignmentType: "PERSON_LOCKED", memberId,
  roleDefinitionId: null, isVisitorAnchor: false,
};

describe("seating save contract prevents identity loss", () => {
  it("rejects the nested payload which previously erased member IDs", () => {
    const result = seatingOrderUpdateSchema.safeParse({
      expectedUpdatedAt,
      assignments: [{ seatNumber: 1, assignmentType: "PERSON_LOCKED",
        member: { id: memberId, firstName: "Alice", lastName: "Smith" }, role: null,
        isVisitorAnchor: false }],
    });
    expect(result.success).toBe(false);
  });
  it("requires a draft version rather than overwriting a newer edit", () => {
    expect(seatingOrderUpdateSchema.safeParse({ assignments: [assignment] }).success).toBe(false);
  });
  it("rejects a person lock with no member", () => {
    expect(seatingOrderUpdateSchema.safeParse({ expectedUpdatedAt,
      assignments: [{ ...assignment, memberId: null }] }).success).toBe(false);
  });
  it("rejects repeated members before replacing assignments", () => {
    expect(seatingOrderUpdateSchema.safeParse({ expectedUpdatedAt,
      assignments: [assignment, { ...assignment, seatNumber: 2 }] }).success).toBe(false);
  });
  it("rejects repeated seat numbers before replacing assignments", () => {
    expect(seatingOrderUpdateSchema.safeParse({ expectedUpdatedAt,
      assignments: [assignment, { ...assignment, memberId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }] }).success).toBe(false);
  });
  it("retains explicit IDs and the version in a valid request", () => {
    expect(seatingOrderUpdateSchema.parse({ expectedUpdatedAt, assignments: [assignment] }))
      .toMatchObject({ expectedUpdatedAt, assignments: [{ memberId, roleDefinitionId: null }] });
  });
});
