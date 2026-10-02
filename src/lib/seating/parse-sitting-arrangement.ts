/** Parse visual seating charts without losing physical positions or source cells. */
export type SittingArrangementPair = {
  seat: number;
  memberName: string;
  rowIndex: number;
  source: { seatCell: string; nameCell: string };
};

export type SittingArrangementIssue = { row: number; message: string; source: SittingArrangementPair["source"] };

function text(value: unknown): string { return String(value ?? "").trim(); }
function isSeat(value: string): boolean { return /^\d{1,4}$/.test(value); }
function isSeatLike(value: string): boolean { return /^[+-]?\d/.test(value); }
function isName(value: string): boolean {
  return !!value && !isSeatLike(value) && !/sitting arrangement|^LT\d+/i.test(value)
    && !/^(?:title|legend|notes?|seats?|seat[_ ]number|member[_ ]name|names?)\s*:?$/i.test(value);
}
function isMemberName(value: string): boolean {
  return isName(value) && !/^(?:visitor|vacant\s+category)$/i.test(value);
}
function cell(column: number, row: number): string {
  let letters = "";
  for (let n = column + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    letters = String.fromCharCode(65 + (n - 1) % 26) + letters;
  }
  return `${letters}${row + 1}`;
}

/** Includes numbered blank/label positions so the preview can explain exclusions. */
export function parseSittingArrangementGridResult(sheetRows: unknown[][]): {
  rows: SittingArrangementPair[]; issues: SittingArrangementIssue[];
} {
  const rows = sheetRows.map((row) => (Array.isArray(row) ? row : []).map(text));
  const maxCol = Math.max(0, ...rows.map((row) => row.length));
  const result: SittingArrangementPair[] = [];
  const issues: SittingArrangementIssue[] = [];
  const usedCells = new Set<string>();
  const pairedNames = new Set<string>();
  const observedTracks = new Map<number, number>();
  const headRows = new Set<number>();
  const headNameRows = new Map<number, { seatRow: number; offset: number }>();
  const report = (seatRow: number, seatCol: number, nameRow: number, nameCol: number) => {
    const memberName = rows[nameRow]?.[nameCol] ?? "";
    const nameCell = cell(nameCol, nameRow);
    if (!isMemberName(memberName) || pairedNames.has(nameCell)) return;
    pairedNames.add(nameCell);
    const seatCell = cell(Math.max(0, seatCol), seatRow);
    const seatValue = rows[seatRow]?.[seatCol] ?? "";
    issues.push({ row: nameRow + 1, source: { seatCell, nameCell },
      message: `"${memberName}" at ${nameCell} has no valid seat; ${seatCell} contains ${seatValue ? `"${seatValue}"` : "a blank"}. Correct the workbook and preview again.` });
  };
  const add = (seatRow: number, seatCol: number, nameRow: number, nameCol: number) => {
    const seatText = rows[seatRow]?.[seatCol] ?? "";
    const memberName = rows[nameRow]?.[nameCol] ?? "";
    const seatCell = cell(seatCol, seatRow);
    const nameCell = cell(nameCol, nameRow);
    if (!isSeat(seatText) || Number(seatText) < 1) { report(seatRow, seatCol, nameRow, nameCol); return; }
    if (usedCells.has(seatCell)) {
      if (isMemberName(memberName) && !pairedNames.has(nameCell)) report(seatRow, seatCol, nameRow, nameCol);
      return;
    }
    if (memberName && !isName(memberName)) return;
    usedCells.add(seatCell);
    if (memberName) pairedNames.add(nameCell);
    if (isMemberName(memberName) && seatRow === nameRow) observedTracks.set(nameCol, seatCol);
    result.push({ seat: Number(seatText), memberName, rowIndex: nameRow + 1,
      source: { seatCell, nameCell: cell(nameCol, nameRow) } });
  };

  // Head tables use either the same column or one column to the right for names.
  rows.forEach((row, r) => {
    if (row.filter(isSeatLike).length < 2 || row.some(isName) || !rows[r + 1]?.some(isName)) return;
    const aligned = row.reduce((count, value, c) => count + Number(isSeatLike(value) && isName(rows[r + 1]?.[c] ?? "")), 0);
    const shifted = row.reduce((count, value, c) => count + Number(isSeatLike(value) && isName(rows[r + 1]?.[c + 1] ?? "")), 0);
    const offset = shifted > aligned ? 1 : 0;
    row.forEach((value, c) => { if (isSeatLike(value)) add(r, c, r + 1, c + offset); });
    headRows.add(r); headRows.add(r + 1);
    headNameRows.set(r + 1, { seatRow: r, offset });
  });

  const columnTypes = Array.from({ length: maxCol }, (_, c) => {
    let seats = 0, names = 0;
    rows.forEach((row, r) => {
      if (headRows.has(r)) return;
      if (isSeat(row[c] ?? "")) seats++;
      else if (isName(row[c] ?? "")) names++;
    });
    return seats > names && seats >= 2 ? "SEAT" : names > seats && names >= 2 ? "NAME" : "OTHER";
  });
  const tracks: { seatCol: number; nameCol: number }[] = [];
  for (let c = 0; c < maxCol - 1; c++) {
    if (columnTypes[c] === "NAME" && columnTypes[c + 1] === "SEAT") {
      tracks.push({ nameCol: c, seatCol: c + 1 }); c++;
    } else if (columnTypes[c] === "SEAT" && columnTypes[c + 1] === "NAME") {
      tracks.push({ seatCol: c, nameCol: c + 1 }); c++;
    }
  }
  rows.forEach((row, r) => {
    if (headRows.has(r)) return;
    if (tracks.length >= 2) {
      // Names that use the neighbouring spare seat take precedence over blanks.
      tracks.forEach(({ seatCol, nameCol }) => {
        if (!isName(row[nameCol] ?? "")) return;
        if (isSeat(row[seatCol] ?? "")) add(r, seatCol, r, nameCol);
        else if (!isMemberName(row[nameCol] ?? "")) for (const adjacent of [nameCol - 1, nameCol + 1]) {
          if (isSeat(row[adjacent] ?? "")) { add(r, adjacent, r, nameCol); break; }
        }
      });
      tracks.forEach(({ seatCol, nameCol }) => add(r, seatCol, r, nameCol));
    } else {
      for (let c = 0; c < row.length; c++) {
        const value = row[c], next = row[c + 1] ?? "";
        if (isName(value) && isSeat(next)) { add(r, c + 1, r, c); c++; }
        else if (isSeat(value) && (isName(next) || !next)) { add(r, c, r, c + 1); c++; }
      }
    }
  });
  // Account for every candidate name in chart rows, including cells which did
  // not satisfy any successful pair pattern. Labels and metadata are ignored.
  const numberedRows = rows.flatMap((row, r) => row.some(isSeatLike) ? [r] : []);
  const firstNumberedRow = numberedRows[0] ?? rows.length;
  const lastNumberedRow = numberedRows.at(-1) ?? -1;
  rows.forEach((row, r) => row.forEach((value, c) => {
    if (!isMemberName(value) || pairedNames.has(cell(c, r))) return;
    const head = headNameRows.get(r);
    if (head) { report(head.seatRow, c - head.offset, r, c); return; }
    const seatCol = tracks.find((item) => item.nameCol === c)?.seatCol ?? observedTracks.get(c);
    if ((r >= firstNumberedRow && r <= lastNumberedRow) || seatCol !== undefined) {
      report(r, seatCol ?? c + 1, r, c);
    }
  }));
  return { rows: result.sort((a, b) => a.seat - b.seat || a.rowIndex - b.rowIndex), issues };
}

/** Existing array consumers receive valid positioned rows; imports use diagnostics. */
export function parseSittingArrangementGridRows(sheetRows: unknown[][]): SittingArrangementPair[] {
  return parseSittingArrangementGridResult(sheetRows).rows;
}

export function parseSittingArrangementGrid(sheetRows: unknown[][]): SittingArrangementPair[] {
  return parseSittingArrangementGridRows(sheetRows).filter(({ memberName }) => {
    const name = memberName.trim().replace(/\s+/g, " ").toLowerCase();
    return !!name && name !== "visitor" && name !== "vacant category";
  });
}

export function looksLikeSittingArrangement(sheetRows: unknown[][]): boolean {
  return sheetRows.length >= 2 && parseSittingArrangementGridRows(sheetRows).length >= 3;
}
