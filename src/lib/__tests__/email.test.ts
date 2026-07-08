import { describe, it, expect } from "vitest";
import { formatSubmittedFields } from "../email";

describe("formatSubmittedFields", () => {
  it("skips undefined, null, and empty-string values", () => {
    const html = formatSubmittedFields({
      displayFirstName: "Sasha",
      phoneNumber: undefined,
      companyName: null,
      businessDescription: "",
    });

    expect(html).toContain("Sasha");
    expect(html).not.toContain("phoneNumber");
    expect(html).not.toContain("companyName");
    expect(html).not.toContain("businessDescription");
  });

  it("maps known keys to their human-readable label", () => {
    const html = formatSubmittedFields({ displayFirstName: "Sasha", bloodGroup: "O+" });

    expect(html).toContain("First Name");
    expect(html).toContain("Blood Group");
    expect(html).toContain("Sasha");
    expect(html).toContain("O+");
  });

  it("falls back to the raw camelCase key for an unmapped field", () => {
    const html = formatSubmittedFields({ someUnknownField: "value" });

    expect(html).toContain("someUnknownField");
    expect(html).toContain("value");
  });

  it("returns an empty string for an all-empty payload", () => {
    const html = formatSubmittedFields({ a: undefined, b: null, c: "" });
    expect(html).toBe("");
  });

  it("escapes HTML in submitted values — this data comes from the public profile form", () => {
    const html = formatSubmittedFields({
      businessDescription: '<img src=x onerror=alert(1)>&"quoted"',
    });

    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;&amp;&quot;quoted&quot;");
  });
});
