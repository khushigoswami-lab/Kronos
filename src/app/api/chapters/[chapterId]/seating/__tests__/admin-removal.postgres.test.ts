// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import type { SeatAssignmentInput } from "@/lib/validations/seating";
import { serializeAssignments } from "@/lib/seating/api-contract";
import { loadPublishedSeatingMembers } from "@/lib/ppt/seating-members";

const { auth } = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth }));
import { GET as list, POST as clone } from "../route";
import { GET as read, PUT as save } from "../[orderId]/route";
import { POST as publish } from "../[orderId]/publish/route";
import { POST as shuffle } from "../[orderId]/randomize/route";
import { POST as importFile } from "../import-csv/route";
import { PATCH as memberAction } from "../../members/[id]/route";

const url = process.env.S2S5_SEATING_TEST_DATABASE_URL;
if (!url) throw new Error("S2S5_SEATING_TEST_DATABASE_URL is required for the owned PostgreSQL seating suite");
if (url) {
  const target = new URL(url);
  if (target.protocol !== "postgresql:" || target.hostname !== "127.0.0.1" || target.port !== "55422"
    || !/^\/s2s5_reviewfix_[a-z0-9_]+$/.test(target.pathname) || process.env.DATABASE_URL !== url) {
    throw new Error("Seating removal tests require the explicit owned loopback reviewfix database");
  }
}
let chapterId: string, foreignChapterId: string, removedId: string, activeId: string, otherId: string;
let inactiveId: string, foreignId: string, roleId: string, adminId: string, deniedId: string;
function request(path: string, body?: unknown, method = "POST") {
  return new NextRequest(`http://localhost/api/chapters/${chapterId}/${path}`, {
    method, ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });
}
const params = () => ({ params: Promise.resolve({ chapterId }) });
const orderParams = (orderId: string) => ({ params: Promise.resolve({ chapterId, orderId }) });
function seat(seatNumber: number, memberId: string | null, assignmentType: SeatAssignmentInput["assignmentType"] = "FREE", roleDefinitionId: string | null = null): SeatAssignmentInput {
  return { seatNumber, memberId, assignmentType, roleDefinitionId, isVisitorAnchor: false };
}
async function seedOrder(status: "DRAFT" | "PUBLISHED" = "DRAFT", assignments = [seat(1, removedId, "PERSON_LOCKED"), seat(2, activeId)]) {
  return prisma.seatingOrder.create({ data: { chapterId, status,
    publishedAt: status === "PUBLISHED" ? new Date() : null, assignments: { create: assignments } } });
}
async function remove() {
  const response = await memberAction(request(`members/${removedId}`, { action: "remove", reason: "Local route regression" }, "PATCH"),
    { params: Promise.resolve({ chapterId, id: removedId }) });
  expect(response.status, JSON.stringify(await response.json())).toBe(200);
}
async function visible(orderId: string) {
  const response = await read(request(`seating/${orderId}`, undefined, "GET"), orderParams(orderId));
  expect(response.status).toBe(200);
  return (await response.json()).data;
}
async function raw(orderId: string) {
  return prisma.seatingAssignment.findMany({ where: { orderId }, orderBy: { seatNumber: "asc" } });
}
async function saveSeats(orderId: string, assignments: SeatAssignmentInput[], expectedUpdatedAt?: string) {
  return save(request(`seating/${orderId}`, { assignments, expectedUpdatedAt: expectedUpdatedAt ?? (await visible(orderId)).updatedAt }, "PUT"), orderParams(orderId));
}
async function assertNoRemoved(orderId: string) {
  expect((await raw(orderId)).some(a => a.memberId === removedId)).toBe(false);
  expect((await visible(orderId)).assignments.some((a: { member: { id: string } | null }) => a.member?.id === removedId)).toBe(false);
}
async function importRequest(format: "csv" | "xlsx", mode: "preview" | "apply", guard?: unknown) {
  const form = new FormData();
  if (format === "csv") form.set("file", new File(["seat,member_name\n1,Active Holder\n2,Other Holder\n"], "seating.csv", { type: "text/csv" }));
  else {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["seat", "member_name"], [1, "Active Holder"], [2, "Other Holder"]]), "Seating");
    form.set("file", new File([XLSX.write(book, { type: "array", bookType: "xlsx" })], "seating.xlsx"));
  }
  form.set("mode", mode);
  if (guard) form.set("guard", JSON.stringify(guard));
  return importFile(new NextRequest(`http://localhost/api/chapters/${chapterId}/seating/import-csv`, { method: "POST", body: form }), params());
}

