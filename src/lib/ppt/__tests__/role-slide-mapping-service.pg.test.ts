// @vitest-environment node
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ChapterActionActor } from "../../authorization/chapter-action";
import type { MappingOperation } from "../role-slide-link-contract";
import { previewRoleSlideLinks, applyRoleSlideLinks, undoRoleSlideLinks } from "../role-slide-mapping-service";
import { bootstrapCanonicalRoleDefaults, getActiveRoleDefaults, publishRoleDefaults } from "../../roles/role-default-versions";
const url = process.env.BNI_ROLE_SLIDE_LINK_TEST_DATABASE_URL;
if (url && (new URL(url).hostname !== "127.0.0.1" || new URL(url).pathname !== "/bni_p_r1")) throw new Error("Only the explicit owned P fixture may run these tests");
const db = new PrismaClient({ datasources: { db: { url: url ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } });
const now = Date.parse("2026-10-03T12:00:00Z");
let actorId: string;
const actor = (chapterId: string): ChapterActionActor => ({ userId: actorId, role: "SUPER_ADMIN", memberId: null, chapterId, capabilities: ["roles.manage", "ppt.edit"], permissionRevision: "fixture-live-v1" });
async function fixture(count = 3) {
  const chapter = await db.chapter.create({ data: { name: "Owned P test", slug: `p-${randomUUID()}`, settings: { fixtureOwner: "calendar_integrity.p.r1" } } });
  const roles = await Promise.all(Array.from({ length: count }, (_, index) => db.roleDefinition.create({ data: { chapterId: chapter.id, name: `Fixture role ${index}`, slug: `fixture-${index}` } })));
  const slides = await Promise.all(Array.from({ length: count }, (_, index) => db.slideDefinition.create({ data: { chapterId: chapter.id, slideKey: `custom_fixture_${index}`, label: `Fixture slide ${index}`, slideType: "DESIGNATION", section: "FIXTURE", templateKey: "sponsor_card", isCustom: true } })));
  const operations: MappingOperation[] = roles.map((role, index) => ({ roleId: role.id, expectedMappingRevision: 0, mode: "add-if-unmapped", mappings: [{ slideId: slides[index].slideKey, templateKey: "sponsor_card", displayOrder: index, displayMode: "ROLE_TITLE" }] }));
  return { chapterId: chapter.id, roles, slides, operations, actor: actor(chapter.id) };
}
async function request(f: Awaited<ReturnType<typeof fixture>>, operations = f.operations.slice(0, 2), confirmedRoleIds: string[] = []) {
  const preview = await previewRoleSlideLinks(f.chapterId, f.actor, { intent: "manual", roleIds: operations.map((row) => row.roleId), draftOperations: operations, confirmedRoleIds }, db, now);
  if (!preview.previewToken) throw new Error("Expected signed reviewed preview");
  return { idempotencyKey: randomUUID(), previewToken: preview.previewToken, operations, confirmedRoleIds };
}
const state = async (chapterId: string) => ({ roles: await db.roleDefinition.findMany({ where: { chapterId }, orderBy: { id: "asc" } }), mappings: await db.roleSlideMapping.findMany({ where: { chapterId }, orderBy: { id: "asc" } }), receipts: await db.roleSlideLinkBatch.findMany({ where: { chapterId }, orderBy: { id: "asc" } }) });
describe.skipIf(!url).sequential("atomic role slide links against owned PostgreSQL15", () => {
  beforeAll(async () => { actorId = (await db.user.create({ data: { email: `p-${randomUUID()}@fixture.invalid`, passwordHash: "login-blocked-fixture", role: "SUPER_ADMIN", firstName: "Owned", lastName: "P fixture" } })).id; });
  afterAll(async () => db.$disconnect());
  it("preview reads all active roles and complete before/after lists without changing rows or receipts", async () => {
    const f = await fixture(); const before = await state(f.chapterId);
    const preview = await previewRoleSlideLinks(f.chapterId, f.actor, { intent: "onboarding", draftOperations: f.operations }, db, now);
    expect(preview.roles).toHaveLength(3); expect(preview.beforeAfter).toHaveLength(3); expect(preview.beforeAfter[0]).toMatchObject({ before: [], after: f.operations[0].mappings }); expect(preview.previewToken).toBeTruthy();
    expect(await state(f.chapterId)).toEqual(before);
    expect((await previewRoleSlideLinks(f.chapterId, f.actor, { intent: "manual", roleIds: [] }, db, now)).roles).toEqual([]);
  });
  it("commits all selected mappings, actor revisions and exactly one receipt, preserving unselected roles", async () => {
    const f = await fixture(); const before = await state(f.chapterId); const input = await request(f);
    const result = await applyRoleSlideLinks(f.chapterId, f.actor, input, db, now);
    expect(result).toMatchObject({ roleCount: 2, mappingCount: 2, operation: "APPLY", undone: false });
    const after = await state(f.chapterId); expect(after.receipts).toHaveLength(1); expect(after.mappings).toHaveLength(2);
    expect(after.mappings.every((row) => row.updatedBy === actorId)).toBe(true);
    expect(after.roles.filter((row) => row.mappingRevision === 1)).toHaveLength(2);
    expect(after.roles.find((row) => row.id === f.roles[2].id)).toEqual(before.roles.find((row) => row.id === f.roles[2].id));
  });
  it("accepts all27 roles as one atomic operation", async () => {
    const f = await fixture(27); const input = await request(f, f.operations);
    expect(await applyRoleSlideLinks(f.chapterId, f.actor, input, db, now)).toMatchObject({ roleCount: 27, mappingCount: 27 }); expect((await state(f.chapterId)).receipts).toHaveLength(1);
  });
  it("a later default publication stales active-fallback suggestions while an immutable consumed-version preview remains valid", async () => {
    await bootstrapCanonicalRoleDefaults({ roleJson: readFileSync(new URL("../../roles/__tests__/fixtures/canonical-kronos-role-metadata.json", import.meta.url), "utf8"), mappingJson: readFileSync(new URL("../../roles/__tests__/fixtures/canonical-kronos-role-mapping-metadata.json", import.meta.url), "utf8") }, actorId, db);
    const initial = await getActiveRoleDefaults(db); if (!initial) throw new Error("Canonical fixture was not initialized");
    const fallback = await fixture(1); const consumed = await fixture(1);
    await db.roleDefinition.update({ where: { id: fallback.roles[0].id }, data: { slug: "president", name: "President" } });
    await db.roleDefinition.update({ where: { id: consumed.roles[0].id }, data: { slug: "president", name: "President", defaultTemplateSlug: "president" } });
    await db.chapter.update({ where: { id: consumed.chapterId }, data: { roleDefaultVersionId: initial.versionId } });
    const inputs = await Promise.all([request(fallback), request(consumed)]);
    const before = await state(fallback.chapterId);
    await publishRoleDefaults({ baseVersionId: initial.versionId, sourceManifestHash: initial.sourceManifestHash, templates: initial.templates, blueprints: initial.blueprints }, actorId, db);
    await expect(applyRoleSlideLinks(fallback.chapterId, fallback.actor, inputs[0], db, now)).rejects.toMatchObject({ status: 409 }); expect(await state(fallback.chapterId)).toEqual(before);
    expect(await applyRoleSlideLinks(consumed.chapterId, consumed.actor, inputs[1], db, now)).toMatchObject({ roleCount: 1, mappingCount: 1 });
  });
  it("rejects one invalid renderer or persisted non-designation row without any partial changes", async () => {
    const f = await fixture(); const before = await state(f.chapterId);
    const invalid = structuredClone(f.operations); invalid[1].mappings[0].templateKey = "unregistered";
    await expect(request(f, invalid)).rejects.toMatchObject({ status: 400 }); expect(await state(f.chapterId)).toEqual(before);
    const input = await request(f); await db.slideDefinition.update({ where: { id: f.slides[1].id }, data: { slideType: "STATIC" } });
    await expect(applyRoleSlideLinks(f.chapterId, f.actor, input, db, now)).rejects.toMatchObject({ status: 400 }); expect(await state(f.chapterId)).toEqual(before);
  });
  it("rejects foreign nested roles before writing and preserves all local state", async () => {
    const f = await fixture(); const foreign = await fixture(); const before = await state(f.chapterId);
    await expect(previewRoleSlideLinks(f.chapterId, f.actor, { roleIds: [foreign.roles[0].id], intent: "manual" }, db, now)).rejects.toMatchObject({ status: 404 }); expect(await state(f.chapterId)).toEqual(before);
  });
  it("refuses malformed historical cross-chapter mapping data instead of exposing or normalizing it", async () => {
    const f = await fixture(); const foreign = await fixture();
    await db.roleSlideMapping.create({ data: { chapterId: foreign.chapterId, roleDefinitionId: f.roles[0].id, slideId: "private_foreign_fixture" } });
    const before = await state(f.chapterId); const foreignBefore = await state(foreign.chapterId);
    await expect(previewRoleSlideLinks(f.chapterId, f.actor, { intent: "manual", roleIds: [f.roles[0].id] }, db, now)).rejects.toMatchObject({ status: 503 });
    expect(await state(f.chapterId)).toEqual(before); expect(await state(foreign.chapterId)).toEqual(foreignBefore);
  });
  it.each(["metadata", "revision", "inactive"])("rejects a later %s edit after preview", async (kind) => {
    const f = await fixture(); const input = await request(f);
    await db.roleDefinition.update({ where: { id: f.roles[0].id }, data: kind === "metadata" ? { name: "Later edit" } : kind === "revision" ? { mappingRevision: { increment: 1 } } : { isActive: false } });
    const before = await state(f.chapterId); await expect(applyRoleSlideLinks(f.chapterId, f.actor, input, db, now)).rejects.toMatchObject({ status: 409 }); expect(await state(f.chapterId)).toEqual(before);
  });
  it("replays an accepted Apply after expiry, rejects changed key reuse, and hides another actor's receipt", async () => {
    const f = await fixture(); const input = await request(f); const first = await applyRoleSlideLinks(f.chapterId, f.actor, input, db, now); const before = await state(f.chapterId);
    expect(await applyRoleSlideLinks(f.chapterId, f.actor, input, db, now + 31 * 60_000)).toEqual(first);
    await expect(applyRoleSlideLinks(f.chapterId, f.actor, { ...input, operations: input.operations.slice(1) }, db, now)).rejects.toMatchObject({ status: 409 });
    await expect(applyRoleSlideLinks(f.chapterId, { ...f.actor, userId: randomUUID() }, input, db, now)).rejects.toMatchObject({ status: 404 }); expect(await state(f.chapterId)).toEqual(before);
  });
  it("concurrent duplicate Apply returns one accepted receipt", async () => {
    const f = await fixture(); const input = await request(f);
    const results = await Promise.all([applyRoleSlideLinks(f.chapterId, f.actor, input, db, now), applyRoleSlideLinks(f.chapterId, f.actor, input, db, now)]);
    expect(results[0]).toEqual(results[1]); const after = await state(f.chapterId); expect(after.receipts).toHaveLength(1); expect(after.mappings).toHaveLength(2);
  });
  it("concurrent claims preserve one owner and return a named409 without partial unrelated writes", async () => {
    const f = await fixture(); const first = [f.operations[0]]; const second = [{ ...f.operations[1], mappings: first[0].mappings }];
    const inputs = await Promise.all([request(f, first), request(f, second)]);
    const outcomes = await Promise.allSettled(inputs.map((input) => applyRoleSlideLinks(f.chapterId, f.actor, input, db, now)));
    expect(outcomes.filter((row) => row.status === "fulfilled")).toHaveLength(1); const loser = outcomes.find((row) => row.status === "rejected"); expect(loser?.status === "rejected" && loser.reason).toMatchObject({ status: 409, details: { ownerName: expect.any(String) } });
    const after = await state(f.chapterId); expect(after.receipts).toHaveLength(1); expect(after.mappings).toHaveLength(1); expect(after.roles.filter((row) => row.mappingRevision === 1)).toHaveLength(1);
  });
  it("replaces only explicitly confirmed mappings and Undo restores complete original mapping IDs and fields", async () => {
    const f = await fixture(); const original = await db.roleSlideMapping.create({ data: { roleDefinitionId: f.roles[0].id, chapterId: f.chapterId, slideId: f.slides[2].slideKey, templateKey: "retained_previous_renderer", displayOrder: 9, displayMode: "BLANK", updatedBy: "historic", createdAt: new Date("2020-01-01"), updatedAt: new Date("2021-01-01") } });
    const replacing = [{ ...f.operations[0], mode: "replace-confirmed" as const }]; const input = await request(f, replacing, [f.roles[0].id]);
    const result = await applyRoleSlideLinks(f.chapterId, f.actor, input, db, now);
    const undo = await undoRoleSlideLinks(f.chapterId, f.actor, result.receiptId, randomUUID(), db, now);
    expect(undo).toMatchObject({ operation: "UNDO", roleCount: 1, mappingCount: 1, undone: true }); expect(await db.roleSlideMapping.findUnique({ where: { id: original.id } })).toEqual(original);
    expect((await db.roleDefinition.findUniqueOrThrow({ where: { id: f.roles[0].id } })).mappingRevision).toBe(2);
    expect(await applyRoleSlideLinks(f.chapterId, f.actor, input, db, now)).toEqual({ ...result, undone: true });
  });
  it("concurrent Undo and both replay keys never restore twice, even after expiry", async () => {
    const f = await fixture(); const input = await request(f); const applied = await applyRoleSlideLinks(f.chapterId, f.actor, input, db, now); const key = randomUUID();
    const results = await Promise.all([undoRoleSlideLinks(f.chapterId, f.actor, applied.receiptId, key, db, now), undoRoleSlideLinks(f.chapterId, f.actor, applied.receiptId, key, db, now)]); expect(results[0]).toEqual(results[1]);
    const before = await state(f.chapterId);
    expect(await undoRoleSlideLinks(f.chapterId, f.actor, applied.receiptId, key, db, now + 25 * 3_600_000)).toEqual(results[0]);
    expect(await undoRoleSlideLinks(f.chapterId, f.actor, applied.receiptId, randomUUID(), db, now + 25 * 3_600_000)).toEqual(results[0]); expect(await state(f.chapterId)).toEqual(before);
  });
  it.each(["metadata", "inactive", "expiry", "claim", "mapping"])("rejects a new Undo after later %s with zero partial restoration", async (kind) => {
    const f = await fixture(); const originalKey = f.slides[2].slideKey;
    await db.roleSlideMapping.create({ data: { chapterId: f.chapterId, roleDefinitionId: f.roles[0].id, slideId: originalKey } });
    const input = await request(f, [{ ...f.operations[0], mode: "replace-confirmed" }], [f.roles[0].id]); const applied = await applyRoleSlideLinks(f.chapterId, f.actor, input, db, now);
    if (kind === "metadata" || kind === "inactive") await db.roleDefinition.update({ where: { id: f.roles[0].id }, data: kind === "metadata" ? { name: "Later edit" } : { isActive: false } });
    if (kind === "claim") await db.roleSlideMapping.create({ data: { chapterId: f.chapterId, roleDefinitionId: f.roles[1].id, slideId: originalKey } });
    if (kind === "mapping") await db.roleSlideMapping.updateMany({ where: { roleDefinitionId: f.roles[0].id }, data: { displayOrder: 99 } });
    const before = await state(f.chapterId); await expect(undoRoleSlideLinks(f.chapterId, f.actor, applied.receiptId, randomUUID(), db, kind === "expiry" ? now + 25 * 3_600_000 : now)).rejects.toMatchObject({ status: 409 }); expect(await state(f.chapterId)).toEqual(before);
  });
});
