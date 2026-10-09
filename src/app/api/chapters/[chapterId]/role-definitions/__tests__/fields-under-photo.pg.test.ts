// @vitest-environment node
// Critical E5: real Prisma, live authorization, entitlements, transaction/audit.
// No silent skip: explicitly set the controller-owned loopback fixture vars.
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const state = vi.hoisted(() => ({ auth: vi.fn(), db: null as PrismaClient | null }));
vi.mock("@/lib/auth", () => ({ auth: state.auth }));
vi.mock("@/lib/prisma", () => ({ get prisma() { if (!state.db) throw new Error("Fields fixture not initialized"); return state.db; } }));
import { PUT, DELETE, GET as roleGET } from "../[roleId]/route";
import { POST, GET as collectionGET } from "../route";
import { POST as designationPOST, DELETE as designationDELETE } from "../../designations/route";
import { updateRoleFieldsUnderPhoto } from "@/lib/roles/role-definition-mutations";

const url = process.env.PPT_LIVE_GUARD_TEST_DATABASE_URL;
if (!url) throw new Error("Critical fields route tests require PPT_LIVE_GUARD_TEST_DATABASE_URL; no skip allowed");
const target = new URL(url);
if (target.hostname !== "127.0.0.1" || target.pathname !== "/attempt_fixture" || process.env.DATABASE_URL !== url) throw new Error("Only controller-owned loopback attempt_fixture is allowed");
state.db = new PrismaClient({ datasources: { db: { url } } });
const db = state.db;
const choices = [{}, { role: true }, { category: true }, { company: true }, { category: true, company: true }];
let chapterId: string, foreignId: string, roleId: string, foreignRoleId: string;
const actors: Record<string, { id: string; role: string }> = {};
const params = (chapter = chapterId, role = roleId) => ({ params: Promise.resolve({ chapterId: chapter, roleId: role }) });
const request = (body: unknown, method = "PUT") => new NextRequest("http://localhost/api/fixture", { method, body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
const login = (kind: string) => state.auth.mockResolvedValue({ user: actors[kind] });
const stored = () => db.roleDefinition.findUniqueOrThrow({ where: { id: roleId } });
const snapshot = async () => ({ role: await stored(), mappings: await db.roleSlideMapping.findMany({ where: { roleDefinitionId: roleId }, orderBy: { id: "asc" } }), designations: await db.chapterDesignation.findMany({ where: { chapterId }, orderBy: { id: "asc" } }), events: await db.roleAssignmentEvent.findMany({ where: { chapterId }, orderBy: { id: "asc" } }) });

describe.sequential("E5 fields permission matrix with actual active PPT module", () => {
  beforeAll(async () => {
    chapterId = (await db.chapter.create({ data: { name: "Synthetic Fields", slug: `fields-${randomUUID()}` } })).id;
    foreignId = (await db.chapter.create({ data: { name: "Synthetic Foreign", slug: `fields-${randomUUID()}` } })).id;
    roleId = (await db.roleDefinition.create({ data: { chapterId, name: "Team Guide", slug: "team-guide" } })).id;
    foreignRoleId = (await db.roleDefinition.create({ data: { chapterId: foreignId, name: "Foreign Guide", slug: "team-guide" } })).id;
    const pptModule = await db.module.upsert({ where: { key: "ppt" }, create: { key: "ppt", name: "Fixture PPT" }, update: {} });
    await db.chapterModuleSubscription.create({ data: { chapterId, moduleId: pptModule.id, currentPeriodStart: new Date(Date.now() - 86400000), currentPeriodEnd: new Date(Date.now() + 7 * 86400000) } });
    for (const kind of ["SR", "CA", "VP", "Member"]) {
      const member = await db.member.create({ data: { chapterId, firstName: "Alex", lastName: kind, email: `${randomUUID()}@fixture.invalid`, company: "Acorn Studio", category: "Design", joinDate: new Date("2026-01-01") } });
      actors[kind] = await db.user.create({ data: { chapterId, memberId: member.id, role: kind === "CA" ? "CHAPTER_ADMIN" : "LT_MEMBER", email: `${randomUUID()}@fixture.invalid`, passwordHash: "login-blocked-synthetic", firstName: "Alex", lastName: kind } });
      if (kind === "SR" || kind === "VP") {
        const role = await db.roleDefinition.create({ data: { chapterId, name: kind, slug: kind === "SR" ? "showrunner" : "vice-president" } });
        await db.chapterDesignation.create({ data: { chapterId, memberId: member.id, roleDefinitionId: role.id, isPrimary: true } });
      }
    }
  });
  afterAll(async () => {
    await db.roleAssignmentEvent.deleteMany({ where: { chapterId: { in: [chapterId, foreignId].filter(Boolean) } } });
    if (chapterId) await db.chapter.delete({ where: { id: chapterId } });
    if (foreignId) await db.chapter.delete({ where: { id: foreignId } });
    await db.user.deleteMany({ where: { id: { in: Object.values(actors).map((a) => a.id) } } });
    await db.$disconnect();
  });
  it("the additive column starts as SQL null", async () => {
    expect((await stored()).fieldsUnderPhoto).toBeNull();
    const result = await db.$queryRaw<{ empty: boolean }[]>`SELECT "fieldsUnderPhoto" IS NULL AS empty FROM "RoleDefinition" WHERE id = ${roleId}`;
    expect(result).toEqual([{ empty: true }]);
  });
  it("SR can read role choices through the existing dialog data routes", async () => {
    login("SR");
    const collection = await collectionGET(new NextRequest("http://localhost"), params());
    expect(collection.status).toBe(200);
    expect((await collection.json()).data.find((role: { id: string }) => role.id === roleId)).toMatchObject({ fieldsUnderPhoto: null });
    const role = await roleGET(new NextRequest("http://localhost"), params());
    expect(role.status).toBe(200);
    expect((await role.json()).data).toMatchObject({ fieldsUnderPhoto: null });
  });
  it("malformed JSON retains the old roles.manage boundary", async () => {
    login("SR");
    expect((await PUT(new NextRequest("http://localhost", { method: "PUT", body: "{" }), params())).status).toBe(403);
    login("CA");
    expect((await PUT(new NextRequest("http://localhost", { method: "PUT", body: "{" }), params())).status).toBe(400);
  });
  it.each(choices)("SR exact body 200 stores %j, with its own UPDATE history", async (fieldsUnderPhoto) => {
    login("SR"); const before = await stored();
    const response = await PUT(request({ fieldsUnderPhoto }), params());
    expect(response.status).toBe(200);
    expect((await response.json()).data.fieldsUnderPhoto).toEqual(fieldsUnderPhoto);
    const after = await stored();
    expect(after).toMatchObject({ name: before.name, displayMode: before.displayMode, isActive: before.isActive, fieldsUnderPhoto, updatedBy: actors.SR.id });
    const event = await db.roleAssignmentEvent.findFirstOrThrow({ where: { chapterId, roleId }, orderBy: { createdAt: "desc" } });
    expect(event).toMatchObject({ eventType: "UPDATE", actorUserId: actors.SR.id, beforeJson: { fieldsUnderPhoto: before.fieldsUnderPhoto }, afterJson: { fieldsUnderPhoto } });
  });
  it("SR can deliberately reset to SQL-null legacy", async () => {
    login("SR"); expect((await PUT(request({ fieldsUnderPhoto: null }), params())).status).toBe(200);
    expect((await stored()).fieldsUnderPhoto).toBeNull();
    expect(await db.$queryRaw`SELECT "id" FROM "RoleDefinition" WHERE "id" = ${roleId} AND "fieldsUnderPhoto" IS NULL`).toHaveLength(1);
  });
  it.each([{ name: "Forbidden" }, { isActive: false }, { mappings: [] }, { displayMode: "BLANK" }, { fieldsUnderPhoto: {}, name: "Forbidden" }, { fieldsUnderPhoto: {}, isActive: false }, { fieldsUnderPhoto: {}, mappings: [] }, { fieldsUnderPhoto: {}, displayMode: "BLANK" }])("SR other or mixed body 403, unchanged state: %j", async (body) => {
    login("SR"); const before = await snapshot(); expect((await PUT(request(body), params())).status).toBe(403); expect(await snapshot()).toEqual(before);
  });
  it.each(["VP", "Member"])("%s fields 403", async (kind) => { login(kind); const before = await snapshot(); expect((await PUT(request({ fieldsUnderPhoto: {} }), params())).status).toBe(403); expect(await snapshot()).toEqual(before); });
  it("SR role/designation creation and deletion 403", async () => {
    login("SR"); const before = await snapshot();
    expect((await POST(request({ name: "Forbidden", allowMultiple: false, frequency: "WEEKLY" }, "POST"), params())).status).toBe(403);
    expect((await DELETE(new NextRequest("http://localhost", { method: "DELETE" }), params())).status).toBe(403);
    expect((await designationPOST(request({ assignments: [] }, "POST"), params())).status).toBe(403);
    expect((await designationDELETE(new NextRequest("http://localhost?roleDefinitionId=" + roleId, { method: "DELETE" }), params())).status).toBe(403);
    expect(await snapshot()).toEqual(before);
  });
  it.each([{ role: true, category: true }, { role: true, company: true }, { role: true, category: true, company: true }, { name: true }, { company: 1 }, { company: "true" }, []])("authorized SR invalid combination 400, no write: %j", async (fieldsUnderPhoto) => {
    login("SR"); const before = await snapshot(); expect((await PUT(request({ fieldsUnderPhoto }), params())).status).toBe(400); expect(await snapshot()).toEqual(before);
  });
  it("CA retains metadata and combined edit access", async () => {
    login("CA");
    for (const body of [{ name: "Renamed" }, { isActive: false }, { displayMode: "BLANK" }, { mappings: [] }, { name: "Team Guide", isActive: true, fieldsUnderPhoto: { company: true } }]) expect((await PUT(request(body), params())).status).toBe(200);
    expect((await stored()).fieldsUnderPhoto).toEqual({ company: true });
  });
  it("chapter isolation and missing/foreign role IDs fail without changing state", async () => {
    login("SR"); const before = await snapshot();
    expect((await PUT(request({ fieldsUnderPhoto: {} }), params(chapterId, foreignRoleId))).status).toBe(404);
    expect((await PUT(request({ fieldsUnderPhoto: {} }), params(chapterId, randomUUID()))).status).toBe(404);
    expect((await PUT(request({ fieldsUnderPhoto: {} }), params(foreignId, foreignRoleId))).status).toBe(403);
    expect(await snapshot()).toEqual(before);
  });
  it("dedicated writer also enforces ppt.edit and actor chapter", async () => {
    const before = await snapshot();
    const actor = { userId: actors.SR.id, role: "LT_MEMBER", chapterId, memberId: null, capabilities: [] as never[], permissionRevision: "fixture" };
    await expect(updateRoleFieldsUnderPhoto(chapterId, roleId, actor, { fieldsUnderPhoto: {} }, db)).rejects.toMatchObject({ status: 403 });
    await expect(updateRoleFieldsUnderPhoto(foreignId, foreignRoleId, { ...actor, capabilities: ["ppt.edit"] }, { fieldsUnderPhoto: {} }, db)).rejects.toMatchObject({ status: 403 });
    expect(await snapshot()).toEqual(before);
  });
  it("live revocation and expired module deny fields writes", async () => {
    login("SR"); const before = await stored();
    await db.user.update({ where: { id: actors.SR.id }, data: { status: "INACTIVE" } });
    expect((await PUT(request({ fieldsUnderPhoto: {} }), params())).status).toBe(403);
    await db.user.update({ where: { id: actors.SR.id }, data: { status: "ACTIVE" } });
    await db.chapterModuleSubscription.updateMany({ where: { chapterId }, data: { currentPeriodEnd: new Date("2020-01-01") } });
    expect((await PUT(request({ fieldsUnderPhoto: {} }), params())).status).toBe(403);
    expect(await stored()).toEqual(before);
  });
});
