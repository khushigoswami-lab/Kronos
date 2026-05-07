/**
 * Preview a SeatingArrangement replacement from an Excel file.
 *
 * Reuses the parse logic from src/app/api/ppt/seating-arrangement/route.ts.
 * Read-only: prints parsed entries, name-match status against active Members,
 * and a diff vs current SeatingArrangement rows. Does NOT write.
 *
 * Usage:
 *   npx tsx scripts/preview-seating-update.ts "<path-to-xlsx>"
 */

import * as XLSX from "xlsx";
import { PrismaClient } from "@prisma/client";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

interface SeatingEntry {
  seat: number;
  name: string;
}

function parseSeatingExcel(buffer: Buffer): SeatingEntry[] {
  const wb = XLSX.read(buffer, { type: "buffer" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const data: (string | number | undefined)[][] = XLSX.utils.sheet_to_json(ws, { header: 1 });

  const seatMap: Record<number, string> = {};

  for (let r = 1; r < data.length; r++) {
    const row = data[r];
    if (!row || row.length === 0) continue;

    if (typeof row[1] === "string" && typeof row[2] === "number" && row[1] !== "VISITOR") {
      seatMap[row[2]] = row[1].trim();
    }
    if (typeof row[3] === "string" && typeof row[4] === "number" && row[3] !== "VISITOR") {
      seatMap[row[4]] = row[3].trim();
    }
    if (typeof row[6] === "number" && typeof row[7] === "string" && row[7] !== "VISITOR") {
      seatMap[row[6]] = row[7].trim();
    }
    if (typeof row[8] === "number" && typeof row[9] === "string" && row[9] !== "VISITOR") {
      seatMap[row[8]] = row[9].trim();
    }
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

// Same normalizer used by the PPT pipeline matcher.
function normalizeName(s: string): string {
  return s.replace(/\./g, " ").replace(/\s+/g, " ").trim().toLowerCase();
}

async function main() {
  const filePath = process.argv[2];
  if (!filePath) {
    console.error("Usage: npx tsx scripts/preview-seating-update.ts <path-to-xlsx>");
    process.exit(1);
  }
  const abs = resolve(filePath);
  console.log(`Reading: ${abs}\n`);

  const buf = readFileSync(abs);
  const entries = parseSeatingExcel(buf);
  console.log(`Parsed ${entries.length} seat entries from Excel.\n`);

  console.log(`-- Full parsed seating order --`);
  for (const e of entries) console.log(`  ${String(e.seat).padStart(2, " ")}: ${e.name}`);
  console.log();

  const prisma = new PrismaClient();

  let chapter;
  try {
    chapter = await prisma.chapter.findFirst({ where: { status: "ACTIVE" }, select: { id: true, name: true } });
  } catch (err) {
    console.log(`(DB unreachable — skipping member validation and diff. Parsing complete.)`);
    console.log(`Reason: ${(err as Error).message.split("\n")[0]}`);
    await prisma.$disconnect().catch(() => {});
    return;
  }
  if (!chapter) {
    console.error("No ACTIVE chapter found — aborting.");
    process.exit(2);
  }
  console.log(`Chapter: ${chapter.name} (${chapter.id})\n`);

  const members = await prisma.member.findMany({
    where: { chapterId: chapter.id, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true },
  });
  console.log(`Active members in DB: ${members.length}\n`);

  const memberIndex = new Map<string, { id: string; fullName: string }[]>();
  for (const m of members) {
    const fullName = `${m.firstName} ${m.lastName}`.trim();
    const key = normalizeName(fullName);
    const arr = memberIndex.get(key) ?? [];
    arr.push({ id: m.id, fullName });
    memberIndex.set(key, arr);
  }

  const matched: { seat: number; name: string; member: string }[] = [];
  const unmatched: { seat: number; name: string }[] = [];
  const ambiguous: { seat: number; name: string; candidates: string[] }[] = [];
  for (const e of entries) {
    const key = normalizeName(e.name);
    const hits = memberIndex.get(key) ?? [];
    if (hits.length === 0) unmatched.push(e);
    else if (hits.length > 1) ambiguous.push({ ...e, candidates: hits.map((h) => h.fullName) });
    else matched.push({ seat: e.seat, name: e.name, member: hits[0].fullName });
  }

  console.log(`-- Match summary --`);
  console.log(`  matched:   ${matched.length}`);
  console.log(`  unmatched: ${unmatched.length}`);
  console.log(`  ambiguous: ${ambiguous.length}\n`);

  if (unmatched.length) {
    console.log(`Unmatched (will appear as orphan rows; PPT pipeline will skip them):`);
    for (const u of unmatched) console.log(`  seat ${u.seat}: "${u.name}"`);
    console.log();
  }
  if (ambiguous.length) {
    console.log(`Ambiguous (multiple active members normalize to same name):`);
    for (const a of ambiguous) console.log(`  seat ${a.seat}: "${a.name}" -> ${a.candidates.join(" | ")}`);
    console.log();
  }

  const current = await prisma.seatingArrangement.findMany({
    where: { chapterId: chapter.id },
    orderBy: { seat: "asc" },
  });
  console.log(`-- Diff vs current SeatingArrangement (${current.length} rows) --`);
  const currentMap = new Map(current.map((r) => [r.seat, r.memberName]));
  const newMap = new Map(entries.map((e) => [e.seat, e.name]));

  let changes = 0;
  const allSeats = new Set([...currentMap.keys(), ...newMap.keys()]);
  for (const seat of [...allSeats].sort((a, b) => a - b)) {
    const cur = currentMap.get(seat);
    const next = newMap.get(seat);
    if (cur === next) continue;
    changes++;
    if (cur === undefined) console.log(`  + seat ${seat}: "${next}"`);
    else if (next === undefined) console.log(`  - seat ${seat}: "${cur}"`);
    else console.log(`  ~ seat ${seat}: "${cur}" -> "${next}"`);
  }
  if (changes === 0) console.log("  (no changes — file matches current DB)");
  console.log();

  console.log(`-- Full parsed seating order (what would be written) --`);
  for (const e of entries) console.log(`  ${String(e.seat).padStart(2, " ")}: ${e.name}`);

  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
