import { describe, expect, it } from "vitest";
import { detectReportType } from "../report-types";

describe("detectReportType: Member Training fallback is strict", () => {
  it("detects a tenure sheet with exact First Name, Last Name and Cumulative Length headers", () => {
    const sheet = [["First Name", "Last Name", "Cumulative Length"], ["Asha", "Shah", "4 Years 2 Months"]];
    expect(detectReportType(sheet).type).toBe("MEMBER_TRAINING");
  });

  it("does not treat a sheet with loose first/last/training-like headers as Member Training", () => {
    const sheet = [["First Contact", "Last Seen", "Training Hours"], ["a", "b", "3"]];
    expect(detectReportType(sheet).type).toBeNull();
  });

  it("keeps a PALMS sheet as PALMS even if it also has a length-like column", () => {
    const sheet = [["First Name", "Last Name", "P", "A", "Length of Membership"], ["Asha", "Shah", 1, 0, "2y"]];
    expect(detectReportType(sheet).type).toBe("PALMS");
  });

  it("no longer guesses Chapter Roster from Classification and Company headers", () => {
    const sheet = [["Classification", "Company Name", "Phone"], ["Art", "ADI", "1"]];
    expect(detectReportType(sheet).type).toBeNull();
  });
});
