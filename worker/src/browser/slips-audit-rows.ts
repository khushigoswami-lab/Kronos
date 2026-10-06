/**
 * Slips Audit row selection, kept free of Playwright so it can be tested.
 *
 * BNI Connect's "View PALMS Summary" table lists one row per meeting: the date
 * (dd/mm/yyyy) and a link whose text is the status ("Draft", "Complete", ...).
 *
 * Two modes:
 *  - non-strict (every caller except the R&T lock): prefer the target meeting's
 *    Draft row, else ANY Draft row, else "nothing to import". Unchanged behaviour.
 *  - strict (the R&T lock passes the meeting date): only the row for exactly the
 *    target meeting counts. A Draft is imported, a Complete means there is nothing
 *    to import, and a missing row is a FAILURE so the attempt is retried. There is
 *    no fallback to another meeting's Draft and no silent success: the lock must
 *    never be recorded for a meeting whose slips were not actually read.
 */

import type { DownloadResult } from "./report-download";

export interface SlipsAuditRow {
  /** dd/mm/yyyy, as BNI shows it. */
  date: string;
  /** Text of the row's status link. */
  status: string;
}

export type SlipsRowSelection =
  | { kind: "DRAFT"; row: SlipsAuditRow }
  | { kind: "MEETING_COMPLETE"; row: SlipsAuditRow }
  /** Non-strict only: no Draft row anywhere. */
  | { kind: "NO_DRAFT" }
  /** Strict only: BNI lists no row for the meeting (including an empty table). */
  | { kind: "ROW_MISSING" }
  /** Strict only: a row for the meeting with a status that is neither Draft nor Complete. */
  | { kind: "ROW_UNRECOGNISED"; row: SlipsAuditRow };

/** dd/mm/yyyy from host-local getters, matching how the worker builds the target date. */
export function formatDdmmyyyy(date: Date): string {
  return `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}/${date.getFullYear()}`;
}

/** "07/10/2026" (or "7/10/2026") to "2026-10-07"; null when it is not a dd/mm/yyyy date. */
export function ddmmyyyyToIso(value: string): string | null {
  const m = value.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!m) return null;
  return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

export function selectSlipsAuditRow(rows: SlipsAuditRow[], targetDdmmyyyy: string, strict: boolean): SlipsRowSelection {
  if (!strict) {
    const draft =
      rows.find((r) => r.status === "Draft" && r.date === targetDdmmyyyy) || rows.find((r) => r.status === "Draft");
    return draft ? { kind: "DRAFT", row: draft } : { kind: "NO_DRAFT" };
  }

  const targetIso = ddmmyyyyToIso(targetDdmmyyyy);
  const forMeeting = rows.filter((r) => targetIso !== null && ddmmyyyyToIso(r.date) === targetIso);
  if (forMeeting.length === 0) return { kind: "ROW_MISSING" };

  const draft = forMeeting.find((r) => r.status === "Draft");
  if (draft) return { kind: "DRAFT", row: draft };
  const complete = forMeeting.find((r) => /^complete/i.test(r.status));
  if (complete) return { kind: "MEETING_COMPLETE", row: complete };
  return { kind: "ROW_UNRECOGNISED", row: forMeeting[0] };
}

const MAX_ROWS_IN_MESSAGE = 8;

function describeRows(rows: SlipsAuditRow[]): string {
  if (rows.length === 0) return "none";
  const shown = rows.slice(0, MAX_ROWS_IN_MESSAGE).map((r) => `${r.date} ${r.status}`);
  const more = rows.length > MAX_ROWS_IN_MESSAGE ? ` (+${rows.length - MAX_ROWS_IN_MESSAGE} more)` : "";
  return `${shown.join(", ")}${more}`;
}

/**
 * The download result for every selection that ends the download without opening a row;
 * null for DRAFT, where the download carries on and reads the row.
 */
export function terminalSlipsResult(
  selection: SlipsRowSelection,
  ctx: { targetDdmmyyyy: string; targetIso: string; rows: SlipsAuditRow[] },
): DownloadResult | null {
  switch (selection.kind) {
    case "DRAFT":
      return null;
    case "MEETING_COMPLETE":
      return {
        success: true,
        reportType: "SLIPS_AUDIT",
        fileName: `slips-audit-${ctx.targetIso}.html`,
        slipsOutcome: "MEETING_COMPLETE",
        slipsMeetingDate: ctx.targetIso,
      };
    case "NO_DRAFT":
      // Unchanged legacy behaviour: nothing is imported and nothing is claimed about the meeting.
      return { success: true, reportType: "SLIPS_AUDIT", fileName: `slips-audit-${ctx.targetIso}.html` };
    case "ROW_MISSING":
      return {
        success: false,
        reportType: "SLIPS_AUDIT",
        error: `Slips Audit: no row for ${ctx.targetDdmmyyyy} (rows: ${describeRows(ctx.rows)})`,
      };
    case "ROW_UNRECOGNISED":
      return {
        success: false,
        reportType: "SLIPS_AUDIT",
        error: `Slips Audit: row for ${ctx.targetDdmmyyyy} has unrecognised status "${selection.row.status}" (rows: ${describeRows(ctx.rows)})`,
      };
  }
}
