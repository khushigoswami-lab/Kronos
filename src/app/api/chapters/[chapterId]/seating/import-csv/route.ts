import { NextRequest, NextResponse } from "next/server";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { userMayEditSeating } from "@/lib/seating/seating-access";
import { prisma } from "@/lib/prisma";
import { detectFileFormat } from "@/lib/import/excel-parser";
import { isSeatingMember } from "@/lib/seating/member-eligibility";
import { parseSittingArrangementGridResult, type SittingArrangementPair } from "@/lib/seating/parse-sitting-arrangement";
import { reconcileSeatingImport, type ImportIssue, type ImportResolutions } from "@/lib/seating/import-reconciliation";
import { createDraftAssignments, replaceDraftAssignments, SeatingError } from "@/lib/seating/draft-store";

type RouteParams = { params: Promise<{ chapterId: string }> };
const seatHeaders = ["seat", "seat_number", "seatnumber", "seat#"];
const memberHeaders = ["member_name", "member", "name", "membername", "full_name", "fullname"];
const header = (value: unknown) => String(value ?? "").trim().toLowerCase().replace(/[\s_-]+/g, "_");
const resolutionsSchema = z.record(z.string(), z.object({ memberId: z.string().min(1).nullable(), exclude: z.literal(true).optional() }).strict());
const guardSchema = z.object({ orderId: z.string().min(1).nullable(), expectedUpdatedAt: z.string().min(1).nullable() }).strict();
function readJson(form: FormData, name: string): unknown {
  const value = form.get(name);
  if (value === null) return undefined;
  if (typeof value !== "string") throw new SeatingError(400, `Invalid ${name} field.`);
  try { return JSON.parse(value); } catch { throw new SeatingError(400, `Invalid ${name} JSON.`); }
}
function cell(column: number, row: number): string {
  return XLSX.utils.encode_cell({ c: column, r: row });
}
function parseFile(buffer: ArrayBuffer): { rows: SittingArrangementPair[]; issues: ImportIssue[] } {
  const format = detectFileFormat(buffer);
  let grid: unknown[][];
  const issues: ImportIssue[] = [];
  if (format === "xlsx" || format === "xls") {
    try {
      const workbook = XLSX.read(buffer, { type: "array", codepage: 65001 });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!sheet) return { rows: [], issues: [{ row: 1, message: "Workbook has no sheets." }] };
      grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" });
    } catch { return { rows: [], issues: [{ row: 1, message: "Failed to parse Excel file." }] }; }
  } else {
    const parsed = Papa.parse<string[]>(new TextDecoder("utf-8").decode(buffer), { delimiter: ",", skipEmptyLines: false });
    grid = parsed.data;
    issues.push(...parsed.errors.map((error) => ({ row: (error.row ?? 0) + 1, message: error.message })));
  }
  const headerIndex = grid.slice(0, 10).findIndex((row) => {
    const fields = row.map(header);
    return fields.some((field) => seatHeaders.includes(field)) && fields.some((field) => memberHeaders.includes(field));
  });
  if (headerIndex < 0) {
    if (format === "xlsx" || format === "xls") {
      const parsed = parseSittingArrangementGridResult(grid);
      if (parsed.rows.length || parsed.issues.length) return { rows: parsed.rows, issues: [...issues, ...parsed.issues] };
    }
    return { rows: [], issues: [...issues, { row: 1, message: "File must have a header row with columns 'seat' and 'member_name', or an Excel sitting-arrangement chart." }] };
  }
  const fields = grid[headerIndex].map(header);
  const seatCol = fields.findIndex((field) => seatHeaders.includes(field));
  const nameCol = fields.findIndex((field) => memberHeaders.includes(field));
  const rows: SittingArrangementPair[] = [];
  grid.slice(headerIndex + 1).forEach((record, index) => {
    const row = headerIndex + index + 1;
    const rawSeat = String(record[seatCol] ?? "").trim();
    const memberName = String(record[nameCol] ?? "").trim();
    if (!rawSeat && !memberName) return;
    const source = { seatCell: cell(seatCol, row), nameCell: cell(nameCol, row) };
    const validSeat = /^\d+$/.test(rawSeat) && Number.isSafeInteger(Number(rawSeat)) && Number(rawSeat) > 0;
    if (!validSeat) issues.push({ row: row + 1, rowId: `${source.seatCell}:${source.nameCell}`, message: `Seat "${rawSeat}" is not a positive integer.` });
    rows.push({ seat: validSeat ? Number(rawSeat) : 0, memberName, rowIndex: row + 1, source });
  });
  return { rows, issues };
}

