import { describe, expect, it } from "vitest";
import { matchRosterNames, normalizeRosterName } from "../roster-matcher";
import { compareRoster } from "../../../../scripts/tests/compare-palms-roster-offline";

describe("deterministic roster identities", () => {
  it.each(["DR.KAVISH VORA", "Dr. Kavish   Vora", " CA. Dr. Kavish Vora ", "Adv.Kavish Vora", "Kavish-Vora"])(
    "normalizes only declared presentation differences: %s", name => {
      expect(normalizeRosterName(name)).toBe("kavish vora");
    });
  it("preserves middle tokens, word order and spelling", () => {
    expect(normalizeRosterName("Kavish Dr Vora")).toBe("kavish dr vora");
    expect(normalizeRosterName("Vora Kavish")).toBe("vora kavish");
    expect(normalizeRosterName("Kavish Voraa")).toBe("kavish voraa");
    expect(normalizeRosterName("Dr.")).toBe("");
  });
  it("never treats a high similarity score as an identity", () => {
    const result = matchRosterNames([{ id: "fiction-1", firstName: "Ronav", lastName: "Trivedi" }], [{ fullName: "Ronak Trivedi" }]);
    expect(result.matched).toEqual([]);
    expect(result.unmatched[0]).toMatchObject({ resolution: "new", memberId: null });
  });
  it("links a waiting exact normalized identity but leaves spelling suggestions free to create", () => {
    const members = [{ id: "fiction-1", firstName: "Dr. Kavish", lastName: "Vora", waitingForBni: true }];
    expect(matchRosterNames(members, [{ fullName: "DR.KAVISH VORA" }]).matched[0].memberId).toBe("fiction-1");
    expect(matchRosterNames(members, [{ fullName: "Kavish Voraa" }]).unmatched[0].resolution).toBe("new");
  });
  it.each(["John Shah", "Patel John", "John Patell", "John M. Patel"])(
    "never links or blocks creation from a waiting identity hint: %s", fullName => {
      const result = matchRosterNames([{ id: "waiting-john", firstName: "John", lastName: "Patel", waitingForBni: true }], [{ fullName }]);
      expect(result.matched).toEqual([]);
      expect(result.unmatched[0]).toMatchObject({ memberId: null, resolution: "new" });
    });
  it("keeps a fuzzy suggestion as a hint while allowing creation", () => {
    const result = matchRosterNames([{ id: "waiting-john", firstName: "John", lastName: "Patel", waitingForBni: true }], [{ fullName: "John Patell" }]);
    expect(result.unmatched[0]).toMatchObject({ memberId: null, resolution: "new" });
    expect(result.unmatched[0].suggestions).toEqual(expect.arrayContaining([expect.objectContaining({ memberId: "waiting-john" })]));
  });
  it("does not select from a normalization collision", () => {
    const members = [{ id: "fiction-1", firstName: "Dr. Kavish", lastName: "Vora" },
      { id: "fiction-2", firstName: "Kavish", lastName: "Vora" }];
    const result = matchRosterNames(members, [{ fullName: "DR.KAVISH VORA" }]);
    expect(result.matched).toEqual([]);
    expect(result.unmatched[0]).toMatchObject({ resolution: "ambiguous" });
    expect(result.unmatched[0].suggestions?.map(s => s.memberId)).toEqual(["fiction-1", "fiction-2"]);
  });
  it("reports classified offline changes using row/member ordinals without PII", () => {
    const result = compareRoster({ members: [{ id: "fiction-1", firstName: "Dr. Kavish", lastName: "Vora", email: "fiction@example.test", waitingForBni: false }],
      rows: [{ fullName: "DR.KAVISH VORA", firstName: "DR.KAVISH", lastName: "VORA" }] });
    expect(result).toEqual([{ row: 0, before: { action: "review", member: null }, after: { action: "link", member: 0 }, classification: "deterministic-normalization" }]);
    expect(JSON.stringify(result)).not.toContain("Kavish");
    expect(JSON.stringify(result)).not.toContain("fiction");
  });
});
