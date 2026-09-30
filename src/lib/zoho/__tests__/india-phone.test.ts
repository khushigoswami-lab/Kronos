import { describe, expect, it } from "vitest";
import { normalizeIndiaPhoneForZoho } from "../india-phone";

describe("normalizeIndiaPhoneForZoho", () => {
  it("strips +91 prefix", () => {
    expect(normalizeIndiaPhoneForZoho("+91 98765 43210")).toBe("9876543210");
  });

  it("returns undefined for too-short numbers", () => {
    expect(normalizeIndiaPhoneForZoho("12345")).toBeUndefined();
  });
});
