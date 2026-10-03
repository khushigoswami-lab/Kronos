import { describe, expect, it } from "vitest";
import { resolveListTemplateKey } from "../LayoutsEditor";

describe("resolveListTemplateKey", () => {
  it("uses persisted metadata for a regenerated layout name", () => {
    expect(
      resolveListTemplateKey({
        name: "Current PowerPoint regenerated at 2026-10-03",
        templateKey: "welcome",
      }),
    ).toBe("welcome");
  });

  it("falls back to the legacy name parser when old list metadata has no key", () => {
    expect(
      resolveListTemplateKey({
        name: "Default - stats",
        templateKey: null,
      }),
    ).toBe("stats");
  });
});
