// @vitest-environment node
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.SEATING_G_DATABASE_URL;
const state = vi.hoisted(() => ({ db: null as PrismaClient | null }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  state.db = new PrismaClient({ datasources: { db: { url: process.env.SEATING_G_DATABASE_URL ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } });
  return { prisma: state.db };
});
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "test-admin", role: "SUPER_ADMIN" } }) }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: async () => ({ ok: true }) }));
import { GET, POST } from "../route";
import { PUT } from "../[orderId]/route";

const suite = url ? describe : describe.skip;
let chapterId: string, inactiveId: string, activeId: string, draftId: string, publishedId: string;
const db = () => state.db!;
const params = () => ({ params: Promise.resolve({ chapterId, orderId: draftId }) });
function request(method: string, body?: unknown, suffix = "") {
  return new NextRequest(`http://localhost/seating${suffix}`, { method, ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
}
const row = (memberId: string, seatNumber = 1) => ({ memberId, seatNumber, assignmentType: "FREE" as const, roleDefinitionId: null, isVisitorAnchor: false });
async function save(rows: ReturnType<typeof row>[]) {
  const order = await db().seatingOrder.findUniqueOrThrow({ where: { id: draftId } });
  return PUT(request("PUT", { expectedUpdatedAt: order.updatedAt.toISOString(), assignments: rows }), params());
}

suite.sequential("06B real local PostgreSQL routes", () => {
  beforeAll(async () => {
    const parsed = new URL(url!);
    if (parsed.hostname !== "127.0.0.1" || parsed.port !== "56317" || parsed.pathname !== "/lane_g_seating") throw new Error("Exact Lane G disposable database required");
    chapterId = (await db().chapter.create({ data: { name: "Test Seating G", slug: `test-seating-g-${randomUUID()}` } })).id;
    async function member(label: string, status: "ACTIVE" | "INACTIVE") {
      return (await db().member.create({ data: { chapterId, firstName: "Test", lastName: label, email: `${randomUUID()}@fixture.invalid`, status, company: "Test", category: "Test", joinDate: new Date() } })).id;
    }
    inactiveId = await member("Inactive", "INACTIVE"); activeId = await member("Active", "ACTIVE");
    draftId = (await db().seatingOrder.create({ data: { chapterId, status: "DRAFT", assignments: { create: row(inactiveId) } } })).id;
    publishedId = (await db().seatingOrder.create({ data: { chapterId, status: "PUBLISHED", publishedAt: new Date(), assignments: { create: row(inactiveId) } } })).id;
  });
  afterAll(async () => { await db().$disconnect(); });

  it("returns status and actual published-deck impact from real projections", async () => {
    const response = await GET(request("GET"), params());
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.draft.assignments[0].member.status).toBe("INACTIVE");
    expect(body.deckImpact).toMatchObject({ source: "PUBLISHED", droppedSeats: [{ seatNumber: 1, memberId: inactiveId }], unseatedActiveMemberIds: [activeId], draftDiffersFromPublished: false });
  });
  it("saves unchanged inactive occupancy, rejects moving it, and rolls back its version claim", async () => {
    expect((await save([row(inactiveId)])).status).toBe(200);
    const before = await db().seatingOrder.findUniqueOrThrow({ where: { id: draftId }, include: { assignments: true } });
    expect((await save([row(inactiveId, 2)])).status).toBe(400);
    expect(await db().seatingOrder.findUniqueOrThrow({ where: { id: draftId }, include: { assignments: true } })).toEqual(before);
  });
  it("replaces and clears inactive occupancy in real transactions", async () => {
    expect((await save([row(activeId)])).status).toBe(200);
    expect((await db().seatingAssignment.findMany({ where: { orderId: draftId } }))[0].memberId).toBe(activeId);
    expect((await save([])).status).toBe(200);
    expect(await db().seatingAssignment.count({ where: { orderId: draftId } })).toBe(0);
  });
  it("clones an inactive published occupant into an existing and then a new draft", async () => {
    const version = (await db().seatingOrder.findUniqueOrThrow({ where: { id: draftId } })).updatedAt.toISOString();
    expect((await POST(request("POST", { expectedUpdatedAt: version }, `?from=${publishedId}`), params())).status).toBe(200);
    expect((await db().seatingAssignment.findMany({ where: { orderId: draftId } }))[0].memberId).toBe(inactiveId);
    await db().seatingOrder.delete({ where: { id: draftId } });
    const response = await POST(request("POST", {}, `?from=${publishedId}`), params());
    expect(response.status).toBe(201);
    expect((await response.json()).data.assignments[0].member).toMatchObject({ id: inactiveId, status: "INACTIVE" });
  });
});
