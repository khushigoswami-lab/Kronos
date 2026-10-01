import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import {
  PeriodSelector,
  buildPeriodEntries,
  buildTenurePeriodEntries,
  getBniTenureRange,
  formatPeriodRange,
  type PeriodEntry,
} from "../PeriodSelector";

describe("formatPeriodRange", () => {
  it('formats Dec 2025 - May 2026 as "Dec \'25 – May \'26"', () => {
    expect(formatPeriodRange("2026-05")).toBe("Dec '25 – May '26");
  });

  it("crosses Jan boundary correctly", () => {
    expect(formatPeriodRange("2026-01")).toBe("Aug '25 – Jan '26");
  });
});

describe("buildPeriodEntries", () => {
  it("produces past + current + future for a given current end-month", () => {
    const entries = buildPeriodEntries("2026-06");
    expect(entries).toHaveLength(3);
    expect(entries[0]).toMatchObject({ endMonth: "2026-05", kind: "past" });
    expect(entries[1]).toMatchObject({ endMonth: "2026-06", kind: "current" });
    expect(entries[2]).toMatchObject({ endMonth: "2026-07", kind: "future" });
  });

  it("crosses year boundary correctly (Jan past = Dec prev year)", () => {
    const entries = buildPeriodEntries("2026-01");
    expect(entries[0].endMonth).toBe("2025-12");
    expect(entries[1].endMonth).toBe("2026-01");
    expect(entries[2].endMonth).toBe("2026-02");
  });

  it("honors disabled flags", () => {
    const entries = buildPeriodEntries("2026-06", { pastDisabled: true });
    expect(entries[0].disabled).toBe(true);
    expect(entries[1].disabled).toBeFalsy();
  });
});

describe("PeriodSelector", () => {
  const entries: PeriodEntry[] = buildPeriodEntries("2026-06");

  it("renders the trigger with the current selection's range and pill", () => {
    render(<PeriodSelector entries={entries} value="2026-06" onChange={() => {}} />);
    const trigger = screen.getByTestId("period-selector-trigger");
    expect(trigger).toHaveTextContent("Jan '26 – Jun '26");
    expect(trigger).toHaveTextContent(/In progress/i);
  });

  it("shows aria label so screen readers can identify the control", () => {
    render(<PeriodSelector entries={entries} value="2026-06" onChange={() => {}} />);
    expect(screen.getByTestId("period-selector-trigger")).toHaveAttribute(
      "aria-label",
      "Select scoring period",
    );
  });

  it("calls onChange with the new endMonth and kind when an entry is selected", () => {
    const onChange = vi.fn();
    render(<PeriodSelector entries={entries} value="2026-06" onChange={onChange} />);
    fireEvent.click(screen.getByTestId("period-selector-trigger"));
    // Radix Select renders items in a portal once opened.
    const pastItem = screen.getByTestId("period-selector-item-past");
    fireEvent.click(pastItem);
    expect(onChange).toHaveBeenCalledWith("2026-05", "past");
  });

  it("does not call onChange when a disabled item is clicked", () => {
    const onChange = vi.fn();
    const entriesDisabled = buildPeriodEntries("2026-06", { pastDisabled: true });
    render(<PeriodSelector entries={entriesDisabled} value="2026-06" onChange={onChange} />);
    fireEvent.click(screen.getByTestId("period-selector-trigger"));
    const pastItem = screen.getByTestId("period-selector-item-past");
    // Radix sets aria-disabled; ensure click doesn't trigger our handler.
    fireEvent.click(pastItem);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("renders custom tenure label when provided", () => {
    const tenureEntries: PeriodEntry[] = [
      { endMonth: "2026-09", kind: "past", label: "Apr '26 – Sep '26" },
      { endMonth: "2026-10", kind: "current", label: "Oct '26 – Mar '27" },
      { endMonth: "2027-04", kind: "future", label: "Apr '27 – Sep '27" },
    ];
    render(<PeriodSelector entries={tenureEntries} value="2026-10" onChange={() => {}} />);
    const trigger = screen.getByTestId("period-selector-trigger");
    expect(trigger).toHaveTextContent("Oct '26 – Mar '27");
    expect(trigger).toHaveTextContent(/In progress/i);
  });
});

describe("BNI Tenure Utilities", () => {
  it("getBniTenureRange returns correct range for Apr-Sep tenure", () => {
    const t = getBniTenureRange("2026-06");
    expect(t.startMonth).toBe("2026-04");
    expect(t.endMonth).toBe("2026-09");
    expect(t.label).toBe("Apr '26 – Sep '26");
    expect(t.isSecondHalf).toBe(false);
  });

  it("getBniTenureRange returns correct range for Oct-Mar tenure in Q4", () => {
    const t = getBniTenureRange("2026-10");
    expect(t.startMonth).toBe("2026-10");
    expect(t.endMonth).toBe("2027-03");
    expect(t.label).toBe("Oct '26 – Mar '27");
    expect(t.isSecondHalf).toBe(true);
  });

  it("getBniTenureRange returns correct range for Oct-Mar tenure in Q1 (Jan-Mar)", () => {
    const t = getBniTenureRange("2027-02");
    expect(t.startMonth).toBe("2026-10");
    expect(t.endMonth).toBe("2027-03");
    expect(t.label).toBe("Oct '26 – Mar '27");
    expect(t.isSecondHalf).toBe(true);
  });

  it("buildTenurePeriodEntries produces past Apr-Sep and current Oct-Mar when month is Oct 2026", () => {
    const entries = buildTenurePeriodEntries("2026-10");
    expect(entries).toHaveLength(3);
    // Past
    expect(entries[0]).toEqual({
      endMonth: "2026-09",
      kind: "past",
      label: "Apr '26 – Sep '26",
      disabled: undefined,
    });
    // In progress
    expect(entries[1]).toEqual({
      endMonth: "2026-10",
      kind: "current",
      label: "Oct '26 – Mar '27",
      disabled: undefined,
    });
    // Projected
    expect(entries[2]).toEqual({
      endMonth: "2027-04",
      kind: "future",
      label: "Apr '27 – Sep '27",
    });
  });

  it("buildTenurePeriodEntries produces past Oct-Mar and current Apr-Sep when month is May 2026", () => {
    const entries = buildTenurePeriodEntries("2026-05");
    expect(entries).toHaveLength(3);
    // Past
    expect(entries[0]).toEqual({
      endMonth: "2026-03",
      kind: "past",
      label: "Oct '25 – Mar '26",
      disabled: undefined,
    });
    // In progress
    expect(entries[1]).toEqual({
      endMonth: "2026-05",
      kind: "current",
      label: "Apr '26 – Sep '26",
      disabled: undefined,
    });
    // Projected
    expect(entries[2]).toEqual({
      endMonth: "2026-10",
      kind: "future",
      label: "Oct '26 – Mar '27",
    });
  });
});

