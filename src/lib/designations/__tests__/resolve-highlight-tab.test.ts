import { describe, it, expect } from "vitest";
import { resolveHighlightTab } from "../resolve-highlight-tab";

interface MinimalRole {
  id: string;
  frequency: "WEEKLY" | "MONTHLY" | "TENURE";
}

const roles: MinimalRole[] = [
  { id: "role-w", frequency: "WEEKLY" },
  { id: "role-m", frequency: "MONTHLY" },
  { id: "role-t", frequency: "TENURE" },
];

describe("resolveHighlightTab (R12 / Change G2 — auto-switch tab when ?highlight is present)", () => {
  it("returns null when there is no highlight id", () => {
    expect(resolveHighlightTab(null, roles)).toBeNull();
    expect(resolveHighlightTab(undefined, roles)).toBeNull();
  });

  it("returns null when roles list is empty / not yet loaded", () => {
    expect(resolveHighlightTab("role-w", [])).toBeNull();
  });

  it("returns null when the highlighted role id does not match any role", () => {
    expect(resolveHighlightTab("role-missing", roles)).toBeNull();
  });

  it("returns 'WEEKLY' for a weekly role", () => {
    expect(resolveHighlightTab("role-w", roles)).toBe("WEEKLY");
  });

  it("returns 'MONTHLY' for a monthly role", () => {
    expect(resolveHighlightTab("role-m", roles)).toBe("MONTHLY");
  });

  it("returns 'TENURE' for a tenure role", () => {
    expect(resolveHighlightTab("role-t", roles)).toBe("TENURE");
  });
});
