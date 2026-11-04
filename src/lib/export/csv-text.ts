/**
 * Pure CSV text builder for the Assignments and Role Defaults exports.
 * Rules: RFC 4180 quoting, CRLF line breaks, optional UTF-8 BOM (Excel needs it to read non-Latin names), and an
 * apostrophe prefix on any cell a spreadsheet could run as a formula. Safe in the browser and in Node.
 */

/** UTF-8 byte order mark. */
export const CSV_BOM = "\u{FEFF}";

/** RFC 4180 line break. */
export const CSV_LINE_BREAK = "\r\n";

// A cell is dangerous when it starts with = + - @, a tab or a carriage return, or when one of the four markers
// follows leading white space (spreadsheets trim before they parse a formula).
const FORMULA_START = /^(?:[\t\r]|\s*[=+\-@])/;

/** Prefix an apostrophe so a spreadsheet shows the cell as plain text instead of running it. */
export function guardCsvFormula(value: string): string {
  return FORMULA_START.test(value) ? `'${value}` : value;
}

/** One CSV cell: formula-guarded, then quoted (with doubled quotes) when it holds a comma, quote or line break. */
export function csvCell(value: string): string {
  const safe = guardCsvFormula(value);
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Rows to CSV text. Every row, including the last, ends with CRLF. The BOM is on unless `bom: false`. */
export function toCsv(rows: ReadonlyArray<ReadonlyArray<string>>, options: { bom?: boolean } = {}): string {
  const body = rows.map((row) => `${row.map(csvCell).join(",")}${CSV_LINE_BREAK}`).join("");
  return options.bom === false ? body : `${CSV_BOM}${body}`;
}
