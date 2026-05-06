/**
 * Fix the three known typos in a SeatingArrangement Excel file in-place,
 * then re-parse with the same logic the API uses and validate every name
 * matches an active member fetched from the prod /api/ppt/members endpoint.
 *
 * Writes the corrected workbook to <input>.fixed.xlsx — does NOT POST anywhere.
 *
 * Usage:
 *   npx tsx scripts/fix-and-verify-seating-xlsx.ts "<input.xlsx>"
 */

import * as XLSX from "xlsx";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

interface SeatingEntry {
  seat: number;
  name: string;
}

// Typo → correct member name (must match `${firstName} ${lastName}` from DB).
const FIXES: Record<string, string> = {
  "Chintan Vora": "Chintan D Vora",
  "Ankus Dharikar": "Ankush Dharikar",
  "nandesh sampath": "Nandesh Sampat",
  // Pre-existing API normalizer bug: trim runs before dots->spaces, so "JINAL SHAH."
  // becomes "jinal shah " (trailing space) and never matches "Jinal Shah". Strip the dot.
  "JINAL SHAH.": "JINAL SHAH",
};

function parseSeatingExcel(buffer: Buffer): SeatingEntry[] {
  const wb = XLSX.read(buffer, { type: "buffer" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const data: (string | number | undefined)[][] = XLSX.utils.sheet_to_json(ws, { header: 1 });

  const seatMap: Record<number, string> = {};

  for (let r = 1; r < data.length; r++) {
    const row = data[r];
    if (!row || row.length === 0) continue;
    if (typeof row[1] === "string" && typeof row[2] === "number" && row[1] !== "VISITOR") seatMap[row[2]] = row[1].trim();
    if (typeof row[3] === "string" && typeof row[4] === "number" && row[3] !== "VISITOR") seatMap[row[4]] = row[3].trim();
    if (typeof row[6] === "number" && typeof row[7] === "string" && row[7] !== "VISITOR") seatMap[row[6]] = row[7].trim();
    if (typeof row[8] === "number" && typeof row[9] === "string" && row[9] !== "VISITOR") seatMap[row[8]] = row[9].trim();
  }
  for (let r = 1; r < data.length - 1; r++) {
    const row = data[r];
    const nextRow = data[r + 1];
    if (!row || !nextRow) continue;
    for (const col of [3, 5, 7]) {
      if (
        typeof row[col] === "number" &&
        typeof nextRow[col] === "string" &&
        nextRow[col] !== "VISITOR" &&
        !seatMap[row[col] as number]
      ) {
        seatMap[row[col] as number] = (nextRow[col] as string).trim();
      }
    }
  }
  return Object.entries(seatMap)
    .map(([seat, name]) => ({ seat: parseInt(seat), name }))
    .sort((a, b) => a.seat - b.seat);
}

function normalizeName(name: string): string {
  return name.trim().replace(/\./g, " ").replace(/\s+/g, " ").toLowerCase();
}

async function main() {
  const inputPath = process.argv[2];
  if (!inputPath) {
    console.error("Usage: npx tsx scripts/fix-and-verify-seating-xlsx.ts <input.xlsx>");
    process.exit(1);
  }
  const absIn = resolve(inputPath);
  const absOut = absIn.replace(/\.xlsx$/i, ".fixed.xlsx");

  console.log(`Reading: ${absIn}`);
  const buf = readFileSync(absIn);
  const wb = XLSX.read(buf, { type: "buffer", cellStyles: true });
  const sheetName = wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];

  // Walk every cell. If its trimmed string value matches a known typo,
  // replace it with the corrected name. Preserve the cell type/format.
  const range = XLSX.utils.decode_range(ws["!ref"]!);
  let touched = 0;
  for (let R = range.s.r; R <= range.e.r; R++) {
    for (let C = range.s.c; C <= range.e.c; C++) {
      const addr = XLSX.utils.encode_cell({ r: R, c: C });
      const cell = ws[addr];
      if (!cell || typeof cell.v !== "string") continue;
      const trimmed = cell.v.trim();
      if (FIXES[trimmed]) {
        const before = cell.v;
        cell.v = FIXES[trimmed];
        cell.w = FIXES[trimmed];
        console.log(`  fixed ${addr}: "${before}" -> "${cell.v}"`);
        touched++;
      }
    }
  }
  console.log(`Cells touched: ${touched} (expected 3)\n`);

  // Write the corrected workbook
  XLSX.writeFile(wb, absOut);
  console.log(`Wrote: ${absOut}\n`);

  // Re-parse to verify
  const corrected = readFileSync(absOut);
  const entries = parseSeatingExcel(corrected);
  console.log(`Re-parsed ${entries.length} seat entries from corrected file.\n`);

  // Fetch prod active members and validate all 84 match
  console.log(`Fetching prod active members...`);
  const res = await fetch("https://kronos.letsdoitsmartly.com/api/ppt/members", {
    // Self-signed cert tolerated
  } as RequestInit);
  if (!res.ok) {
    console.error(`Failed to fetch members: ${res.status}`);
    process.exit(2);
  }
  const { names } = (await res.json()) as { names: string[] };
  const memSet = new Map(names.map((n) => [normalizeName(n), n]));
  console.log(`Active members: ${names.length}\n`);

  const unmatched: SeatingEntry[] = [];
  for (const e of entries) {
    if (!memSet.has(normalizeName(e.name))) unmatched.push(e);
  }

  console.log(`-- Validation result --`);
  console.log(`  matched:   ${entries.length - unmatched.length}`);
  console.log(`  unmatched: ${unmatched.length}`);
  if (unmatched.length) {
    for (const u of unmatched) console.log(`    seat ${u.seat}: "${u.name}"`);
    process.exit(3);
  }
  console.log(`\nAll ${entries.length} seats resolve to active members. Safe to POST.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
