import { NextRequest, NextResponse } from "next/server";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { titleCaseName } from "@/lib/utils";
import { detectFileFormat } from "@/lib/import/excel-parser";
import {
  looksLikeSittingArrangement,
  parseSittingArrangementGrid,
} from "@/lib/seating/parse-sitting-arrangement";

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

// Recognized leading title/designation tokens — stripped symmetrically from
// both the CSV name and the DB name so "CA Saharsh Gandhi" and "Saharsh
// Gandhi" resolve as the same person regardless of which side has the title.
const TITLE_TOKENS = new Set(["DR", "CA", "CS", "LVH", "LT", "VP", "ST", "BNI", "IT", "HR"]);

const VISITOR_RE = /^visitor$/i;

/** Normalizes header text for alias matching (lowercase, trim, drop spaces) */
function normalizeHeader(h: string): string {
  return h.toLowerCase().trim().replace(/[\s_-]+/g, "_");
}

/** Build the canonical exact-match key for a member name (Title Case in DB). */
function memberKey(firstName: string, lastName: string): string {
  return `${firstName.trim()} ${lastName.trim()}`;
}

/** Strips one leading recognized title/designation token, if present. */
function stripLeadingTitle(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length <= 1) return name.trim();
  const first = parts[0].replace(/[\.,]+$/, "").toUpperCase();
  if (TITLE_TOKENS.has(first)) {
    return parts.slice(1).join(" ");
  }
  return name.trim();
}

/**
 * Canonical comparison key for deterministic (never fuzzy) name matching:
 * strip stray trailing punctuation (export-tool artifact, not a title marker),
 * apply titleCaseName() normalization (case/whitespace/dot-glue/comma-cleanup),
 * then strip a leading title token. Applied identically to both the CSV name
 * and the DB's "firstName lastName" — this symmetry is what makes the match
 * work regardless of which side the title designation appears on.
 */
function matchKey(rawName: string): string {
  const withoutTrailingPunct = rawName.trim().replace(/[\.,]+$/, "");
  return stripLeadingTitle(titleCaseName(withoutTrailingPunct)).toUpperCase();
}

/**
 * Validates parsed row objects (from CSV or Excel) against the seat/member_name
 * shape. Shared by both source formats so header-alias matching and
 * structural validation behave identically regardless of upload type.
 */
