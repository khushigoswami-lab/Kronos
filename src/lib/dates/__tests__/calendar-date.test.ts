// @vitest-environment node
import { describe, expect, it } from "vitest";
import { parseCalendarDate } from "../calendar-date";

describe("parseCalendarDate", () => {
  it.each([
    "2026-02-31", "2026-04-31", "2026-13-01", "2026-01-00", "2026-02-29",
    "1900-02-29", "2100-02-29", "2026-00-01", "2026-01-32", "2026-2-01",
    "2026-02-1", "", " 2026-02-01", "2026-02-01 ", "2026-02-01\n",
    "2026-02-01T00:00:00.000Z", "2026-02-01T00:00:00+05:30", "2026/02/01",
  ])("rejects invalid or noncanonical calendar text %j", (value) => {
    expect(parseCalendarDate(value)).toBeNull();
  });

  it.each([
    ["2028-02-29", "2028-02-29T00:00:00.000Z"],
    ["2000-02-29", "2000-02-29T00:00:00.000Z"],
    ["2026-04-30", "2026-04-30T00:00:00.000Z"],
    ["2026-12-31", "2026-12-31T00:00:00.000Z"],
    ["0001-01-01", "0001-01-01T00:00:00.000Z"],
    ["0099-12-31", "0099-12-31T00:00:00.000Z"],
  ])("preserves the exact calendar day %s at UTC midnight", (value, iso) => {
    expect(parseCalendarDate(value)?.toISOString()).toBe(iso);
  });
});
