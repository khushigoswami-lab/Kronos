// @vitest-environment node
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ChapterActionActor } from "../../authorization/chapter-action";
import { createRoleDefinition, updateRoleDefinition, deleteRoleDefinition, replaceRoleSlideMappings } from "../role-definition-mutations";
import { previewRoleSlideLinks, applyRoleSlideLinks } from "../../ppt/role-slide-mapping-service";
const url = process.env.BNI_ROLE_SLIDE_LINK_TEST_DATABASE_URL;
if (url && (new URL(url).hostname !== "127.0.0.1" || new URL(url).pathname !== "/bni_p_r1")) throw new Error("Only the explicit owned P fixture may run these tests");
const db = new PrismaClient({ datasources: { db: { url: url ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } });
let actorId: string;
async function fixture() {
  const chapter = await db.chapter.create({ data: { name: "Owned lifecycle fixture", slug: `p-life-${randomUUID()}`, settings: { fixtureOwner: "calendar_integrity.p.r1", maxPerSlide: 12 } } });
  const role = await db.roleDefinition.create({ data: { chapterId: chapter.id, name: "Presenter", slug: "presenter" } });
  const slide = await db.slideDefinition.create({ data: { chapterId: chapter.id, slideKey: `custom_lifecycle_${randomUUID()}`, label: "Owned custom designation", slideType: "DESIGNATION", section: "FIXTURE", templateKey: "presenter_card", isCustom: true } });
  const actor: ChapterActionActor = { userId: actorId, role: "SUPER_ADMIN", memberId: null, chapterId: chapter.id, capabilities: ["roles.manage", "ppt.edit"], permissionRevision: "fixture-live-v1" };
  const mapping = { slideId: slide.slideKey, templateKey: "presenter_card", displayMode: "COMPANY_ONLY" as const, displayOrder: 0 };
  return { chapterId: chapter.id, role, slide, actor, mapping };
}
const state = async (chapterId: string) => ({ roles: await db.roleDefinition.findMany({ where: { chapterId }, orderBy: { id: "asc" } }), mappings: await db.roleSlideMapping.findMany({ where: { chapterId }, orderBy: { id: "asc" } }), events: await db.roleAssignmentEvent.findMany({ where: { chapterId }, orderBy: { id: "asc" } }) });
describe.skipIf(!url).sequential("local role mutations against owned PostgreSQL15", () => {
  beforeAll(async () => { actorId = (await db.user.create({ data: { email: `p-life-${randomUUID()}@fixture.invalid`, passwordHash: "login-blocked-fixture", role: "SUPER_ADMIN", firstName: "Owned", lastName: "Lifecycle fixture" } })).id; });
  afterAll(async () => db.$disconnect());
  it("creates metadata and mappings atomically with live actor and chapter limit", async () => {
    const f = await fixture(); const created = await createRoleDefinition(f.chapterId, f.actor, { name: "Sponsor", frequency: "WEEKLY", allowMultiple: false, mappings: [f.mapping] }, db) as { id: string };
    expect(await db.roleDefinition.findUniqueOrThrow({ where: { id: created.id } })).toMatchObject({ name: "Sponsor", slug: "sponsor", maxPerSlide: 12, mappingRevision: 1, updatedBy: actorId });
    expect(await db.roleSlideMapping.findFirst({ where: { roleDefinitionId: created.id } })).toMatchObject({ ...f.mapping, chapterId: f.chapterId, updatedBy: actorId });
  });
  it("a mapping conflict rolls back a new role and its history", async () => {
    const f = await fixture(); await db.roleSlideMapping.create({ data: { chapterId: f.chapterId, roleDefinitionId: f.role.id, ...f.mapping } }); const before = await state(f.chapterId);
    await expect(createRoleDefinition(f.chapterId, f.actor, { name: "Conflicting sponsor", frequency: "WEEKLY", allowMultiple: false, mappings: [f.mapping] }, db)).rejects.toMatchObject({ status: 409, details: { ownerName: "Presenter" } });
    expect(await state(f.chapterId)).toEqual(before);
  });
  it("rejects an invalid combined edit without saving metadata, revisions or history", async () => {
    const f = await fixture(); const before = await state(f.chapterId);
    await expect(updateRoleDefinition(f.chapterId, f.role.id, f.actor, { name: "Must not save", mappings: [{ ...f.mapping, templateKey: "unregistered" }] }, db)).rejects.toMatchObject({ status: 400 }); expect(await state(f.chapterId)).toEqual(before);
  });
  it("keeps unchanged mapping identities and nullable catalog inheritance", async () => {
    const f = await fixture(); const original = await db.roleSlideMapping.create({ data: { chapterId: f.chapterId, roleDefinitionId: f.role.id, slideId: "slide_11_leadership_team", templateKey: null, displayOrder: 3 } });
    await updateRoleDefinition(f.chapterId, f.role.id, f.actor, { name: "Renamed", mappings: [{ slideId: original.slideId, templateKey: null, displayOrder: 3, displayMode: original.displayMode }] }, db);
    expect(await db.roleSlideMapping.findUniqueOrThrow({ where: { id: original.id } })).toEqual(original); expect((await db.roleDefinition.findUniqueOrThrow({ where: { id: f.role.id } })).slug).toBe("presenter");
  });
  it("mapping-only saves use the shared revision writer and invalidate a bulk review", async () => {
    const f = await fixture(); const operation = { roleId: f.role.id, expectedMappingRevision: 0, mode: "add-if-unmapped" as const, mappings: [f.mapping] };
    const preview = await previewRoleSlideLinks(f.chapterId, f.actor, { intent: "manual", roleIds: [f.role.id], draftOperations: [operation] }, db);
    await replaceRoleSlideMappings(f.chapterId, f.role.id, f.actor, { expectedMappingRevision: 0, mappings: [{ ...f.mapping, displayMode: "BLANK" }] }, db);
    expect((await db.roleDefinition.findUniqueOrThrow({ where: { id: f.role.id } })).mappingRevision).toBe(1);
    await expect(applyRoleSlideLinks(f.chapterId, f.actor, { idempotencyKey: randomUUID(), previewToken: preview.previewToken!, operations: [operation], confirmedRoleIds: [] }, db)).rejects.toMatchObject({ status: 409 });
  });
  it("stale expected revision and foreign role IDs cannot change owned rows", async () => {
    const f = await fixture(); const foreign = await fixture(); const before = await state(f.chapterId);
    await expect(updateRoleDefinition(f.chapterId, foreign.role.id, f.actor, { name: "Foreign" }, db)).rejects.toMatchObject({ status: 404 });
    await expect(replaceRoleSlideMappings(f.chapterId, f.role.id, f.actor, { expectedMappingRevision: 9, mappings: [f.mapping] }, db)).rejects.toMatchObject({ status: 409 }); expect(await state(f.chapterId)).toEqual(before);
  });
  it("deactivates and reactivates while retaining exact holders, member data and mappings", async () => {
    const f = await fixture(); const member = await db.member.create({ data: { chapterId: f.chapterId, firstName: "Owned", lastName: "Holder", email: `${randomUUID()}@fixture.invalid`, company: "Fixture", category: "Fixture", joinDate: new Date("2026-01-01") } });
    const holder = await db.chapterDesignation.create({ data: { chapterId: f.chapterId, roleDefinitionId: f.role.id, memberId: member.id, title: "Retained", isPrimary: true } });
    const mapping = await db.roleSlideMapping.create({ data: { chapterId: f.chapterId, roleDefinitionId: f.role.id, ...f.mapping } });
    await updateRoleDefinition(f.chapterId, f.role.id, f.actor, { isActive: false }, db); await updateRoleDefinition(f.chapterId, f.role.id, f.actor, { isActive: true }, db);
    expect(await db.chapterDesignation.findUniqueOrThrow({ where: { id: holder.id } })).toEqual(holder); expect(await db.member.findUniqueOrThrow({ where: { id: member.id } })).toEqual(member); expect(await db.roleSlideMapping.findUniqueOrThrow({ where: { id: mapping.id } })).toEqual(mapping);
    const events = await db.roleAssignmentEvent.findMany({ where: { chapterId: f.chapterId }, orderBy: { createdAt: "asc" } }); expect(events.map((row) => row.eventType)).toEqual(["DEACTIVATE", "ACTIVATE"]); expect(events.every((row) => row.actorUserId === actorId)).toBe(true);
  });
  it("blocks role deactivation/deletion with an explicit seating reference and leaves seats intact", async () => {
    const f = await fixture(); const order = await db.seatingOrder.create({ data: { chapterId: f.chapterId, status: "DRAFT", assignments: { create: { seatNumber: 1, assignmentType: "ROLE_LOCKED", roleDefinitionId: f.role.id } } }, include: { assignments: true } }); const before = await state(f.chapterId);
    await expect(updateRoleDefinition(f.chapterId, f.role.id, f.actor, { isActive: false }, db)).rejects.toMatchObject({ status: 409, details: { seatingReferences: expect.any(Array) } }); expect(await state(f.chapterId)).toEqual(before);
    await db.roleDefinition.update({ where: { id: f.role.id }, data: { isActive: false } }); await expect(deleteRoleDefinition(f.chapterId, f.role.id, f.actor, db)).rejects.toMatchObject({ status: 409 }); expect(await db.seatingOrder.findUnique({ where: { id: order.id }, include: { assignments: true } })).toEqual(order);
  });
  it("rejects assigned deletion then safely deletes unused inactive role, retaining immutable mapping history", async () => {
    const f = await fixture(); await expect(deleteRoleDefinition(f.chapterId, f.role.id, f.actor, db)).rejects.toMatchObject({ status: 409 });
    const member = await db.member.create({ data: { chapterId: f.chapterId, firstName: "Owned", lastName: "Holder", email: `${randomUUID()}@fixture.invalid`, company: "Fixture", category: "Fixture", joinDate: new Date("2026-01-01") } });
    const holder = await db.chapterDesignation.create({ data: { chapterId: f.chapterId, roleDefinitionId: f.role.id, memberId: member.id } }); await db.roleDefinition.update({ where: { id: f.role.id }, data: { isActive: false } });
    await expect(deleteRoleDefinition(f.chapterId, f.role.id, f.actor, db)).rejects.toMatchObject({ status: 409 }); expect(await db.chapterDesignation.findUnique({ where: { id: holder.id } })).toEqual(holder);
    // Explicit assignment removal is separately authorized; fixture removes only its created row.
    await db.chapterDesignation.delete({ where: { id: holder.id } }); const mapping = await db.roleSlideMapping.create({ data: { chapterId: f.chapterId, roleDefinitionId: f.role.id, ...f.mapping } });
    await deleteRoleDefinition(f.chapterId, f.role.id, f.actor, db); expect(await db.roleDefinition.findUnique({ where: { id: f.role.id } })).toBeNull(); expect(await db.member.findUniqueOrThrow({ where: { id: member.id } })).toEqual(member);
    const event = await db.roleAssignmentEvent.findFirstOrThrow({ where: { chapterId: f.chapterId, eventType: "DELETE_ROLE" } }); expect(event).toMatchObject({ roleId: f.role.id, roleName: "Presenter", roleSlug: "presenter", actorUserId: actorId }); expect(event.beforeJson).toMatchObject({ slideMappings: [expect.objectContaining({ id: mapping.id, slideId: mapping.slideId })] });
    await expect(db.roleAssignmentEvent.update({ where: { id: event.id }, data: { roleName: "rewrite" } })).rejects.toThrow(); expect(await db.roleAssignmentEvent.findUniqueOrThrow({ where: { id: event.id } })).toEqual(event);
  });
  it("concurrent deactivation creates one transition event and cannot rewrite history", async () => {
    const f = await fixture(); await Promise.all([updateRoleDefinition(f.chapterId, f.role.id, f.actor, { isActive: false }, db), updateRoleDefinition(f.chapterId, f.role.id, f.actor, { isActive: false }, db)]);
    expect(await db.roleAssignmentEvent.count({ where: { chapterId: f.chapterId, eventType: "DEACTIVATE" } })).toBe(1); expect((await db.roleDefinition.findUniqueOrThrow({ where: { id: f.role.id } })).mappingRevision).toBe(1);
  });
  it("preserves unchanged row IDs during a partial mapping replacement and stores null inheritance", async () => {
    const f = await fixture(); const retained = await db.roleSlideMapping.create({ data: { chapterId: f.chapterId, roleDefinitionId: f.role.id, slideId: "slide_11_leadership_team", templateKey: null, displayOrder: 3 } });
    await replaceRoleSlideMappings(f.chapterId, f.role.id, f.actor, { mappings: [{ slideId: retained.slideId, templateKey: null, displayOrder: 3, displayMode: retained.displayMode }, f.mapping] }, db);
    expect(await db.roleSlideMapping.findUniqueOrThrow({ where: { id: retained.id } })).toEqual(retained); expect(await db.roleSlideMapping.count({ where: { chapterId: f.chapterId } })).toBe(2);
  });
});
