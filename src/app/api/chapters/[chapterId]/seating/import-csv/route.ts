import { NextRequest, NextResponse } from "next/server";
import Papa from "papaparse";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type RouteParams = { params: Promise<{ chapterId: string }> };

export type CsvImportRowError = { row: number; message: string };

type ParsedRow = { rowIndex: number; seat: number; memberName: string };

const HEADER_ALIASES_SEAT = ["seat", "seat_number", "seatnumber", "seat#"];
const HEADER_ALIASES_MEMBER = [
  "member_name",
  "member",
  "name",
  "membername",
  "full_name",
  "fullname",
];

/** Normalizes header text for alias matching (lowercase, trim, drop spaces) */
function normalizeHeader(h: string): string {
  return h.toLowerCase().trim().replace(/[\s_-]+/g, "_");
}

/** Build the canonical exact-match key for a member name (Title Case in DB). */
function memberKey(firstName: string, lastName: string): string {
  return `${firstName.trim()} ${lastName.trim()}`;
}

/**
 * Parses the uploaded CSV text and validates its shape.
 * Returns either a list of rows (success) or a list of errors (validation
 * failure — caller should NOT touch the database).
 */
function parseAndValidateCsv(
  text: string
): { rows: ParsedRow[]; errors: CsvImportRowError[] } {
  const result = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h: string) => normalizeHeader(h),
  });

  if (result.errors.length > 0) {
    return {
      rows: [],
      errors: result.errors.map((e) => ({
        row: typeof e.row === "number" ? e.row + 2 : 0, // +2 for 1-indexed + header
        message: e.message,
      })),
    };
  }

  const fields = (result.meta.fields ?? []) as string[];
  const seatField = fields.find((f) => HEADER_ALIASES_SEAT.includes(f));
  const memberField = fields.find((f) => HEADER_ALIASES_MEMBER.includes(f));

  if (!seatField || !memberField) {
    return {
      rows: [],
      errors: [
        {
          row: 1,
          message:
            "CSV must have a header row with columns 'seat' and 'member_name'.",
        },
      ],
    };
  }

  const rows: ParsedRow[] = [];
  const errors: CsvImportRowError[] = [];
  const seenSeats = new Set<number>();

  result.data.forEach((raw, idx) => {
    const rowNumber = idx + 2; // +2 = 1-indexed data row after header
    const seatRaw = (raw[seatField] ?? "").trim();
    const memberName = (raw[memberField] ?? "").trim();

    if (!seatRaw && !memberName) {
      // Treat fully blank row as soft skip (already filtered by skipEmptyLines, but be defensive)
      return;
    }

    const seat = Number.parseInt(seatRaw, 10);
    if (!Number.isInteger(seat) || seat < 1) {
      errors.push({
        row: rowNumber,
        message: `Seat "${seatRaw}" is not a positive integer.`,
      });
      return;
    }

    if (seenSeats.has(seat)) {
      errors.push({
        row: rowNumber,
        message: `Duplicate seat ${seat}.`,
      });
      return;
    }
    seenSeats.add(seat);

    if (!memberName) {
      errors.push({
        row: rowNumber,
        message: `Seat ${seat} is missing a member_name.`,
      });
      return;
    }

    rows.push({ rowIndex: rowNumber, seat, memberName });
  });

  return { rows, errors };
}

