import { describe, expect, it } from "vitest";
import { aggregateMeetingRegistrations } from "../aggregation";

describe("aggregateMeetingRegistrations", () => {
  const members = [
    { id: "m1", firstName: "Alice", lastName: "A", company: "Co A" },
    { id: "m2", firstName: "Bob", lastName: "B", company: "Co B" },
    { id: "m3", firstName: "Carol", lastName: "C", company: "Co C" },
  ];

  it("counts responses and no-response members", () => {
    const result = aggregateMeetingRegistrations(members, [
      { memberId: "m1", response: "ATTENDING", submittedAt: new Date("2026-08-18T10:00:00Z") },
      { memberId: "m2", response: "MAYBE", submittedAt: new Date("2026-08-18T11:00:00Z") },
      { memberId: "m3", response: "NOT_ATTENDING", submittedAt: new Date("2026-08-18T12:00:00Z") },
    ]);

    expect(result.summary).toEqual({
      totalMembers: 3,
      totalResponses: 3,
      attending: 1,
      maybe: 1,
      notAttending: 1,
      noResponse: 0,
    });
  });

  it("tracks members without a response", () => {
    const result = aggregateMeetingRegistrations(members, [
      { memberId: "m1", response: "ATTENDING", submittedAt: new Date("2026-08-18T10:00:00Z") },
    ]);

    expect(result.summary.noResponse).toBe(2);
    expect(result.members.find((m) => m.memberId === "m2")?.response).toBeNull();
  });
});
