// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST, GET as collectionGET } from "../route";
import { PUT, DELETE, GET as roleGET } from "../[roleId]/route";
import { PUT as mappingPUT, GET as mappingGET } from "../[roleId]/slide-mappings/route";
import { RoleSlideLinkError } from "@/lib/ppt/role-slide-link-preview";
const mocks = vi.hoisted(() => ({ member: vi.fn(), designation: vi.fn(), auth: vi.fn(), user: vi.fn(), chapter: vi.fn(), grant: vi.fn(), role: vi.fn(), roles: vi.fn(), aggregate: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn(), slide: vi.fn(), mappingFind: vi.fn(), mappingDelete: vi.fn(), mappingCreate: vi.fn(), transaction: vi.fn(), createService: vi.fn(), updateService: vi.fn(), deleteService: vi.fn(), mappingService: vi.fn() }));
vi.mock("@/lib/authorization/chapter-module-action", () => ({ enforceChapterModulePolicy: async (actor: unknown) => ({ ok: true, actor }) }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: { member: { findFirst: mocks.member }, chapterDesignation: { findMany: mocks.designation }, user: { findUnique: mocks.user }, chapter: { findUnique: mocks.chapter }, userChapterAccess: { findUnique: mocks.grant }, roleDefinition: { findFirst: mocks.role, findMany: mocks.roles, aggregate: mocks.aggregate, create: mocks.create, update: mocks.update, delete: mocks.delete }, slideDefinition: { findMany: mocks.slide }, roleSlideMapping: { findFirst: mocks.mappingFind, findMany: mocks.mappingFind, deleteMany: mocks.mappingDelete, createMany: mocks.mappingCreate }, $transaction: mocks.transaction } }));
vi.mock("@/lib/roles/role-definition-mutations", async (original) => ({ ...await original<typeof import("@/lib/roles/role-definition-mutations")>(), createRoleDefinition: mocks.createService, updateRoleDefinition: mocks.updateService, deleteRoleDefinition: mocks.deleteService, replaceRoleSlideMappings: mocks.mappingService }));
const chapterId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"; const roleId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"; const params = { params: Promise.resolve({ chapterId, roleId }) };
const create = { name: "Presenter", allowMultiple: false, frequency: "WEEKLY" };
const mapping = { slideId: "slide_56_feature_presentation_1", displayOrder: 0, displayMode: "COMPANY_INFO", templateKey: "presenter_card" };
const req = (body: unknown, method = "PUT") => new NextRequest("http://localhost/api/chapters/fixture/role-definitions", { method, body: JSON.stringify(body) });
const writes = () => [mocks.create, mocks.update, mocks.delete, mocks.mappingDelete, mocks.mappingCreate, mocks.createService, mocks.updateService, mocks.deleteService, mocks.mappingService];
beforeEach(() => {
  vi.clearAllMocks(); mocks.auth.mockResolvedValue({ user: { id: "actor", role: "SUPER_ADMIN", planKeys: ["ppt"] } }); mocks.user.mockResolvedValue({ id: "actor", role: "SUPER_ADMIN", status: "ACTIVE", chapterId: null, memberId: null, allowedPages: [], updatedAt: new Date("2026-10-03") }); mocks.chapter.mockResolvedValue({ id: chapterId, status: "ACTIVE", settings: {}, updatedAt: new Date("2026-10-03") }); mocks.grant.mockResolvedValue(null);
  mocks.role.mockResolvedValue({ id: roleId, chapterId, slug: "presenter", name: "Presenter", isActive: false, mappingRevision: 0 }); mocks.aggregate.mockResolvedValue({ _max: { displayOrder: 0 } }); mocks.create.mockResolvedValue({ id: roleId }); mocks.update.mockResolvedValue({ id: roleId }); mocks.delete.mockResolvedValue({ id: roleId }); mocks.slide.mockResolvedValue([]); mocks.mappingFind.mockResolvedValue(null); mocks.mappingDelete.mockResolvedValue({ count: 0 }); mocks.mappingCreate.mockResolvedValue({ count: 1 });
  mocks.createService.mockResolvedValue({ id: roleId }); mocks.updateService.mockResolvedValue({ id: roleId }); mocks.deleteService.mockResolvedValue(undefined); mocks.mappingService.mockResolvedValue([]);
  mocks.roles.mockResolvedValue([]);
});