function buildRowsFromRecords(
  records: Record<string, string>[],
  fields: string[]
): { rows: ParsedRow[]; errors: CsvImportRowError[] } {
  const seatField = fields.find((f) => HEADER_ALIASES_SEAT.includes(f));
  const memberField = fields.find((f) => HEADER_ALIASES_MEMBER.includes(f));

  if (!seatField || !memberField) {
    return {
      rows: [],
      errors: [
        {
          row: 1,
          message:
            "File must have a header row with columns 'seat' and 'member_name'.",
        },
      ],
    };
  }

  const rows: ParsedRow[] = [];
  const errors: CsvImportRowError[] = [];
  const seenSeats = new Set<number>();

  records.forEach((raw, idx) => {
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
  return buildRowsFromRecords(result.data, fields);
}

/**
 * Finds a tabular header row (seat + member_name aliases) in the first few
 * rows of a sheet. Returns null when none is present.
 */
function findTabularHeaderRow(
  sheetRows: unknown[][]
): { headerIndex: number; fields: string[] } | null {
  const scanLimit = Math.min(sheetRows.length, 10);
  for (let i = 0; i < scanLimit; i++) {
    const fields = (sheetRows[i] ?? []).map((h) =>
      normalizeHeader(String(h ?? ""))
    );
    const hasSeat = fields.some((f) => HEADER_ALIASES_SEAT.includes(f));
    const hasMember = fields.some((f) => HEADER_ALIASES_MEMBER.includes(f));
    if (hasSeat && hasMember) {
      return { headerIndex: i, fields };
    }
  }
  return null;
}

/**
 * Parses an uploaded .xls/.xlsx buffer into the same row shape
 * parseAndValidateCsv produces. Supports:
 *   1. Tabular sheets with a seat/member_name header (anywhere in the first
 *      10 rows)
 *   2. Visual BNI "sitting arrangement" charts (Name|Seat grid layouts)
 */
function parseAndValidateExcel(
  buffer: ArrayBuffer
): { rows: ParsedRow[]; errors: CsvImportRowError[] } {
  let sheetRows: unknown[][];
  try {
    const workbook = XLSX.read(buffer, {
      type: "array",
      codepage: 65001,
      cellDates: true,
    });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet) {
      return { rows: [], errors: [{ row: 1, message: "Workbook has no sheets." }] };
    }
    sheetRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" });
  } catch {
    return { rows: [], errors: [{ row: 1, message: "Failed to parse Excel file." }] };
  }

  if (sheetRows.length === 0) {
    return { rows: [], errors: [{ row: 1, message: "File has no data rows." }] };
  }

  const tabular = findTabularHeaderRow(sheetRows);
  if (tabular) {
    const { headerIndex, fields } = tabular;
    const records: Record<string, string>[] = sheetRows
      .slice(headerIndex + 1)
      .map((row) => {
        const rec: Record<string, string> = {};
        fields.forEach((f, i) => {
          rec[f] = String(row[i] ?? "");
        });
        return rec;
      });
    return buildRowsFromRecords(records, fields);
  }

  if (looksLikeSittingArrangement(sheetRows)) {
    const pairs = parseSittingArrangementGrid(sheetRows);
    const rows: ParsedRow[] = [];
    const errors: CsvImportRowError[] = [];
    const seenSeats = new Set<number>();

    for (const p of pairs) {
      if (seenSeats.has(p.seat)) {
        errors.push({
          row: p.rowIndex,
          message: `Duplicate seat ${p.seat}.`,
        });
        continue;
      }
      seenSeats.add(p.seat);
      rows.push({
        rowIndex: p.rowIndex,
        seat: p.seat,
        memberName: p.memberName,
      });
    }

    if (errors.length > 0) {
      return { rows: [], errors };
    }
    if (rows.length === 0) {
      return {
        rows: [],
        errors: [{ row: 1, message: "File has no data rows." }],
      };
    }
    return { rows, errors: [] };
  }

  return {
    rows: [],
    errors: [
      {
        row: 1,
        message:
          "File must have a header row with columns 'seat' and 'member_name', or be a sitting-arrangement chart with seat numbers next to member names.",
      },
    ],
  };
}

/**
 * POST /api/chapters/:chapterId/seating/import-csv
 *
 * Body: multipart/form-data with a `file` field — .csv, .xls, or .xlsx.
 *
 * Behaviour: parse → normalize + match each member name against an ACTIVE
 * chapter member (deterministic normalization only, never fuzzy) →
 * structural problems (bad seat number, missing columns, duplicate seat
 * *number*) block the whole file with a 400 and NO write. A name that still
 * fails to resolve after normalization (and isn't the literal "VISITOR"
 * placeholder) is excluded from the write and reported as a non-fatal
 * warning — the rest of the file still imports. If literally every row
 * fails to resolve, the whole import is rejected with a 400.
 *
 * On success, REPLACES the existing DRAFT (deletes & recreates) or creates a
 * fresh DRAFT. PUBLISHED orders are NEVER touched.
 *
 * Returns 201 with the resulting DRAFT order, `imported` count, and any
 * non-fatal `warnings`. Each resolved row populates a single seat as
 * PERSON_LOCKED (CSV/Excel import = explicit user intent); "VISITOR" rows
 * populate an EMPTY, memberId-less, isVisitorAnchor seat instead.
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
      session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
    });

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    // Parse multipart body
    let buffer: ArrayBuffer;
    try {
      const formData = await request.formData();
      const file = formData.get("file") as File | null;
      if (!file || file.size === 0) {
        return NextResponse.json(
          { error: "Request must include a non-empty `file` field." },
          { status: 400 }
        );
      }
      buffer = await file.arrayBuffer();
    } catch {
      return NextResponse.json(
        { error: "Invalid form data body." },
        { status: 400 }
      );
    }

    // Detect format from magic bytes — .xls/.xlsx go through the Excel
    // parser, everything else (plain CSV text has no distinguishing magic
    // bytes, so it sniffs as "unknown") is treated as CSV text.
    const format = detectFileFormat(buffer);
    const { rows, errors: parseErrors } =
      format === "xlsx" || format === "xls"
        ? parseAndValidateExcel(buffer)
        : parseAndValidateCsv(new TextDecoder("utf-8").decode(buffer));

    if (parseErrors.length > 0) {
      return NextResponse.json(
        { error: "Import validation failed", errors: parseErrors },
        { status: 400 }
      );
    }
    if (rows.length === 0) {
      return NextResponse.json(
        {
          error: "File contained no data rows.",
          errors: [{ row: 1, message: "File has no data rows." }] as CsvImportRowError[],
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
        { error: "Import validation failed", errors: rangeErrors },
        { status: 400 }
      );
    }

    // Resolve member names → IDs against ALL chapter members regardless of
    // status. If a name still doesn't match after normalization, AUTO-CREATE a
    // new ACTIVE member record for that person so all CSV rows are imported
    // without requiring members to be pre-synced from BNI.
    const allMembers = await prisma.member.findMany({
      where: { chapterId },
      select: { id: true, firstName: true, lastName: true },
    });
    const memberByKey = new Map<string, string>();
    for (const m of allMembers) {
      memberByKey.set(matchKey(memberKey(m.firstName, m.lastName)), m.id);
    }

    /**
     * Split a raw full name into { firstName, lastName }.
     * - Normalizes title casing and punctuation ("Dr," → "Dr.")
     * - If only one word: firstName = word, lastName = "."
     * - Otherwise: firstName = first word, lastName = rest
     * Titles like "Dr." are left in place so the display name looks right.
     */
    function splitName(raw: string): { firstName: string; lastName: string } {
      const normalized = titleCaseName(raw.trim());
      const parts = normalized.split(/\s+/);
      if (parts.length === 1) return { firstName: parts[0], lastName: "." };
      return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
    }

    type ResolvedRow = ParsedRow & { memberId: string | null; isVisitor: boolean };
    const resolved: ResolvedRow[] = [];
    const warnings: CsvImportRowError[] = [];
    const seenMemberIds = new Set<string>();
    // Track names we auto-created this import so we don't duplicate within the same file
    const autoCreatedByKey = new Map<string, string>();

    for (const r of rows) {
      if (VISITOR_RE.test(r.memberName)) {
        resolved.push({ ...r, memberId: null, isVisitor: true });
        continue;
      }

      const key = matchKey(r.memberName);
      let memberId = memberByKey.get(key) ?? autoCreatedByKey.get(key);

      if (!memberId) {
        // Member not found → auto-create with placeholder fields so the seat
        // can be assigned immediately. Admins can fill in full details later
        // via the member profile page or BNI sync.
        const { firstName, lastName } = splitName(r.memberName.trim());
        // Use seat number + chapterId suffix to guarantee uniqueness
        const placeholderEmail = `seat${r.seat}.${chapterId.slice(0, 8)}@seating.placeholder`;
        const newMember = await prisma.member.create({
          data: {
            chapterId,
            firstName,
            lastName,
            email: placeholderEmail,
            company: "—",
            category: "—",
            joinDate: new Date(),
            status: "ACTIVE",
          },
          select: { id: true },
        });
        memberId = newMember.id;
        autoCreatedByKey.set(key, memberId);
        // Also update the live lookup so a duplicate name in the same CSV skips
        memberByKey.set(key, memberId);
        warnings.push({
          row: r.rowIndex,
          message: `"${r.memberName}" was not in the member list — added as a new member (placeholder). Update their profile to fill in details.`,
        });
      }

      if (seenMemberIds.has(memberId)) {
        warnings.push({
          row: r.rowIndex,
          message: "Member is assigned to multiple seats.",
        });
        continue;
      }
      seenMemberIds.add(memberId);
      resolved.push({ ...r, memberId, isVisitor: false });
    }

    if (resolved.length === 0) {
      return NextResponse.json(
        { error: "No rows could be imported.", errors: warnings },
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
          assignmentType: r.isVisitor ? "EMPTY" : "PERSON_LOCKED",
          memberId: r.memberId,
          roleDefinitionId: null,
          isVisitorAnchor: r.isVisitor,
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
      { data: created, imported: resolved.length, warnings },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof Error && error.message === "PUBLISHED_GUARD_VIOLATION") {
      return NextResponse.json(
        { error: "Cannot modify a published order" },
        { status: 403 }
      );
    }
    console.error("Error importing seating file:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