/**
 * POST /api/chapters/:chapterId/seating/import-csv
 *
 * Body: { csv: string }            // raw CSV text, or
 *       { csvUrl: string }         // (not yet supported)
 *
 * Behaviour: parse → exact-match each member name to an ACTIVE chapter member
 * → if any error, return 400 with errors[] and DO NOT WRITE.
 * On success, REPLACES the existing DRAFT (deletes & recreates) or creates a
 * fresh DRAFT. PUBLISHED orders are NEVER touched.
 *
 * Returns 201 with the resulting DRAFT order. Each row populates a single
 * seat as PERSON_LOCKED (CSV import = explicit user intent).
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
      return NextResponse.json(
        { error: "This chapter does not have the ppt plan." },
        { status: 403 }
      );
    }

    if (
      session.user.role !== "SUPER_ADMIN" &&
      session.user.chapterId !== chapterId
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
    });

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    // Parse body
    let csvText: string;
    try {
      const body = await request.json();
      if (typeof body?.csv !== "string" || body.csv.trim() === "") {
        return NextResponse.json(
          {
            error: "Request must include a non-empty `csv` field with CSV text.",
          },
          { status: 400 }
        );
      }
      csvText = body.csv;
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON body." },
        { status: 400 }
      );
    }

    // Validate CSV shape
    const { rows, errors: parseErrors } = parseAndValidateCsv(csvText);
    if (parseErrors.length > 0) {
      return NextResponse.json(
        { error: "CSV validation failed", errors: parseErrors },
        { status: 400 }
      );
    }
    if (rows.length === 0) {
      return NextResponse.json(
        {
          error: "CSV contained no data rows.",
          errors: [{ row: 1, message: "CSV has no data rows." }] as CsvImportRowError[],
        },
        { status: 400 }
      );
    }

    // Layout — for seat-range validation
    const layoutRow = await prisma.seatingLayoutDefaults.findUnique({
      where: { chapterId },
    });
    const layout = layoutRow ?? {
      ltSeats: 3,
      innerPerSide: 26,
      middlePerSide: 0,
      outerPerSide: 27,
    };
    const totalSeats =
      layout.ltSeats +
      2 * layout.innerPerSide +
      2 * layout.middlePerSide +
      2 * layout.outerPerSide;

    const rangeErrors: CsvImportRowError[] = [];
    for (const r of rows) {
      if (r.seat > totalSeats) {
        rangeErrors.push({
          row: r.rowIndex,
          message: `Seat ${r.seat} is outside the layout (max ${totalSeats}).`,
        });
      }
    }
    if (rangeErrors.length > 0) {
      return NextResponse.json(
        { error: "CSV validation failed", errors: rangeErrors },
        { status: 400 }
      );
    }

    // Resolve member names → IDs (exact match against ACTIVE members)
    const activeMembers = await prisma.member.findMany({
      where: { chapterId, status: "ACTIVE" },
      select: { id: true, firstName: true, lastName: true },
    });
    const memberByKey = new Map<string, string>();
    for (const m of activeMembers) {
      memberByKey.set(memberKey(m.firstName, m.lastName), m.id);
    }

    type ResolvedRow = ParsedRow & { memberId: string };
    const resolved: ResolvedRow[] = [];
    const resolutionErrors: CsvImportRowError[] = [];
    for (const r of rows) {
      const memberId = memberByKey.get(r.memberName);
      if (!memberId) {
        resolutionErrors.push({
          row: r.rowIndex,
          message: `No active member matches "${r.memberName}".`,
        });
        continue;
      }
      resolved.push({ ...r, memberId });
    }
    if (resolutionErrors.length > 0) {
      return NextResponse.json(
        { error: "CSV validation failed", errors: resolutionErrors },
        { status: 400 }
      );
    }

    // Reject members assigned to multiple seats — would create a unique conflict downstream
    const memberToRows = new Map<string, number[]>();
    for (const r of resolved) {
      const list = memberToRows.get(r.memberId) ?? [];
      list.push(r.rowIndex);
      memberToRows.set(r.memberId, list);
    }
    const dupErrors: CsvImportRowError[] = [];
    for (const [, rowIdxs] of memberToRows) {
      if (rowIdxs.length > 1) {
        for (const idx of rowIdxs.slice(1)) {
          dupErrors.push({
            row: idx,
            message: "Member is assigned to multiple seats.",
          });
        }
      }
    }
    if (dupErrors.length > 0) {
      return NextResponse.json(
        { error: "CSV validation failed", errors: dupErrors },
        { status: 400 }
      );
    }

    // Find the existing DRAFT (if any) — REPLACE its contents.
    // PUBLISHED orders are never touched.
    const existingDraft = await prisma.seatingOrder.findFirst({
      where: { chapterId, status: "DRAFT" },
      orderBy: { createdAt: "desc" },
    });

    const created = await prisma.$transaction(async (tx) => {
      let orderId: string;
      if (existingDraft) {
        // PUBLISHED guard for safety (can't happen via the findFirst above, but
        // double-check in case of a race)
        if (existingDraft.status !== "DRAFT") {
          throw new Error("PUBLISHED_GUARD_VIOLATION");
        }
        await tx.seatingAssignment.deleteMany({ where: { orderId: existingDraft.id } });
        orderId = existingDraft.id;
      } else {
        const newOrder = await tx.seatingOrder.create({
          data: { chapterId, status: "DRAFT" },
        });
        orderId = newOrder.id;
      }

      await tx.seatingAssignment.createMany({
        data: resolved.map((r) => ({
          orderId,
          seatNumber: r.seat,
          assignmentType: "PERSON_LOCKED",
          memberId: r.memberId,
          roleDefinitionId: null,
          isVisitorAnchor: false,
        })),
      });

      return tx.seatingOrder.findUnique({
        where: { id: orderId },
        include: {
          assignments: {
            orderBy: { seatNumber: "asc" },
            include: {
              member: { select: { id: true, firstName: true, lastName: true } },
              roleDefinition: { select: { id: true, name: true, slug: true } },
            },
          },
        },
      });
    });

    return NextResponse.json(
      { data: created, imported: resolved.length },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof Error && error.message === "PUBLISHED_GUARD_VIOLATION") {
      return NextResponse.json(
        { error: "Cannot modify a published order" },
        { status: 403 }
      );
    }
    console.error("Error importing seating CSV:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