/** Preview is read only; apply always reparses the file and revalidates identities. */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
      return NextResponse.json({ error: "This chapter does not have the ppt plan." }, { status: 403 });
    }
    if (!(await userMayEditSeating(session.user, chapterId))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!(await prisma.chapter.findUnique({ where: { id: chapterId }, select: { id: true } }))) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }
    let form: FormData;
    try { form = await request.formData(); } catch { throw new SeatingError(400, "Invalid form data body."); }
    const file = form.get("file");
    if (!file || typeof file === "string" || !file.size) throw new SeatingError(400, "Request must include a non-empty file.");
    const mode = request.nextUrl.searchParams.get("preview") === "true" ? "preview" : form.get("mode") ?? "preview";
    if (mode !== "preview" && mode !== "apply") throw new SeatingError(400, "Choose preview or apply mode.");
    const resolutionResult = resolutionsSchema.safeParse(readJson(form, "resolutions") ?? {});
    if (!resolutionResult.success) throw new SeatingError(400, "Invalid row resolutions.");
    const parsed = parseFile(await file.arrayBuffer());
    const [roster, defaults, draft] = await Promise.all([
      prisma.member.findMany({ where: { chapterId, status: "ACTIVE" }, select: { id: true, firstName: true, lastName: true, email: true } }),
      prisma.seatingLayoutDefaults.findUnique({ where: { chapterId } }),
      prisma.seatingOrder.findFirst({ where: { chapterId, status: "DRAFT" }, orderBy: { createdAt: "desc" }, include: { assignments: true } }),
    ]);
    const guard = { orderId: draft?.id ?? null, expectedUpdatedAt: draft?.updatedAt.toISOString() ?? null };
    if (mode === "apply") {
      const submitted = guardSchema.safeParse(readJson(form, "guard"));
      if (!submitted.success || (submitted.data.orderId === null) !== (submitted.data.expectedUpdatedAt === null)) {
        throw new SeatingError(400, "Preview the file before importing; the draft version is required.");
      }
      if (submitted.data.orderId !== guard.orderId || submitted.data.expectedUpdatedAt !== guard.expectedUpdatedAt) {
        throw new SeatingError(409, "Seating changed since the preview. Review a fresh preview before importing.");
      }
    }
    const layout = defaults ?? { ltSeats: 3, innerPerSide: 26, middlePerSide: 0, outerPerSide: 27 };
    const totalSeats = layout.ltSeats + 2 * (layout.innerPerSide + layout.middlePerSide + layout.outerPerSide);
    const currentAssignments = draft?.assignments ?? [];
    const roleIds = [...new Set(currentAssignments.filter((assignment) => assignment.assignmentType === "ROLE_LOCKED").flatMap((assignment) => assignment.roleDefinitionId ? [assignment.roleDefinitionId] : []))];
    if (roleIds.length) {
      const [roles, designations] = await Promise.all([
        prisma.roleDefinition.findMany({ where: { chapterId, id: { in: roleIds }, isActive: true }, select: { id: true, allowMultiple: true } }),
        prisma.chapterDesignation.findMany({ where: { chapterId, roleDefinitionId: { in: roleIds }, member: { chapterId, status: "ACTIVE" } }, include: { member: { select: { id: true, firstName: true, lastName: true, email: true } } } }),
      ]);
      currentAssignments.filter((assignment) => assignment.assignmentType === "ROLE_LOCKED").forEach((assignment) => {
        const role = roles.find((item) => item.id === assignment.roleDefinitionId);
        const holders = [...new Set(designations.filter((item) => item.roleDefinitionId === assignment.roleDefinitionId && isSeatingMember(item.member)).map((item) => item.memberId))];
        if (!role || !assignment.memberId || !holders.includes(assignment.memberId) || (!role.allowMultiple && holders.length !== 1)) {
          parsed.issues.push({ row: 0, message: `Role lock at seat ${assignment.seatNumber} has no consistent current holder. Resolve or unlock it before importing.` });
        }
      });
    }
    const preview = { ...reconcileSeatingImport({ rows: parsed.rows, roster, totalSeats, resolutions: resolutionResult.data as ImportResolutions,
      currentAssignments, initialIssues: parsed.issues }), guard };
    if (mode === "preview") return NextResponse.json({ data: preview });
    if (!preview.canApply) return NextResponse.json({ error: "Resolve every import issue before replacing the draft.", errors: preview.issues, preview }, { status: 400 });
    const data = guard.orderId === null
      ? await createDraftAssignments({ chapterId, assignments: preview.assignments })
      : await replaceDraftAssignments({ chapterId, orderId: guard.orderId, expectedUpdatedAt: guard.expectedUpdatedAt!, assignments: preview.assignments });
    return NextResponse.json({ data, imported: preview.assignments.length, excluded: preview.excluded,
      resolved: preview.rows.filter((row) => row.explicit && row.status === "resolved").length, warnings: [] }, { status: 201 });
  } catch (error) {
    if (error instanceof SeatingError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Error importing seating file:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
