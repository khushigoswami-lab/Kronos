import { describe, it, expect } from "vitest";
import { orderMembersBySeating } from "../performance-report";

describe("orderMembersBySeating", () => {
  const members = [
    { memberId: "c", name: "C" },
    { memberId: "a", name: "A" },
    { memberId: "b", name: "B" },
  ];

  it("orders known members by seating ids and appends unseated members", () => {
    const ordered = orderMembersBySeating(members, ["b", "a"]);
    expect(ordered.map((m) => m.memberId)).toEqual(["b", "a", "c"]);
  });

  it("returns original order when seating is empty", () => {
    expect(orderMembersBySeating(members, []).map((m) => m.memberId)).toEqual(["c", "a", "b"]);
  });
});
