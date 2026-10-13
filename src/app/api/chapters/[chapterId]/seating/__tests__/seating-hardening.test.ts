import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { assignment, CHAPTER, createSeatingFixture, M1, M2, ORDER, ROLE, VERSION } from "../[orderId]/randomize/__tests__/seating-db-fixture";

const boundary = vi.hoisted(() => ({ db: {} as Record<string, unknown> }));
vi.mock("@/lib/prisma", () => ({ get prisma() { return boundary.db; } }));
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "admin", role: "SUPER_ADMIN" } }) }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: async () => ({ ok: true }) }));
import { GET, POST } from "../route";
import { PUT } from "../[orderId]/route";
import { resolvedOrderInclude, serializeAssignments } from "@/lib/seating/api-contract";
import { applyAssign, applyClear } from "@/lib/seating/seat-editor-logic";
import type { ResolvedAssignment } from "@/types/seating";

let fixture: ReturnType<typeof createSeatingFixture>;
const publishedId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
let source: Record<string, unknown> | null;

beforeEach(() => {
  fixture = createSeatingFixture();
  source = null;
  const originalFindUnique = fixture.client.seatingOrder.findUnique;
  Object.assign(fixture.client.seatingOrder, {
    findUnique: async (query: Parameters<typeof originalFindUnique>[0]) => {
      if (query.where.id === publishedId) {
        if (query.where.chapterId && query.where.chapterId !== source?.chapterId) return null;
        if (query.where.status && query.where.status !== source?.status) return null;
        return source;
      }
      return originalFindUnique(query);
    },
    findFirst: async ({ where }: { where: { status: string } }) => where.status === "PUBLISHED" ? source : originalFindUnique({ where: { id: ORDER } }),
    create: async ({ data }: { data: { assignments: { create: ReturnType<typeof assignment>[] }; monthLabel: string | null } }) => {
      fixture.state.order = { id: ORDER, chapterId: CHAPTER, status: "DRAFT", publishedAt: null, publishedBy: null, createdAt: new Date(VERSION), updatedAt: new Date(VERSION), monthLabel: data.monthLabel };
      fixture.state.assignments = data.assignments.create;
      return originalFindUnique({ where: { id: ORDER } });
    },
  });
  boundary.db = Object.assign(fixture.client, {
    chapter: { findUnique: async () => ({ id: CHAPTER }) },
    seatingArrangement: { findMany: async () => [] },
  });
});

