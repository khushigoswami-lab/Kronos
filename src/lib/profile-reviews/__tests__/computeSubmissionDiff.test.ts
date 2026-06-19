import { describe, it, expect } from "vitest";
import { computeSubmissionDiff } from "../computeSubmissionDiff";

const DATE_FIELDS = ["joinDate", "dateOfBirth"] as const;

describe("computeSubmissionDiff", () => {
  it("marks a field changed when values genuinely differ", () => {
    const diff = computeSubmissionDiff(
      { displayFirstName: "Alice" },
      { displayFirstName: "Bob" },
    );
    expect(diff.displayFirstName).toBe(true);
  });

  it("does not mark a field changed when values are identical", () => {
    const diff = computeSubmissionDiff(
      { displayFirstName: "Alice" },
      { displayFirstName: "Alice" },
    );
    expect(diff.displayFirstName).toBe(false);
  });

  it.each(DATE_FIELDS)(
    "%s: date-only string vs ISO timestamp should NOT be flagged as changed",
    (field) => {
      const diff = computeSubmissionDiff(
        { [field]: "1990-01-01" },
        { [field]: "1990-01-01T00:00:00.000Z" },
      );
      expect(diff[field]).toBe(false);
    },
  );

  it.each(DATE_FIELDS)(
    "%s: different underlying dates ARE flagged as changed",
    (field) => {
      const diff = computeSubmissionDiff(
        { [field]: "1990-01-01" },
        { [field]: "1991-06-15T00:00:00.000Z" },
      );
      expect(diff[field]).toBe(true);
    },
  );

  it("omits fields that are not in submittedData", () => {
    const diff = computeSubmissionDiff(
      { displayFirstName: "Alice" },
      { displayFirstName: "Alice", companyName: "ACME" },
    );
    expect("companyName" in diff).toBe(false);
  });

  it("handles null current value vs submitted value", () => {
    const diff = computeSubmissionDiff(
      { companyName: "ACME" },
      { companyName: null },
    );
    expect(diff.companyName).toBe(true);
  });

  it("handles undefined current value (field not on profile yet)", () => {
    const diff = computeSubmissionDiff(
      { companyName: "ACME" },
      {},
    );
    expect(diff.companyName).toBe(true);
  });
});
