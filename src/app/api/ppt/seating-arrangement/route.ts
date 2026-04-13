import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import * as XLSX from "xlsx";

// Use the first chapter found — single-chapter deployment
async function getChapterId(): Promise<string> {
  const chapter = await prisma.chapter.findFirst({ where: { status: "ACTIVE" }, select: { id: true } });
  return chapter?.id ?? "default";
}

interface SeatingEntry {
  seat: number;
  name: string;
}

/** Parse the BNI seating arrangement Excel file.
 *
 *  Layout (U-shape table):
 *    Col B (idx 1): left-outer name    Col C (idx 2): left-outer seat#
 *    Col D (idx 3): left-inner name    Col E (idx 4): left-inner seat#
 *    Col G (idx 6): right-inner seat#  Col H (idx 7): right-inner name
 *    Col I (idx 8): right-outer seat#  Col J (idx 9): right-outer name
 *    Bottom rows: seat# and name in separate rows (cols 3/5/7).
 */
function parseSeatingExcel(buffer: Buffer): SeatingEntry[] {
  const wb = XLSX.read(buffer, { type: "buffer" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const data: (string | number | undefined)[][] = XLSX.utils.sheet_to_json(ws, { header: 1 });

  const seatMap: Record<number, string> = {};

  for (let r = 1; r < data.length; r++) {
    const row = data[r];
    if (!row || row.length === 0) continue;

    // Left outer: col 1 = name, col 2 = seat#
    if (typeof row[1] === "string" && typeof row[2] === "number" && row[1] !== "VISITOR") {
      seatMap[row[2]] = row[1].trim();
    }
    // Left inner: col 3 = name, col 4 = seat#
    if (typeof row[3] === "string" && typeof row[4] === "number" && row[3] !== "VISITOR") {
      seatMap[row[4]] = row[3].trim();
    }
    // Right inner: col 6 = seat#, col 7 = name
    if (typeof row[6] === "number" && typeof row[7] === "string" && row[7] !== "VISITOR") {
      seatMap[row[6]] = row[7].trim();
    }
    // Right outer: col 8 = seat#, col 9 = name
    if (typeof row[8] === "number" && typeof row[9] === "string" && row[9] !== "VISITOR") {
      seatMap[row[8]] = row[9].trim();
    }
  }

  // Handle bottom rows where seat# and name are in consecutive rows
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

// GET /api/ppt/seating-arrangement — return current seating order from DB
export async function GET() {
  try {
    const chapterId = await getChapterId();
    const rows = await prisma.seatingArrangement.findMany({
      where: { chapterId },
      orderBy: { seat: "asc" },
    });

    if (rows.length === 0) {
      return NextResponse.json({ entries: [], uploadedAt: null, totalSeats: 0 });
    }

    return NextResponse.json({
      entries: rows.map((r) => ({ seat: r.seat, name: r.memberName })),
      fileName: rows[0].fileName,
      uploadedAt: rows[0].uploadedAt.toISOString(),
      totalSeats: rows.length,
    });
  } catch (e) {
    return NextResponse.json({ entries: [], uploadedAt: null, error: String(e) });
  }
}

// POST /api/ppt/seating-arrangement — upload Excel, parse, and save to DB
export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File;

    if (!file) {
      return NextResponse.json({ error: "Excel file is required" }, { status: 400 });
    }

    const ext = file.name.split(".").pop()?.toLowerCase();
    if (!ext || !["xlsx", "xls"].includes(ext)) {
      return NextResponse.json({ error: "Only .xlsx or .xls files are accepted" }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    const entries = parseSeatingExcel(buffer);

    if (entries.length === 0) {
      return NextResponse.json({ error: "No seating data found in the file" }, { status: 400 });
    }

    const now = new Date();
    const chapterId = await getChapterId();

    // Delete old seating data and insert new in a transaction
    await prisma.$transaction([
      prisma.seatingArrangement.deleteMany({
        where: { chapterId },
      }),
      ...entries.map((entry) =>
        prisma.seatingArrangement.create({
          data: {
            chapterId,
            seat: entry.seat,
            memberName: entry.name,
            fileName: file.name,
            uploadedAt: now,
          },
        })
      ),
    ]);

    return NextResponse.json({
      entries,
      fileName: file.name,
      uploadedAt: now.toISOString(),
      totalSeats: entries.length,
    });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

// DELETE /api/ppt/seating-arrangement — remove seating order (revert to alphabetical)
export async function DELETE() {
  try {
    const chapterId = await getChapterId();
    await prisma.seatingArrangement.deleteMany({
      where: { chapterId },
    });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: true });
  }
}