describe.sequential("admin removal draft transactions agree with the public seating routes", () => {
  beforeEach(async () => {
    const nonce = randomUUID();
    const chapter = await prisma.chapter.create({ data: { name: `Seating review ${nonce}`, slug: `seating-review-${nonce}` } });
    chapterId = chapter.id;
    const ppt = await prisma.module.upsert({ where: { key: "ppt" }, update: {}, create: { key: "ppt", name: "Local PPT fixture" } });
    await prisma.chapterModuleSubscription.create({ data: { chapterId, moduleId: ppt.id,
      currentPeriodStart: new Date("2026-01-01"), currentPeriodEnd: new Date("2099-01-01") } });
    foreignChapterId = (await prisma.chapter.create({ data: { name: `Foreign ${nonce}`, slug: `foreign-${nonce}` } })).id;
    adminId = (await prisma.user.create({ data: { chapterId, firstName: "Local", lastName: "Admin", email: `admin-${nonce}@fixture.invalid`, passwordHash: "fixture", role: "CHAPTER_ADMIN" } })).id;
    deniedId = (await prisma.user.create({ data: { chapterId, firstName: "Local", lastName: "Reader", email: `reader-${nonce}@fixture.invalid`, passwordHash: "fixture", role: "LT_MEMBER" } })).id;
    auth.mockResolvedValue({ user: { id: adminId, role: "LT_MEMBER" } });
    async function member(firstName: string, status: "ACTIVE" | "INACTIVE" = "ACTIVE", ownChapter = chapterId) {
      return (await prisma.member.create({ data: { chapterId: ownChapter, firstName, lastName: "Holder", email: `${firstName}-${nonce}@fixture.invalid`, company: "Fixture", category: "Fixture", joinDate: new Date("2020-01-01"), status } })).id;
    }
    removedId = await member("Removed"); activeId = await member("Active"); otherId = await member("Other");
    inactiveId = await member("Historical", "INACTIVE"); foreignId = await member("Foreign", "ACTIVE", foreignChapterId);
    roleId = (await prisma.roleDefinition.create({ data: { chapterId, name: "Fixture President", slug: "fixture-president", allowMultiple: false } })).id;
    await prisma.chapterDesignation.create({ data: { chapterId, memberId: removedId, roleDefinitionId: roleId } });
  });
  afterAll(async () => { await prisma.$disconnect(); });

  it.each([false, true])("clones published history into visible-only draft state (existing draft=%s)", async existing => {
    const published = await seedOrder("PUBLISHED", [seat(1, removedId, "ROLE_LOCKED", roleId), seat(2, activeId), seat(3, inactiveId, "PERSON_LOCKED")]);
    const olderPublished = await seedOrder("PUBLISHED");
    await prisma.seatingOrder.update({ where: { id: olderPublished.id }, data: { publishedAt: new Date("2020-01-01") } });
    const before = [await raw(published.id), await raw(olderPublished.id)];
    const draft = existing ? await seedOrder() : null;
    await remove();
    const response = await clone(request(`seating?from=${existing ? published.id : "published"}`, draft ? { expectedUpdatedAt: draft.updatedAt.toISOString() } : {}), params());
    expect(response.status, JSON.stringify(await response.clone().json())).toBe(existing ? 200 : 201);
    const data = (await response.json()).data;
    await assertNoRemoved(data.id);
    expect((await raw(data.id)).map(a => a.memberId)).toEqual([activeId, inactiveId]);
    expect([await raw(published.id), await raw(olderPublished.id)]).toEqual(before);
    expect((await loadPublishedSeatingMembers(chapterId))?.map(m => m.id)).not.toContain(removedId);
  });

  it("regular editor save removes the invisible row but retains an unchanged unrelated inactive seat", async () => {
    const draft = await seedOrder("DRAFT", [seat(1, removedId), seat(2, activeId), seat(3, inactiveId, "PERSON_LOCKED")]);
    await remove();
    const displayed = await visible(draft.id);
    expect(displayed.assignments[0]).toMatchObject({ member: null, role: null, assignmentType: "EMPTY" });
    const response = await saveSeats(draft.id, serializeAssignments(displayed.assignments));
    expect(response.status).toBe(200);
    await assertNoRemoved(draft.id);
    expect((await raw(draft.id)).map(a => a.memberId)).toEqual([activeId, inactiveId]);
  });

  it("publishes the remaining active draft directly after removal and preserves earlier history", async () => {
    const history = await seedOrder("PUBLISHED");
    const before = await raw(history.id);
    const draft = await seedOrder();
    await remove();
    const response = await publish(request(`seating/${draft.id}/publish`, { expectedUpdatedAt: draft.updatedAt.toISOString() }), orderParams(draft.id));
    expect(response.status, JSON.stringify(await response.clone().json())).toBe(200);
    await assertNoRemoved(draft.id);
    expect((await raw(draft.id)).map(a => a.memberId)).toEqual([activeId]);
    expect(await raw(history.id)).toEqual(before);
  });

  it("shuffles every active member without an invisible person lock", async () => {
    const draft = await seedOrder(); await remove();
    const response = await shuffle(request(`seating/${draft.id}/randomize`, { expectedUpdatedAt: draft.updatedAt.toISOString() }), orderParams(draft.id));
    expect(response.status, JSON.stringify(await response.clone().json())).toBe(200);
    await assertNoRemoved(draft.id);
    expect((await raw(draft.id)).map(a => a.memberId).sort()).toEqual([activeId, otherId].sort());
  });

  it.each([1, 3])("resolves a reassigned active role holder at seat %s without the hidden lock", async targetSeat => {
    const draft = await seedOrder("DRAFT", [seat(1, removedId, "ROLE_LOCKED", roleId)]); await remove();
    await prisma.chapterDesignation.create({ data: { chapterId, roleDefinitionId: roleId, memberId: activeId } });
    const response = await saveSeats(draft.id, [seat(targetSeat, null, "ROLE_LOCKED", roleId)]);
    expect(response.status, JSON.stringify(await response.clone().json())).toBe(200);
    await assertNoRemoved(draft.id);
    expect(await raw(draft.id)).toMatchObject([{ seatNumber: targetSeat, memberId: activeId, assignmentType: "ROLE_LOCKED", roleDefinitionId: roleId }]);
    expect((await visible(draft.id)).assignments[0].member.id).toBe(activeId);
  });

  it.each([
    ["csv", "PERSON_LOCKED"], ["csv", "ROLE_LOCKED"],
    ["xlsx", "PERSON_LOCKED"], ["xlsx", "ROLE_LOCKED"],
  ] as const)("previews/applies %s without a phantom %s conflict", async (format, lock) => {
    const draft = await seedOrder("DRAFT", [seat(1, removedId, lock, lock === "ROLE_LOCKED" ? roleId : null)]); await remove();
    const preview = await importRequest(format, "preview");
    expect(preview.status).toBe(200);
    const data = (await preview.json()).data;
    expect(data.issues).toEqual([]); expect(data.canApply).toBe(true);
    const response = await importRequest(format, "apply", data.guard);
    expect(response.status, JSON.stringify(await response.clone().json())).toBe(201);
    await assertNoRemoved(draft.id);
    expect((await raw(draft.id)).map(a => a.memberId)).toEqual([activeId, otherId]);
  });

  it("warns for unrelated inactive occupants without issuing an unactionable admin-removal warning", async () => {
    await seedOrder("PUBLISHED", [seat(1, removedId), seat(2, inactiveId), seat(3, activeId)]); await remove();
    const response = await list(request("seating", undefined, "GET"), params());
    expect(response.status).toBe(200);
    expect((await response.json()).deckImpact.droppedSeats).toEqual([{ seatNumber: 2, memberId: inactiveId }]);
  });

  it("Undo alone keeps the member inactive and does not recreate a cleared draft assignment", async () => {
    const published = await seedOrder("PUBLISHED");
    const draft = await seedOrder(); await remove();
    expect((await saveSeats(draft.id, [seat(2, activeId)])).status).toBe(200);
    const undo = await memberAction(request(`members/${removedId}`, { action: "undo" }, "PATCH"), { params: Promise.resolve({ chapterId, id: removedId }) });
    expect(undo.status).toBe(200);
    expect(await prisma.member.findUniqueOrThrow({ where: { id: removedId } })).toMatchObject({ status: "INACTIVE", removedByAdminAt: null });
    await assertNoRemoved(draft.id);
    expect((await raw(published.id)).map(a => a.memberId)).toContain(removedId);
    expect((await saveSeats(draft.id, [seat(1, removedId), seat(2, activeId)])).status).toBe(400);
  });

  it("rejects stale CAS and new inactive/wrong-chapter/removed identities without changing rows", async () => {
    const draft = await seedOrder(); await remove();
    const before = await raw(draft.id);
    for (const id of [inactiveId, foreignId, removedId]) {
      expect((await saveSeats(draft.id, [seat(1, id)])).status).toBe(400);
      expect(await raw(draft.id)).toEqual(before);
    }
    expect((await saveSeats(draft.id, [seat(2, activeId)], new Date(draft.updatedAt.getTime() - 1).toISOString())).status).toBe(409);
    expect(await raw(draft.id)).toEqual(before);
  });

  it("retains duplicate-member/role rejection and current DB authorization", async () => {
    const draft = await seedOrder();
    await prisma.chapterDesignation.create({ data: { chapterId, roleDefinitionId: roleId, memberId: activeId } });
    expect((await saveSeats(draft.id, [seat(1, activeId), seat(2, activeId)])).status).toBe(400);
    await remove();
    expect((await saveSeats(draft.id, [seat(1, null, "ROLE_LOCKED", roleId), seat(2, null, "ROLE_LOCKED", roleId)])).status).toBe(400);
    const before = await raw(draft.id);
    auth.mockResolvedValue({ user: { id: deniedId, role: "SUPER_ADMIN" } });
    expect((await saveSeats(draft.id, [seat(2, activeId)], draft.updatedAt.toISOString())).status).toBe(403);
    expect(await raw(draft.id)).toEqual(before);
  });

  it("serializes draft replacement behind the chapter row lock and rejects the stale writer", async () => {
    const draft = await seedOrder(); await remove();
    let locked!: () => void, release!: () => void;
    let blockerPid = 0;
    const acquired = new Promise<void>(resolve => { locked = resolve; });
    const gate = new Promise<void>(resolve => { release = resolve; });
    const blocker = prisma.$transaction(async tx => {
      blockerPid = (await tx.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`)[0].pid;
      await tx.$queryRaw`SELECT id FROM "Chapter" WHERE id = ${chapterId} FOR UPDATE`;
      locked(); await gate;
      await tx.seatingOrder.update({ where: { id: draft.id }, data: { updatedAt: new Date(draft.updatedAt.getTime() + 1000) } });
    });
    await acquired;
    const waiting = saveSeats(draft.id, [seat(2, activeId)], draft.updatedAt.toISOString());
    try {
      await vi.waitFor(async () => {
        const blocked = await prisma.$queryRaw<Array<{ waiting: boolean }>>`
          SELECT EXISTS (SELECT 1 FROM pg_stat_activity
            WHERE ${blockerPid} = ANY(pg_blocking_pids(pid))) AS waiting`;
        expect(blocked[0].waiting).toBe(true);
      }, { timeout: 3000, interval: 25 });
    } finally { release(); await blocker; }
    expect((await waiting).status).toBe(409);
    expect((await raw(draft.id)).map(a => a.memberId)).toContain(removedId);
  });
});
