import { describe, expect, it } from "vitest";
import { defaultLayoutDocument } from "../layout-defaults";

describe.skip("core_values default layout has no baked-in BNI copy", () => {
  it("does not embed Givers Gain or other value labels as element text", () => {
    const doc = defaultLayoutDocument("core_values");
    const texts = doc.elements
      .map((el) => ("text" in el ? el.text : ""))
      .filter(Boolean);
    expect(texts.join("\n")).not.toMatch(/Givers Gain/);
    expect(texts.join("\n")).not.toMatch(/Lifelong Learning/);
    expect(texts.join("\n")).not.toMatch(/Accountability/);
  });
});
