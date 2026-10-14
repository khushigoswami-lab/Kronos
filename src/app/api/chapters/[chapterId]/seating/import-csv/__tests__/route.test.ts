// Domain fixtures stub the policy boundary; live policy is exercised by the owned PG suite.
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: vi.fn(async (session: { user?: { id: string; role: string; memberId?: string | null } } | null, chapterId: string, action: string) => {
    if (!session?.user) return { ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) };
    const { userMayAccessChapterRoute } = await import("@/lib/chapter-api-access");
    const { userMayEditSeating } = await import("@/lib/seating/seating-access");
    const allowed = action === "seating.edit"
      ? await userMayEditSeating(session.user, chapterId)
      : await userMayAccessChapterRoute(session.user, chapterId);
    if (!allowed) return { ok: false, response: Response.json({ error: "Forbidden" }, { status: 403 }) };
    return { ok: true, actor: { userId: session.user.id, chapterId } };
  }),
}));
// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import * as XLSX from "xlsx";
vi.mock("@/lib/prisma", () => ({ prisma: {
  chapter: { findUnique: vi.fn() }, member: { findMany: vi.fn(), create: vi.fn() },
  seatingOrder: { findFirst: vi.fn() }, seatingLayoutDefaults: { findUnique: vi.fn() },
  roleDefinition: { findMany: vi.fn() }, chapterDesignation: { findMany: vi.fn(), findFirst: vi.fn() }, $transaction: vi.fn(),
} }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/chapter-api-access", () => ({ userMayAccessChapterRoute: vi.fn().mockResolvedValue(true) }));
vi.mock("@/lib/seating/draft-store", async original => ({
  ...(await original<typeof import("@/lib/seating/draft-store")>()),
  replaceDraftAssignments: vi.fn(), createDraftAssignments: vi.fn(),
  SeatingError: class extends Error { constructor(public status: number, message: string) { super(message); } },
}));
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { createDraftAssignments, replaceDraftAssignments, SeatingError } from "@/lib/seating/draft-store";
import { POST } from "../route";
const chapterId = "chapter";
const stamp = "2026-10-02T01:00:00.000Z";
const roster = [
  { id: "alice", firstName: "Alice", lastName: "Smith", email: "alice@test.com" },
  { id: "bob", firstName: "Bob", lastName: "Jones", email: "bob@test.com" },
  { id: "placeholder", firstName: "Ally", lastName: "Smith", email: "seat1.chapter@seating.placeholder" },
];
function request(content: string | Buffer, fields: Record<string, unknown> = {}, previewQuery = false) {
  const boundary = "----seating-test";
  const parts: Buffer[] = [];
  Object.entries(fields).forEach(([name, value]) => parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${typeof value === "string" ? value : JSON.stringify(value)}\r\n`)));
  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="seating.${typeof content === "string" ? "csv" : "xlsx"}"\r\nContent-Type: application/octet-stream\r\n\r\n`));
  parts.push(Buffer.from(content), Buffer.from(`\r\n--${boundary}--\r\n`));
  return new NextRequest(`http://localhost/api/chapters/${chapterId}/seating/import-csv${previewQuery ? "?preview=true" : ""}`, { method: "POST", headers: { "content-type": `multipart/form-data; boundary=${boundary}` }, body: Buffer.concat(parts) });
}
const call = (req: NextRequest) => POST(req, { params: Promise.resolve({ chapterId }) });
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(auth).mockResolvedValue({ user: { id: "admin", role: "SUPER_ADMIN" } } as never);
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ id: chapterId } as never);
  vi.mocked(prisma.member.findMany).mockResolvedValue(roster as never);
  vi.mocked(prisma.seatingLayoutDefaults.findUnique).mockResolvedValue({ ltSeats: 3, innerPerSide: 26, middlePerSide: 0, outerPerSide: 27 } as never);
  vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);
  vi.mocked(prisma.roleDefinition.findMany).mockResolvedValue([]);
  vi.mocked(prisma.chapterDesignation.findMany).mockResolvedValue([]);
  vi.mocked(prisma.chapterDesignation.findFirst).mockResolvedValue(null);
  vi.mocked(createDraftAssignments).mockResolvedValue({ id: "new-draft", assignments: [] } as never);
  vi.mocked(replaceDraftAssignments).mockResolvedValue({ id: "draft", assignments: [] } as never);
});
describe("seating import preview and apply", () => {
  it("defaults to read-only preview including every excluded row and no member creation", async () => {
    const response = await call(request("seat,member_name\n1,Alice Smith\n2,VISITOR\n3,Vacant Category\n4,\n"));
    const json = await response.json();
    expect(response.status).toBe(200);
    expect(json.data.rows).toHaveLength(4);
    expect(json.data.excluded).toEqual({ labels: 2, blanks: 1, duplicates: 0 });
    expect(json.data.assignments).toEqual([{ seatNumber: 1, memberId: "alice", assignmentType: "FREE", roleDefinitionId: null, isVisitorAnchor: false }]);
    expect(json.data.guard).toEqual({ orderId: null, expectedUpdatedAt: null });
    expect(prisma.member.create).not.toHaveBeenCalled();
    expect(createDraftAssignments).not.toHaveBeenCalled();
    expect(replaceDraftAssignments).not.toHaveBeenCalled();
  });
  it("reports all unmatched and repeated rows, refusing any partial replacement", async () => {
    const response = await call(request("seat,member_name\n1,Alice Smith\n2,Alice Smith\n3,Ally Smith\n", { mode: "apply", guard: { orderId: null, expectedUpdatedAt: null } }));
    const json = await response.json();
    expect(response.status).toBe(400);
    expect(json.errors).toHaveLength(3);
    expect(json.preview.rows).toHaveLength(3);
    expect(createDraftAssignments).not.toHaveBeenCalled();
    expect(prisma.member.create).not.toHaveBeenCalled();
  });
  it("reparses explicit decisions and imports one retained member without automatic locks", async () => {
    const response = await call(request("seat,member_name\n1,Alice Smith\n9,Alice Smith\n", { mode: "apply", guard: { orderId: null, expectedUpdatedAt: null },
      resolutions: { "A2:B2": { memberId: "alice" }, "A3:B3": { memberId: null, exclude: true } } }));
    const json = await response.json();
    expect(response.status).toBe(201); expect(json.imported).toBe(1);
    expect(json.excluded.duplicates).toBe(1);
    expect(createDraftAssignments).toHaveBeenCalledWith({ chapterId, assignments: [{ seatNumber: 1, memberId: "alice", assignmentType: "FREE", roleDefinitionId: null, isVisitorAnchor: false }] });
  });
  it("requires the exact draft guard and returns drift as 409", async () => {
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue({ id: "draft", updatedAt: new Date(stamp), assignments: [] } as never);
    expect((await call(request("seat,member_name\n1,Alice Smith", { mode: "apply" }))).status).toBe(400);
    const stale = await call(request("seat,member_name\n1,Alice Smith", { mode: "apply", guard: { orderId: "draft", expectedUpdatedAt: "2026-10-01T01:00:00.000Z" } }));
    expect(stale.status).toBe(409);
    expect(replaceDraftAssignments).not.toHaveBeenCalled();
    vi.mocked(replaceDraftAssignments).mockRejectedValueOnce(new SeatingError(409, "Draft changed."));
    const raced = await call(request("seat,member_name\n1,Alice Smith", { mode: "apply", guard: { orderId: "draft", expectedUpdatedAt: stamp } }));
    expect(raced.status).toBe(409);
  });
  it("supports XLSX source coordinates and detects duplicate seats before any overwrite", async () => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["title"], ["Alice Smith", 4, "", 5, "VISITOR"], ["Bob Jones", 4, "", 6, ""]]), "Chart");
    const response = await call(request(XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }), {}, true));
    const json = await response.json();
    expect(response.status).toBe(200);
    expect(json.data.rows.filter((row: { seat: number }) => row.seat === 4)).toHaveLength(2);
    expect(json.data.issues.some((issue: { message: string }) => /Duplicate seat/.test(issue.message))).toBe(true);
    expect(json.data.canApply).toBe(false);
    expect(createDraftAssignments).not.toHaveBeenCalled();
  });
  it("leaves the draft intact for invalid seats and unauthorized users", async () => {
    const bad = await call(request("seat,member_name\n1abc,Alice Smith", { mode: "apply", guard: { orderId: null, expectedUpdatedAt: null } }));
    expect(bad.status).toBe(400);
    expect(createDraftAssignments).not.toHaveBeenCalled();
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await call(request("seat,member_name\n1,Alice Smith"))).status).toBe(401);
  });

  it("blocks partial XLSX replacement when a named member has a malformed seat cell", async () => {
    vi.mocked(prisma.member.findMany).mockResolvedValue([...roster,
      { id: "cara", firstName: "Cara", lastName: "Gamma", email: "cara@test.com" },
      { id: "dave", firstName: "Dave", lastName: "Delta", email: "dave@test.com" },
    ] as never);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
      ["Alice Smith", 1, "Bob Jones", "2x"], ["Cara Gamma", 3, "Dave Delta", 4],
    ]), "Chart");
    const file = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
    const previewResponse = await call(request(file));
    const preview = (await previewResponse.json()).data;
    expect(previewResponse.status).toBe(200);
    expect(preview.canApply).toBe(false);
    expect(preview.issues.some((issue: { message: string }) => /Bob Jones.*C1/.test(issue.message))).toBe(true);
    const apply = await call(request(file, { mode: "apply", guard: preview.guard }));
    expect(apply.status).toBe(400);
    expect(createDraftAssignments).not.toHaveBeenCalled();
    expect(replaceDraftAssignments).not.toHaveBeenCalled();
    expect(prisma.member.create).not.toHaveBeenCalled();
  });

  it("rejects direct import by a view-only LT member without a current showrunner designation", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "lt-user", role: "LT_MEMBER", memberId: "alice", planKeys: ["ppt"] } } as never);
    const response = await call(request("seat,member_name\n1,Alice Smith", { mode: "apply", guard: { orderId: null, expectedUpdatedAt: null } }));
    expect(response.status).toBe(403);
    expect(createDraftAssignments).not.toHaveBeenCalled();
    expect(replaceDraftAssignments).not.toHaveBeenCalled();
  });
});
