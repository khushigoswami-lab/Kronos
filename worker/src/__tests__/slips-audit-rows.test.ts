// @vitest-environment node
//
// R&T lock (T1) — strict Slips Audit row selection. The lock must read the row
// for EXACTLY the lock's meeting: no fallback to "any Draft row" (which used to
// import another meeting's slips and call it done) and no silent success when
// the row is missing. Non-strict behaviour (every other caller) is unchanged.
import { describe, test, expect } from "vitest";
import { ddmmyyyyToIso, formatDdmmyyyy, selectSlipsAuditRow, terminalSlipsResult } from "../browser/slips-audit-rows";

const TARGET = "07/10/2026";

describe("formatDdmmyyyy / ddmmyyyyToIso", () => {
  test("zero-pads and uses host-local getters, as BNI's table shows dates", () => {
    expect(formatDdmmyyyy(new Date(2026, 9, 7))).toBe("07/10/2026");
  });

  test("converts dd/mm/yyyy to an ISO calendar date, tolerating missing zero padding", () => {
    expect(ddmmyyyyToIso("07/10/2026")).toBe("2026-10-07");
    expect(ddmmyyyyToIso("7/1/2026")).toBe("2026-01-07");
    expect(ddmmyyyyToIso("Oct 7")).toBeNull();
  });
});

describe("selectSlipsAuditRow — strict (the R&T lock)", () => {
  test("opens the Draft row for the meeting even when another meeting also has a Draft", () => {
    const rows = [
      { date: "30/09/2026", status: "Draft" },
      { date: TARGET, status: "Draft" },
    ];
    expect(selectSlipsAuditRow(rows, TARGET, true)).toEqual({ kind: "DRAFT", row: { date: TARGET, status: "Draft" } });
  });

  test("does NOT fall back to another meeting's Draft when the target row is missing", () => {
    const rows = [{ date: "30/09/2026", status: "Draft" }];
    expect(selectSlipsAuditRow(rows, TARGET, true)).toEqual({ kind: "ROW_MISSING" });
  });

  test("an empty table (a swallowed timeout) is a missing row, never a success", () => {
    expect(selectSlipsAuditRow([], TARGET, true)).toEqual({ kind: "ROW_MISSING" });
  });

  test("a Complete row for the meeting means there is nothing to import", () => {
    const rows = [{ date: TARGET, status: "Complete" }, { date: "30/09/2026", status: "Draft" }];
    expect(selectSlipsAuditRow(rows, TARGET, true)).toEqual({ kind: "MEETING_COMPLETE", row: { date: TARGET, status: "Complete" } });
  });

  test("a status that is neither Draft nor Complete is not guessed at", () => {
    const rows = [{ date: TARGET, status: "Pending" }];
    expect(selectSlipsAuditRow(rows, TARGET, true)).toEqual({ kind: "ROW_UNRECOGNISED", row: { date: TARGET, status: "Pending" } });
  });

  test("matches the date without requiring zero padding", () => {
    expect(selectSlipsAuditRow([{ date: "7/10/2026", status: "Draft" }], TARGET, true).kind).toBe("DRAFT");
  });

  test("a Draft wins over a Complete duplicate of the same date", () => {
    const rows = [{ date: TARGET, status: "Complete" }, { date: TARGET, status: "Draft" }];
    expect(selectSlipsAuditRow(rows, TARGET, true).kind).toBe("DRAFT");
  });
});

describe("selectSlipsAuditRow — non-strict (unchanged for every other caller)", () => {
  test("prefers the target's Draft", () => {
    const rows = [{ date: "30/09/2026", status: "Draft" }, { date: TARGET, status: "Draft" }];
    expect(selectSlipsAuditRow(rows, TARGET, false)).toEqual({ kind: "DRAFT", row: { date: TARGET, status: "Draft" } });
  });

  test("falls back to any Draft row", () => {
    const rows = [{ date: "30/09/2026", status: "Draft" }];
    expect(selectSlipsAuditRow(rows, TARGET, false)).toEqual({ kind: "DRAFT", row: { date: "30/09/2026", status: "Draft" } });
  });

  test("no Draft anywhere is a (quiet) success with nothing to import, as before", () => {
    expect(selectSlipsAuditRow([{ date: TARGET, status: "Complete" }], TARGET, false)).toEqual({ kind: "NO_DRAFT" });
    expect(selectSlipsAuditRow([], TARGET, false)).toEqual({ kind: "NO_DRAFT" });
  });
});

describe("terminalSlipsResult", () => {
  const ctx = { targetDdmmyyyy: TARGET, targetIso: "2026-10-07", rows: [{ date: "30/09/2026", status: "Draft" }] };

  test("a Draft selection has no terminal result: the download carries on", () => {
    expect(terminalSlipsResult({ kind: "DRAFT", row: { date: TARGET, status: "Draft" } }, ctx)).toBeNull();
  });

  test("MEETING_COMPLETE succeeds without HTML and records what was read", () => {
    const result = terminalSlipsResult({ kind: "MEETING_COMPLETE", row: { date: TARGET, status: "Complete" } }, ctx)!;
    expect(result).toMatchObject({ success: true, reportType: "SLIPS_AUDIT", slipsOutcome: "MEETING_COMPLETE", slipsMeetingDate: "2026-10-07" });
    expect(result.htmlContent).toBeUndefined();
    expect(result.fileBuffer).toBeUndefined();
  });

  test("ROW_MISSING fails with the date and the rows that were listed, so the attempt is retried", () => {
    const result = terminalSlipsResult({ kind: "ROW_MISSING" }, ctx)!;
    expect(result.success).toBe(false);
    expect(result.error).toContain("no row for 07/10/2026");
    expect(result.error).toContain("30/09/2026 Draft");
    expect(result.slipsMeetingDate).toBeUndefined();
  });

  test("ROW_UNRECOGNISED fails and names the status", () => {
    const result = terminalSlipsResult({ kind: "ROW_UNRECOGNISED", row: { date: TARGET, status: "Pending" } }, ctx)!;
    expect(result.success).toBe(false);
    expect(result.error).toContain('"Pending"');
  });

  test("NO_DRAFT keeps the old quiet success and records nothing (it proves nothing about the meeting)", () => {
    const result = terminalSlipsResult({ kind: "NO_DRAFT" }, ctx)!;
    expect(result).toMatchObject({ success: true, reportType: "SLIPS_AUDIT", fileName: "slips-audit-2026-10-07.html" });
    expect(result.slipsOutcome).toBeUndefined();
    expect(result.slipsMeetingDate).toBeUndefined();
  });

  test("a long row list is truncated in the error message", () => {
    const rows = Array.from({ length: 30 }, (_, i) => ({ date: `${String(i + 1).padStart(2, "0")}/01/2026`, status: "Draft" }));
    const result = terminalSlipsResult({ kind: "ROW_MISSING" }, { ...ctx, rows })!;
    expect(result.error!.length).toBeLessThan(600);
  });
});
