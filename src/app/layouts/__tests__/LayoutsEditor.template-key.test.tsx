import { describe, expect, it } from "vitest";
import { resolveInitialLayoutSelection, resolveListTemplateKey } from "../LayoutsEditor";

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

  it("keeps a newly created layout selected after the launch layout has been consumed", () => {
    const afterCreate = resolveInitialLayoutSelection({
      requestedId: "launch-layout",
      requestedIdConsumed: true,
      activeId: "new-layout",
      layoutIds: ["new-layout", "launch-layout"],
      storedId: "launch-layout",
      welcomeId: "launch-layout",
    });

    expect(afterCreate).toEqual({ activeId: "new-layout", consumeRequestedId: false });
  });

  it("recognizes a friendly starter name when older list metadata has no key", () => {
    expect(
      resolveListTemplateKey({
        name: "Starter: Key metric",
        templateKey: null,
      }),
    ).toBe("big_value");
  });
});
