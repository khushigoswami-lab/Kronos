import { describe, expect, it } from "vitest";

import { nextDuplicateLayoutName } from "../duplicate-layout-name";

describe("nextDuplicateLayoutName", () => {
  it("uses the simple copy suffix for the first duplicate", () => {
    expect(nextDuplicateLayoutName(["Weekly Presentation"], "Weekly Presentation")).toBe(
      "Weekly Presentation (Copy)",
    );
  });

  it("increments the copy suffix when the simple copy name already exists", () => {
    expect(
      nextDuplicateLayoutName(
        ["Weekly Presentation", "Weekly Presentation (Copy)"],
        "Weekly Presentation",
      ),
    ).toBe("Weekly Presentation (Copy 2)");
  });

  it("continues the sequence from the source stem when cloning a copy", () => {
    expect(
      nextDuplicateLayoutName(
        [
          "Weekly Presentation",
          "Weekly Presentation (Copy)",
          "Weekly Presentation (Copy 2)",
        ],
        "Weekly Presentation (Copy)",
      ),
    ).toBe("Weekly Presentation (Copy 3)");
  });
});
