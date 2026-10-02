import { describe, expect, it } from "vitest";
import { applyAssign, applyClear, applyLockToggle, applyRoleLock, getSeatedMemberIds, isEditable, sortMembersByDisplayName } from "../seat-editor-logic";
import type { ResolvedAssignment } from "@/types/seating";

const alice = { id: "a", firstName: "Alice", lastName: "Zed" };
const bob = { id: "b", firstName: "Bob", lastName: "Able" };
const carol = { id: "c", firstName: "Carol", lastName: "Mann" };
const members = [alice, bob, carol];
const seat = (seatNumber: number, member: ResolvedAssignment["member"] = null, assignmentType: ResolvedAssignment["assignmentType"] = member ? "FREE" : "EMPTY"): ResolvedAssignment => ({ seatNumber, member, assignmentType, role: null, isVisitorAnchor: false });

describe("member selection", () => {
  it("upserts an empty chart position and retains unrelated positions", () => {
    const original = [seat(1, alice)];
    const result = applyAssign(original, 7, "b", members);
    expect(result.map((a) => [a.seatNumber, a.member?.id])).toEqual([[1, "a"], [7, "b"]]);
    expect(original).toEqual([seat(1, alice)]);
  });
  it("swaps two unlocked occupants without duplicating either member", () => {
    const result = applyAssign([seat(1, alice), seat(2, bob), seat(3, carol)], 1, "b", members);
    expect(result.map((a) => [a.seatNumber, a.member?.id])).toEqual([[1, "b"], [2, "a"], [3, "c"]]);
  });
  it("moves an already seated member to a synthesized empty position", () => {
    const result = applyAssign([seat(1, alice), seat(2, bob)], 7, "b", members);
    expect(result.map((a) => [a.seatNumber, a.assignmentType, a.member?.id])).toEqual([[1, "FREE", "a"], [2, "EMPTY", undefined], [7, "FREE", "b"]]);
  });
  it.each(["PERSON_LOCKED", "ROLE_LOCKED"] as const)("explains why a %s source cannot move", (type) => {
    const original = [seat(1, alice), seat(2, bob, type)];
    expect(() => applyAssign(original, 1, "b", members)).toThrow(/seat 2.*locked/i);
    expect(original[1].member?.id).toBe("b");
  });
  it.each(["PERSON_LOCKED", "ROLE_LOCKED"] as const)("explains why a %s target cannot change", (type) => {
    expect(() => applyAssign([seat(1, alice, type), seat(2, bob)], 1, "b", members)).toThrow(/seat 1.*locked/i);
  });
  it("rejects unknown members without clearing an existing occupant", () => {
    const original = [seat(1, alice)];
    expect(() => applyAssign(original, 1, "missing", members)).toThrow(/member.*available/i);
    expect(original[0].member).toEqual(alice);
  });
  it("removes a legacy visitor flag when assigning a genuine member", () => {
    expect(applyAssign([{ ...seat(1), isVisitorAnchor: true }], 1, "a", members)[0].isVisitorAnchor).toBe(false);
  });
});

describe("explicit locks and clearing", () => {
  it("preserves the member identity when applying a person lock", () => {
    expect(applyLockToggle([seat(1, alice)], 1)[0]).toEqual(seat(1, alice, "PERSON_LOCKED"));
  });
  it("preserves the member identity when applying a role lock", () => {
    expect(applyRoleLock([seat(1, alice)], 1, "r", "President", "president")[0]).toEqual({ ...seat(1, alice, "ROLE_LOCKED"), role: { id: "r", name: "President", slug: "president" } });
  });
  it("upserts an empty role position for server holder resolution", () => {
    expect(applyRoleLock([], 1, "r", "President", "president")).toEqual([{ ...seat(1, null, "ROLE_LOCKED"), role: { id: "r", name: "President", slug: "president" } }]);
  });
  it.each(["PERSON_LOCKED", "ROLE_LOCKED"] as const)("explicitly unlocks a corrupt null-member %s", (type) => {
    const original = [{ ...seat(1, null, type), role: { id: "r", name: "President", slug: "president" } }];
    expect(applyLockToggle(original, 1)[0]).toEqual(seat(1));
  });
  it("clears role metadata when unlocking a role holder", () => {
    expect(applyLockToggle([{ ...seat(1, alice, "ROLE_LOCKED"), role: { id: "r", name: "President", slug: "president" } }], 1)[0]).toEqual(seat(1, alice));
  });
  it("requires a member before locking an empty seat", () => {
    expect(() => applyLockToggle([seat(1)], 1)).toThrow(/assign.*member/i);
  });
  it("clears an unlocked seat without a visitor reservation", () => {
    expect(applyClear([{ ...seat(1, alice), isVisitorAnchor: true }], 1)[0]).toEqual(seat(1));
  });
  it.each(["PERSON_LOCKED", "ROLE_LOCKED"] as const)("requires explicit unlocking before clearing %s", (type) => {
    expect(() => applyClear([seat(1, alice, type)], 1)).toThrow(/unlock/i);
  });
  it("allows draft locked seats to open their explicit unlock controls", () => {
    expect(isEditable(seat(1, alice, "ROLE_LOCKED"), true)).toBe(true);
    expect(isEditable(seat(1, alice, "PERSON_LOCKED"), false)).toBe(false);
  });
});

describe("picker roster", () => {
  it("sorts by displayed full name without regard to case, then ID", () => {
    const result = sortMembersByDisplayName([bob, { id: "z", firstName: "ALICE", lastName: "ZED" }, alice, carol]);
    expect(result.map((m) => m.id)).toEqual(["a", "z", "b", "c"]);
  });
  it("reports assigned IDs from every occupied position", () => {
    expect(getSeatedMemberIds([seat(1, alice), seat(2), seat(7, bob)])).toEqual(["a", "b"]);
  });
});
