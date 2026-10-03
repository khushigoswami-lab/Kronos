import { describe, expect, it } from "vitest";
import { updateLtUserSchema } from "../lt-user";

describe("LT designation assignment validation", () => {
  it("round-trips raw title bytes for ID-bearing historical assignments", () => {
    const parsed = updateLtUserSchema.parse({
      assignments: [{
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        roleDefinitionId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        title: " First ",
        isPrimary: false,
        order: 7,
      }],
    });

    expect(parsed.assignments?.[0]?.title).toBe(" First ");
    expect(updateLtUserSchema.parse({ assignments: [{ roleDefinitionId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", title: "", isPrimary: false, order: 0 }] }).assignments?.[0]?.title).toBe("");
    expect(updateLtUserSchema.safeParse({ assignments: [{ roleDefinitionId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", title: "x".repeat(121), isPrimary: false, order: 0 }] }).success).toBe(false);
  });
});