function put(rows = fixture.state.assignments, version = fixture.state.order!.updatedAt.toISOString()) {
  return PUT(new NextRequest("http://localhost/seating", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assignments: rows, expectedUpdatedAt: version }) }), { params: Promise.resolve({ chapterId: CHAPTER, orderId: ORDER }) });
}
function clone() {
  return POST(new NextRequest(`http://localhost/seating?from=${publishedId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expectedUpdatedAt: fixture.state.order?.updatedAt.toISOString() }) }), { params: Promise.resolve({ chapterId: CHAPTER }) });
}
function setPublished(rows = [assignment(1, M1)]) {
  source = { id: publishedId, chapterId: CHAPTER, status: "PUBLISHED", monthLabel: "Test October", publishedAt: new Date(VERSION), createdAt: new Date(VERSION), updatedAt: new Date(VERSION), assignments: rows.map(a => ({ ...a, member: fixture.state.roster.find(m => m.id === a.memberId), roleDefinition: fixture.state.roles.find(r => r.id === a.roleDefinitionId) ?? null })) };
}

describe("06B inactive occupants", () => {
  for (const type of ["PERSON_LOCKED", "ROLE_LOCKED"] as const) {
    it.each(["clear", "replace unseated", "replace seated"])(`${type}: %s via actual editor helpers serializes an atomic removal accepted by PUT`, async action => {
      fixture.state.roster[0].status = "INACTIVE";
      fixture.state.assignments = [assignment(1, M1, { assignmentType: type, roleDefinitionId: type === "ROLE_LOCKED" ? ROLE : null })];
      if (action === "replace seated") fixture.state.assignments.push(assignment(2, M2));
      const editorRows: ResolvedAssignment[] = fixture.state.assignments.map(a => ({
        seatNumber: a.seatNumber, assignmentType: a.assignmentType,
        member: fixture.state.roster.find(m => m.id === a.memberId) ?? null,
        role: a.roleDefinitionId ? { id: ROLE, name: "President", slug: "president" } : null, isVisitorAnchor: false,
      }));
      const changed = action === "clear" ? applyClear(editorRows, 1) : applyAssign(editorRows, 1, M2, [fixture.state.roster[1]]);
      const rows = serializeAssignments(changed);
      expect(rows).toEqual(action === "clear" ? [] : [assignment(1, M2)]);
      expect((await put(rows)).status).toBe(200);
      expect(fixture.state.assignments).toEqual(action === "clear" ? [] : [assignment(1, M2)]);
    });
  }
  it.each(["PERSON_LOCKED", "ROLE_LOCKED"] as const)("still refuses a %s ACTIVE source when replacing an inactive target", type => {
    const inactiveHolder = { id: M1, firstName: "Alice", lastName: "Alpha", status: "INACTIVE" };
    const activeHolder = { id: M2, firstName: "Bob", lastName: "Beta", status: "ACTIVE" };
    const rows: ResolvedAssignment[] = [
      { seatNumber: 1, assignmentType: "PERSON_LOCKED", member: inactiveHolder, role: null, isVisitorAnchor: false },
      { seatNumber: 2, assignmentType: type, member: activeHolder, role: type === "ROLE_LOCKED" ? { id: ROLE, name: "President", slug: "president" } : null, isVisitorAnchor: false },
    ];
    const before = structuredClone(rows);
    expect(() => applyAssign(rows, 1, M2, [fixture.state.roster[1]])).toThrow(/seat 2.*locked/i);
    expect(rows).toEqual(before);
  });
  it.each(["inactive", "unknown", "placeholder", "foreign"])("revalidates a stale replacement roster and rejects %s identities atomically", async change => {
    fixture.state.roster[0].status = "INACTIVE";
    fixture.state.assignments = [assignment(1, M1, { assignmentType: "PERSON_LOCKED" })];
    const pool = [structuredClone(fixture.state.roster[1])];
    if (change === "inactive") fixture.state.roster[1].status = "INACTIVE";
    if (change === "unknown") fixture.state.roster = fixture.state.roster.filter(m => m.id !== M2);
    if (change === "placeholder") Object.assign(fixture.state.roster[1], { firstName: "Visitor", lastName: "" });
    if (change === "foreign") fixture.state.roster[1].chapterId = publishedId;
    const before = structuredClone(fixture.state);
    const inactiveHolder = { id: M1, firstName: "Alice", lastName: "Alpha", status: "INACTIVE" };
    const rows: ResolvedAssignment[] = [{ seatNumber: 1, assignmentType: "PERSON_LOCKED", member: inactiveHolder, role: null, isVisitorAnchor: false }];
    expect((await put(serializeAssignments(applyAssign(rows, 1, M2, pool)))).status).toBe(400);
    expect(fixture.state).toEqual(before);
  });
  it.each(["INACTIVE", "ON_LEAVE"])("saves an unchanged %s occupant with HTTP 200", async status => {
    fixture.state.roster[0].status = status;
    const response = await put();
    expect(response.status).toBe(200);
    expect((await response.json()).data.assignments[0].member.status).toBe(status);
    expect(fixture.state.assignments).toEqual([assignment(1, M1)]);
  });
  it("retains an unchanged inactive role holder even when the role has no active holder", async () => {
    fixture.state.roster[1].status = "INACTIVE";
    fixture.state.assignments = [assignment(1, M2, { assignmentType: "ROLE_LOCKED", roleDefinitionId: ROLE })];
    expect((await put()).status).toBe(200);
  });
  it("does not allow a second non-multiple role lock alongside a retained inactive role holder", async () => {
    fixture.state.roster[0].status = "INACTIVE";
    fixture.state.assignments = [assignment(1, M1, { assignmentType: "ROLE_LOCKED", roleDefinitionId: ROLE })];
    const rows = [...fixture.state.assignments, assignment(2, M2, { assignmentType: "ROLE_LOCKED", roleDefinitionId: ROLE })];
    const before = structuredClone(fixture.state);
    expect((await put(rows)).status).toBe(400);
    expect(fixture.state).toEqual(before);
  });
  it.each(["move", "lock", "new", "foreign", "placeholder", "unknown"])("rejects an inactive occupant change: %s", async change => {
    fixture.state.roster[0].status = "INACTIVE";
    let rows = fixture.state.assignments;
    if (change === "move") rows = [assignment(2, M1)];
    if (change === "lock") rows = [assignment(1, M1, { assignmentType: "PERSON_LOCKED" })];
    if (change === "new") { fixture.state.assignments = []; rows = [assignment(1, M1)]; }
    if (change === "foreign") fixture.state.roster[0].chapterId = publishedId;
    if (change === "unknown") fixture.state.roster = fixture.state.roster.filter(m => m.id !== M1);
    if (change === "placeholder") fixture.state.roster[0].firstName = "Visitor";
    if (change === "placeholder") fixture.state.roster[0].lastName = "";
    const before = structuredClone(fixture.state);
    expect((await put(rows)).status).toBe(400);
    expect(fixture.state).toEqual(before);
  });
  it.each(["replace", "clear"])("allows %s of an inactive occupant", async action => {
    fixture.state.roster[0].status = "INACTIVE";
    const rows = action === "replace" ? [assignment(1, M2)] : [];
    expect((await put(rows)).status).toBe(200);
    expect(fixture.state.assignments).toEqual(rows);
  });
  it("does not bypass stale version protection for unchanged inactive occupants", async () => {
    fixture.state.roster[0].status = "INACTIVE";
    const before = structuredClone(fixture.state);
    expect((await put(undefined, "2026-10-01T00:00:00.000Z")).status).toBe(409);
    expect(fixture.state).toEqual(before);
  });
  it.each([false, true])("clones an inactive published occupant unchanged (existing draft: %s)", async existing => {
    fixture.state.roster[0].status = "INACTIVE";
    setPublished();
    fixture.state.assignments = [];
    if (!existing) fixture.state.order = null;
    expect((await clone()).status).toBe(existing ? 200 : 201);
    expect(fixture.state.assignments).toEqual([assignment(1, M1)]);
  });
  it("refuses a clone source moved to another chapter before the transaction", async () => {
    fixture.state.roster[0].status = "INACTIVE";
    setPublished();
    fixture.beforeTransaction(() => { source!.chapterId = publishedId; });
    expect((await clone()).status).toBe(404);
  });
});

describe("06B seating GET", () => {
  it("requests member status from the database instead of only names", () => {
    expect(resolvedOrderInclude.assignments.include.member.select).toMatchObject({ status: true });
  });
  it("projects holder status and reports actual published deck omissions and unseated active members", async () => {
    fixture.state.roster[0].status = "INACTIVE";
    fixture.state.assignments = [assignment(1, M2)];
    setPublished();
    const response = await GET(new NextRequest("http://localhost/seating"), { params: Promise.resolve({ chapterId: CHAPTER }) });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.published.assignments[0].member.status).toBe("INACTIVE");
    expect(body.deckImpact).toMatchObject({ source: "PUBLISHED", orderId: publishedId, droppedSeats: [{ seatNumber: 1, memberId: M1 }], unseatedActiveMemberIds: [M2, fixture.state.roster[2].id], draftDiffersFromPublished: true });
  });
  it("uses a draft when the latest published order has no member seats", async () => {
    setPublished([]);
    const response = await GET(new NextRequest("http://localhost/seating"), { params: Promise.resolve({ chapterId: CHAPTER }) });
    expect((await response.json()).deckImpact).toMatchObject({ source: "DRAFT", orderId: ORDER, droppedSeats: [], unseatedActiveMemberIds: [M2, fixture.state.roster[2].id], draftDiffersFromPublished: false });
  });
  it("does not report a mismatch for identical draft and published assignments", async () => {
    setPublished();
    const response = await GET(new NextRequest("http://localhost/seating"), { params: Promise.resolve({ chapterId: CHAPTER }) });
    expect((await response.json()).deckImpact.draftDiffersFromPublished).toBe(false);
  });
});