describe("role reads retain authorized LT flow with live and nested ownership", () => {
  it("permits an active locally granted LT assignment read without write permission", async () => {
    mocks.user.mockResolvedValue({ id: "actor", role: "LT_MEMBER", status: "ACTIVE", chapterId, memberId: null, allowedPages: [], updatedAt: new Date("2026-10-03") });
    expect((await collectionGET(new NextRequest("http://localhost?includeInactive=true"), params)).status).toBe(200);
    expect(mocks.roles).toHaveBeenCalledWith(expect.objectContaining({ where: { chapterId } }));
    expect((await PUT(req({ name: "Denied" }), params)).status).toBe(403); writes().forEach((write) => expect(write).not.toHaveBeenCalled());
  });
  it.each([collectionGET, roleGET, mappingGET])("denies stale elevated read sessions before role queries", async (handler) => {
    mocks.user.mockResolvedValue({ id: "actor", role: "SUPER_ADMIN", status: "INACTIVE" });
    expect((await handler(new NextRequest("http://localhost"), params)).status).toBe(403); expect(mocks.roles).not.toHaveBeenCalled(); expect(mocks.role).not.toHaveBeenCalled(); expect(mocks.mappingFind).not.toHaveBeenCalled();
  });
  it("refuses a foreign child mapping instead of returning its retained payload", async () => {
    const foreign = { roleDefinitionId: roleId, chapterId: "foreign", slideId: "private-foreign" }; mocks.roles.mockResolvedValue([{ id: roleId, _count: { designations: 0 }, designations: [], slideMappings: [foreign] }]);
    const response = await collectionGET(new NextRequest("http://localhost"), params); expect(response.status).toBe(503); expect(JSON.stringify(await response.json())).not.toContain("private-foreign");
    mocks.mappingFind.mockResolvedValue([foreign]); expect((await mappingGET(new NextRequest("http://localhost"), params)).status).toBe(503);
  });
});
describe("individual role mutations require live roles.manage and share the transaction writer", () => {
  it.each(["inactive", "deleted", "LT_MEMBER", "foreign-admin"])("denies a live %s despite an old elevated session", async (kind) => {
    mocks.user.mockResolvedValue(kind === "deleted" ? null : { id: "actor", role: kind === "LT_MEMBER" ? "LT_MEMBER" : kind === "foreign-admin" ? "CHAPTER_ADMIN" : "SUPER_ADMIN", status: kind === "inactive" ? "INACTIVE" : "ACTIVE", chapterId: kind === "foreign-admin" ? "foreign" : chapterId, memberId: null, allowedPages: ["/showrunner"], updatedAt: new Date("2026-10-03") });
    for (const [handler, body] of [[POST, create], [PUT, { name: "Changed" }], [mappingPUT, { mappings: [mapping] }]] as const) expect((await handler(req(body), params)).status).toBe(403);
    expect((await DELETE(new NextRequest("http://localhost", { method: "DELETE" }), params)).status).toBe(403); writes().forEach((write) => expect(write).not.toHaveBeenCalled());
  });
  it("rejects anonymous mutation before any domain read", async () => {
    mocks.auth.mockResolvedValue(null); expect((await POST(req(create), params)).status).toBe(401); expect((await PUT(req({ name: "Changed" }), params)).status).toBe(401); expect(mocks.role).not.toHaveBeenCalled(); writes().forEach((write) => expect(write).not.toHaveBeenCalled());
  });
  it.each([{ name: "Changed", mappings: [{ ...mapping, templateKey: "unregistered" }] }, { name: "Changed", mappings: [{ ...mapping, displayOrder: -1 }] }, { name: "Changed", mappings: [mapping, mapping] }, { name: "Changed", actorUserId: "foreign" }])("rejects combined invalid metadata/mappings rather than silently saving metadata alone", async (body) => {
    expect((await PUT(req(body), params)).status).toBe(400); writes().forEach((write) => expect(write).not.toHaveBeenCalled());
  });
  it("rejects malformed JSON and explicit missing chapter context", async () => {
    expect((await PUT(new NextRequest("http://localhost", { method: "PUT", body: "{" }), params)).status).toBe(400);
    expect((await POST(req(create), { params: Promise.resolve({ chapterId: "" }) })).status).toBe(400); writes().forEach((write) => expect(write).not.toHaveBeenCalled());
  });
  it("passes metadata plus optional reviewed mappings to one writer with the live actor", async () => {
    const body = { name: "Changed", expectedMappingRevision: 4, mappings: [mapping] }; expect((await PUT(req(body), params)).status).toBe(200); expect(mocks.updateService).toHaveBeenCalledWith(chapterId, roleId, expect.objectContaining({ userId: "actor", chapterId, capabilities: expect.arrayContaining(["roles.manage", "ppt.edit"]) }), body); expect(mocks.update).not.toHaveBeenCalled();
  });
  it("keeps old metadata-only clients compatible and uses one create writer", async () => {
    expect((await POST(req(create, "POST"), params)).status).toBe(201); expect(mocks.createService).toHaveBeenCalledWith(chapterId, expect.objectContaining({ userId: "actor", chapterId }), create); expect(mocks.create).not.toHaveBeenCalled();
  });
  it.each([404, 409])("preserves structured owned-role%s and owner conflicts", async (status) => {
    mocks.mappingService.mockRejectedValue(new RoleSlideLinkError("Owned role conflict", status, { ownerName: "President" })); const response = await mappingPUT(req({ mappings: [mapping], expectedMappingRevision: 4 }), params); expect(response.status).toBe(status); expect(await response.json()).toMatchObject({ error: "Owned role conflict", details: { ownerName: "President" } });
  });
});

describe("Showrunner ordinary role routes", () => {
  beforeEach(() => {
    mocks.user.mockResolvedValue({ id: "actor", role: "LT_MEMBER", status: "ACTIVE", chapterId, memberId: "member-a", allowedPages: [], updatedAt: new Date("2026-10-03") });
    mocks.member.mockResolvedValue({ id: "member-a", chapterId, status: "ACTIVE" });
    mocks.designation.mockResolvedValue([{ updatedAt: new Date("2026-10-03"), roleDefinition: { slug: "showrunner", isActive: true, updatedAt: new Date("2026-10-03") } }]);
  });
  it("creates, edits and links an ordinary role", async () => {
    expect((await POST(req(create), params)).status).toBe(201);
    expect((await PUT(req({ name: "Presenter Updated" }), params)).status).toBe(200);
    expect((await mappingPUT(req({ mappings: [mapping] }), params)).status).toBe(200);
    expect(mocks.createService).toHaveBeenCalledTimes(1);
    expect(mocks.updateService).toHaveBeenCalledTimes(1);
    expect(mocks.mappingService).toHaveBeenCalledTimes(1);
  });
  it("does not grant permanent role deletion", async () => {
    expect((await DELETE(new NextRequest("http://localhost", { method: "DELETE" }), params)).status).toBe(403);
    expect(mocks.deleteService).not.toHaveBeenCalled();
  });
});
