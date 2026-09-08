/**
 * Parses BNI "sitting arrangement" Excel charts (visual U-shape grids) into
 * { seat, memberName } rows.
 *
 * These files are NOT tabular seat/member_name sheets. Typical shape:
 *   - Title row ("LT19- KRONOS SITTING ARRANGEMENT …")
 *   - Body rows alternating Name|Seat and Seat|Name pairs left/right of a gap
 *   - Optional LT head row of seat numbers with names on the next row
 */

export type SittingArrangementPair = {
  seat: number;
  memberName: string;
  /** 1-based Excel row where the pair was found (for error reporting). */
  rowIndex: number;
};

const SEAT_RE = /^\d{1,3}$/;

function cellText(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "number" && Number.isFinite(value)) {
    return Number.isInteger(value) ? String(value) : String(value);
  }
  return String(value).trim();
}

function isSeat(value: string): boolean {
  return SEAT_RE.test(value);
}

function isName(value: string): boolean {
  if (!value || isSeat(value)) return false;
  const upper = value.toUpperCase();
  if (upper.includes("SITTING ARRANGEMENT")) return false;
  if (/^LT\d+/i.test(value)) return false;
  return true;
}

function extractPairsFromValues(
  values: string[],
  rowIndex: number
): SittingArrangementPair[] {
  const out: SittingArrangementPair[] = [];
  let i = 0;
  while (i < values.length) {
    const a = values[i];
    const b = values[i + 1];
    if (isSeat(a) && b != null && isName(b)) {
      out.push({ seat: Number.parseInt(a, 10), memberName: b, rowIndex });
      i += 2;
      continue;
    }
    if (isName(a) && b != null && isSeat(b)) {
      out.push({ seat: Number.parseInt(b, 10), memberName: a, rowIndex });
      i += 2;
      continue;
    }
    i += 1;
  }
  return out;
}

function nonEmptyCells(row: unknown[]): string[] {
  return row.map(cellText).filter((v) => v.length > 0);
}

/**
 * Extract seat→name pairs from a sheet already converted to a 2D array
 * (row-major, as from XLSX.utils.sheet_to_json(..., { header: 1 })).
 */
export function parseSittingArrangementGrid(
  sheetRows: unknown[][]
): SittingArrangementPair[] {
  if (!sheetRows.length) return [];

  const pairs: SittingArrangementPair[] = [];
  const maxCol = sheetRows.reduce(
    (m, row) => Math.max(m, Array.isArray(row) ? row.length : 0),
    0
  );

  for (let r = 0; r < sheetRows.length; r++) {
    const row = sheetRows[r] ?? [];
    const values = nonEmptyCells(row);
    if (values.length === 0) continue;

    // Head-table pattern: a row of mostly seat numbers followed by a row of names
    // aligned on the same columns (common for LT seats 1–3).
    const seatish = values.filter(isSeat).length;
    const nameish = values.filter(isName).length;
    if (seatish >= 2 && nameish === 0 && r + 1 < sheetRows.length) {
      const next = sheetRows[r + 1] ?? [];
      for (let c = 0; c < maxCol; c++) {
        const seatVal = cellText(row[c]);
        const nameVal = cellText(next[c]);
        if (isSeat(seatVal) && isName(nameVal)) {
          pairs.push({
            seat: Number.parseInt(seatVal, 10),
            memberName: nameVal,
            rowIndex: r + 2, // 1-based data row of the name line
          });
        }
      }
      continue;
    }

    pairs.push(...extractPairsFromValues(values, r + 1));
  }

  // Last write wins on duplicate seat numbers (later rows override).
  const bySeat = new Map<number, SittingArrangementPair>();
  for (const p of pairs) {
    if (!Number.isInteger(p.seat) || p.seat < 1) continue;
    if (!p.memberName) continue;
    bySeat.set(p.seat, p);
  }

  return [...bySeat.values()].sort((a, b) => a.seat - b.seat);
}

/** True when the grid looks like a visual sitting chart rather than a table. */
export function looksLikeSittingArrangement(sheetRows: unknown[][]): boolean {
  if (sheetRows.length < 2) return false;
  const pairs = parseSittingArrangementGrid(sheetRows);
  return pairs.length >= 3;
}
