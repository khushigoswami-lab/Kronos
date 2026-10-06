import { describe, expect, it } from "vitest";
import {
  orderSlideKeysBySequence,
  resolveDeckSlideOrder,
} from "../apply-ppt-sequence";

describe("orderSlideKeysBySequence", () => {
  it("returns slide keys in the stored definition id order and skips missing ids", () => {
    const keys = orderSlideKeysBySequence(
      ["id-b", "missing", "id-a"],
      [
        { id: "id-a", slideKey: "slide_a" },
        { id: "id-b", slideKey: "slide_b" },
      ],
    );
    expect(keys).toEqual(["slide_b", "slide_a"]);
  });
});

describe("resolveDeckSlideOrder", () => {
  const savedIds = ["welcome", "anthem", "success", "president", "closing"];
  const sequenceUpdatedAt = new Date("2026-10-06T09:00:00.000Z");

  function definition(
    id: string,
    displayOrder: number,
    overrides: Partial<{
      slideKey: string;
      isEnabled: boolean;
      isArchived: boolean;
      createdAt: Date;
    }> = {},
  ) {
    return {
      id,
      slideKey: overrides.slideKey ?? `slide_${id}`,
      displayOrder,
      isEnabled: overrides.isEnabled ?? true,
      isArchived: overrides.isArchived ?? false,
      createdAt: overrides.createdAt ?? new Date("2026-10-07T09:00:00.000Z"),
    };
  }

  it("puts a new slide after Success Story at its Slide Manager position", () => {
    const order = resolveDeckSlideOrder(savedIds, [
      definition("welcome", 1),
      definition("anthem", 2),
      definition("success", 3),
      definition("custom", 4, { slideKey: "slide_custom_x" }),
      definition("president", 5),
      definition("closing", 6),
    ], sequenceUpdatedAt);

    expect(order).toEqual([
      "slide_welcome", "slide_anthem", "slide_success", "slide_custom_x",
      "slide_president", "slide_closing",
    ]);
  });

  it("keeps consecutive new slides in display order", () => {
    const order = resolveDeckSlideOrder(savedIds, [
      definition("welcome", 1), definition("anthem", 2), definition("success", 3),
      definition("first", 4), definition("second", 5), definition("president", 6),
      definition("closing", 7),
    ], sequenceUpdatedAt);

    expect(order).toEqual([
      "slide_welcome", "slide_anthem", "slide_success", "slide_first", "slide_second",
      "slide_president", "slide_closing",
    ]);
  });

  it("uses the nearest display-order successor when a new slide has no predecessor in the deck", () => {
    const order = resolveDeckSlideOrder(["president", "closing"], [
      definition("welcome", 1, { isEnabled: false }), definition("custom", 2), definition("president", 3),
      definition("closing", 4),
    ], sequenceUpdatedAt);

    expect(order).toEqual(["slide_custom", "slide_president", "slide_closing"]);
  });

  it("does not add archived or disabled definitions that were not saved", () => {
    const order = resolveDeckSlideOrder(["welcome"], [
      definition("welcome", 1),
      definition("archived", 2, { isArchived: true }),
      definition("disabled", 3, { isEnabled: false }),
    ], sequenceUpdatedAt);

    expect(order).toEqual(["slide_welcome"]);
  });

  it("never moves existing saved IDs even when display order differs", () => {
    const order = resolveDeckSlideOrder(["closing", "welcome", "president"], [
      definition("welcome", 1), definition("president", 2), definition("closing", 3),
    ], sequenceUpdatedAt);

    expect(order).toEqual(["slide_closing", "slide_welcome", "slide_president"]);
  });

  it("does not re-add an enabled slide deliberately omitted before the sequence was saved", () => {
    const order = resolveDeckSlideOrder(["welcome"], [
      definition("welcome", 1),
      definition("omitted", 2, { createdAt: new Date("2026-10-01T09:00:00.000Z") }),
    ], sequenceUpdatedAt);

    expect(order).toEqual(["slide_welcome"]);
  });
});
