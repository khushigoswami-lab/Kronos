import { describe, it, expect } from "vitest";
import {
  computeFormMonitoring,
  getMissingFields,
  isProfileComplete,
  namesMatchBniDatabase,
  type MemberProfileRow,
} from "../form-monitoring";

function row(overrides: Partial<MemberProfileRow> = {}): MemberProfileRow {
  return {
    memberId: "m1",
    memberName: "Jane Doe",
    company: "Acme",
    bniFirstName: "Jane",
    bniLastName: "Doe",
    hasProfileLink: true,
    displayFirstName: "Jane",
    displayLastName: "Doe",
    companyName: "Acme Inc",
    presentingCategory: "IT",
    latestSubmissionStatus: null,
    ...overrides,
  };
}

describe("getMissingFields / isProfileComplete", () => {
  it("returns empty when all required fields are present", () => {
    expect(getMissingFields(row())).toEqual([]);
    expect(isProfileComplete(row())).toBe(true);
  });

  it("flags missing required fields", () => {
    const missing = getMissingFields(row({ presentingCategory: "" }));
    expect(missing).toContain("presentingCategory");
    expect(isProfileComplete(row({ presentingCategory: null }))).toBe(false);
  });
});

describe("namesMatchBniDatabase", () => {
  it("matches case-insensitively", () => {
    expect(namesMatchBniDatabase("Jane", "Doe", "jane", "doe")).toBe(true);
  });

  it("flags mismatched display names", () => {
    expect(namesMatchBniDatabase("Jane", "Doe", "John", "Doe")).toBe(false);
  });

  it("skips check when display names are empty", () => {
    expect(namesMatchBniDatabase("Jane", "Doe", null, null)).toBe(true);
  });
});

describe("computeFormMonitoring", () => {
  it("computes dashboard metrics", () => {
    const result = computeFormMonitoring([
      row(),
      row({ memberId: "m2", memberName: "Bob Smith", latestSubmissionStatus: "PENDING" }),
      row({
        memberId: "m3",
        memberName: "Incomplete",
        displayFirstName: "",
        companyName: "",
        presentingCategory: null,
      }),
      row({ memberId: "m4", hasProfileLink: false }),
    ]);

    expect(result.metrics.totalFormsSent).toBe(3);
    expect(result.metrics.totalFormsCompleted).toBe(1);
    expect(result.metrics.pendingForms).toBe(1);
    expect(result.metrics.missingDataRecords).toBe(1);
    expect(result.metrics.submissionCompletionPercent).toBe(33.3);
  });

  it("counts name mismatches against BNI roster", () => {
    const result = computeFormMonitoring([
      row({ displayFirstName: "Wrong", displayLastName: "Name" }),
    ]);
    expect(result.metrics.nameMismatchCount).toBe(1);
    expect(result.nameMismatchMembers[0].bniName).toBe("Jane Doe");
  });
});
