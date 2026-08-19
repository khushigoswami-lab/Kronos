import { describe, expect, it } from "vitest";
import { orderSlideKeysBySequence } from "../apply-ppt-sequence";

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
