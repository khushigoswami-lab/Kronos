import { describe, expect, it } from "vitest";
import {
  DESIGNATION_DISPLAY_MODES,
  DESIGNATION_DISPLAY_MODE_OPTIONS,
  designationDisplayModeLabel,
} from "../designation-template-registry";

describe("shared designation display-mode options", () => {
  it("offers every mode once with the plain labels used on every settings surface", () => {
    expect(DESIGNATION_DISPLAY_MODE_OPTIONS).toEqual([
      { value: "ROLE_TITLE", label: "Assignment title" },
      { value: "COMPANY_INFO", label: "Company (+ category on single cards)" },
      { value: "MEMBER_NAME", label: "Name only" },
      { value: "COMPANY_ONLY", label: "Company only" },
      { value: "BLANK", label: "Blank" },
    ]);
    expect(DESIGNATION_DISPLAY_MODE_OPTIONS.map((o) => o.value)).toEqual([...DESIGNATION_DISPLAY_MODES]);
  });

  it("labels a mode and falls back to the raw value for unknown input", () => {
    expect(designationDisplayModeLabel("MEMBER_NAME")).toBe("Name only");
    expect(designationDisplayModeLabel("SOMETHING_NEW")).toBe("SOMETHING_NEW");
  });
});
