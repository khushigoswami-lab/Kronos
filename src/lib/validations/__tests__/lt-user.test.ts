import { describe, expect, it } from "vitest";
import { updateLtUserSchema } from "../lt-user";

describe("LT designation assignment validation", () => {
  it("allows an ordinary account save to retain the known global dashboard value and raw historical assignment fields", () => {
    const input = {
      assignments: [{
        id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        roleDefinitionId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        title: " First ", isPrimary: true, order: 8,
      }],
      allowedPages: ["/dashboard"],
    };
    expect(updateLtUserSchema.parse(input)).toEqual(input);
    expect(updateLtUserSchema.parse({ allowedPages: [" dashboard/ ", "showrunner"] }).allowedPages)
      .toEqual(["/dashboard", "/showrunner"]);
  });

  it.each(["/dashboard/members", "dashboard/../members", "unknown-page", "//example.invalid"])(
    "rejects %s rather than treating it as the historical dashboard value", (page) => {
      expect(updateLtUserSchema.safeParse({ allowedPages: [page] }).success).toBe(false);
    },
  );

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
