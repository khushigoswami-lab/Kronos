// @vitest-environment node
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prepareCanonicalRoleDefaultDraft } from "../canonical-default-source";
import { bootstrapCanonicalRoleDefaults, copyActiveRoleDefaults, getActiveRoleDefaults, getRoleDefaultVersion, publishRoleDefaults } from "../role-default-versions";
import type { RoleDefaultSnapshot } from "../default-version-contract";

const testUrl = process.env.BNI_ROLE_DEFAULTS_TEST_DATABASE_URL;
const fixture = testUrl ? new URL(testUrl) : null;
if (fixture && (fixture.hostname !== "127.0.0.1" || fixture.pathname !== "/bni_o_r1")) throw new Error("Role-default PG tests require the explicit isolated O fixture");
const db = new PrismaClient({ datasources: { db: { url: testUrl ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } });
const canonicalSource = {
  roleJson: readFileSync(new URL("./fixtures/canonical-kronos-role-metadata.json", import.meta.url), "utf8"),
  mappingJson: readFileSync(new URL("./fixtures/canonical-kronos-role-mapping-metadata.json", import.meta.url), "utf8"),
};
const draft = prepareCanonicalRoleDefaultDraft(canonicalSource.roleJson, canonicalSource.mappingJson);

describe.skipIf(!testUrl).sequential("role-default versions against isolated PostgreSQL", () => {
  let actorUserId: string;
  let initial: RoleDefaultSnapshot;
  beforeAll(async () => {
    const actor = await db.user.create({ data: { email: `role-defaults-${randomUUID()}@fixture.invalid`, passwordHash: "login-blocked-fixture", role: "SUPER_ADMIN", firstName: "Owned", lastName: "Fixture" } }); actorUserId = actor.id;
  });
  afterAll(async () => { await db.$disconnect(); });
  it("bootstraps all reviewed metadata once and reads the identical immutable snapshot", async () => {
    initial = await bootstrapCanonicalRoleDefaults(canonicalSource, actorUserId, db);
    expect(initial.versionNumber).toBe(1); expect(initial.templates).toHaveLength(67);
    expect(initial.templates.every((role) => role.isEnabled)).toBe(true);
    expect(initial.templates.flatMap((role) => role.mappings)).toHaveLength(52);
    expect(initial.templates.flatMap((role) => role.mappings)).toContainEqual(expect.objectContaining({ slideKey: "slide_70_st_report_2", templateKey: "title_only" }));
    expect(JSON.stringify(initial)).not.toMatch(/memberId|assignees|profilePhoto|passwordHash|sourceChapterId/);
    expect(await getActiveRoleDefaults(db)).toEqual(initial);
    expect(await bootstrapCanonicalRoleDefaults(canonicalSource, actorUserId, db)).toEqual(initial);
    expect(await db.roleDefaultVersion.count()).toBe(1);
  });
  it.each(["template", "mapping", "blueprint"])("rejects a late %s append to an already published version at the database boundary", async (kind) => {
    const active = await getActiveRoleDefaults(db); if (!active) throw new Error("Fixture was not bootstrapped");
    const template = await db.roleDefaultTemplate.findFirstOrThrow({ where: { versionId: active.versionId } });
    await expect(db.$transaction(async (tx) => {
      if (kind === "template") await tx.roleDefaultTemplate.create({ data: { versionId: active.versionId, ...draft.templates[0], mappings: undefined, slug: "late-append-probe" } });
      if (kind === "mapping") await tx.roleDefaultTemplateSlideMapping.create({ data: { versionId: active.versionId, templateId: template.id, slideKey: "late_append_probe", templateKey: "single_person", displayOrder: 1, displayMode: "ROLE_TITLE" } });
      if (kind === "blueprint") await tx.roleDefaultSlideBlueprint.create({ data: { versionId: active.versionId, slideKey: "late_append_probe", name: "Late append", type: "DESIGNATION", displayOrder: 1, config: {} } });
      throw new Error("UNSEALED_SNAPSHOT_ACCEPTED_LATE_APPEND"); // Always roll back this probe.
    })).rejects.toThrow(/immutable|sealed|publication transaction/i);
    expect(await getActiveRoleDefaults(db)).toEqual(active);
  });
  const publicationInput = (snapshot: RoleDefaultSnapshot) => ({
    baseVersionId: snapshot.versionId, sourceManifestHash: snapshot.sourceManifestHash,
    templates: structuredClone(snapshot.templates), blueprints: structuredClone(snapshot.blueprints),
  });
  it("publishes a complete V2 atomically while V1 stays queryable and byte-identical", async () => {
    const request = publicationInput(initial);
    request.templates[0].isEnabled = false;
    request.blueprints.push({ slideKey: "neutral_role_note", name: "Neutral note", type: "DESIGNATION", displayOrder: 999, config: {} });
    request.templates[1].mappings.push({ slideKey: "neutral_role_note", templateKey: "single_person", displayOrder: 999, displayMode: "ROLE_TITLE" });
    const accepted = await publishRoleDefaults(request, actorUserId, db);
    expect(accepted.versionNumber).toBe(2); expect(accepted.versionId).not.toBe(initial.versionId);
    expect(accepted.templates[0].isEnabled).toBe(false);
    expect(accepted.blueprints).toEqual(request.blueprints);
    expect(await getRoleDefaultVersion(initial.versionId, db)).toEqual(initial);
    expect(await getActiveRoleDefaults(db)).toEqual(accepted);
  });
  it("allows only one of two editors from the same baseline to publish", async () => {
    const active = await getActiveRoleDefaults(db); if (!active) throw new Error("No active fixture version");
    const oldCount = await db.roleDefaultVersion.count();
    const one = publicationInput(active); one.templates[1].name = "Editor One";
    const two = publicationInput(active); two.templates[1].name = "Editor Two";
    const outcomes = await Promise.allSettled([publishRoleDefaults(one, actorUserId, db), publishRoleDefaults(two, actorUserId, db)]);
    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    const failure = outcomes.find((outcome) => outcome.status === "rejected") as PromiseRejectedResult;
    expect(failure.reason).toMatchObject({ status: 409 });
    expect(await db.roleDefaultVersion.count()).toBe(oldCount + 1);
    expect(await getRoleDefaultVersion(initial.versionId, db)).toEqual(initial);
  });
  it("rejects stale, forged-origin and invalid snapshots without a version or pointer change", async () => {
    const active = await getActiveRoleDefaults(db); if (!active) throw new Error("No active fixture version");
    const oldCount = await db.roleDefaultVersion.count();
    await expect(publishRoleDefaults(publicationInput(initial), actorUserId, db)).rejects.toMatchObject({ status: 409 });
    await expect(publishRoleDefaults({ ...publicationInput(active), sourceManifestHash: "f".repeat(64) }, actorUserId, db)).rejects.toMatchObject({ status: 400 });
    await expect(publishRoleDefaults({ ...publicationInput(active), templates: [...active.templates, active.templates[0]] }, actorUserId, db)).rejects.toThrow();
    expect(await getActiveRoleDefaults(db)).toEqual(active); expect(await db.roleDefaultVersion.count()).toBe(oldCount);
  });
  it("rechecks live SA policy inside the publication transaction", async () => {
    const active = await getActiveRoleDefaults(db); if (!active) throw new Error("No active fixture version");
    const oldCount = await db.roleDefaultVersion.count(); await db.user.update({ where: { id: actorUserId }, data: { status: "INACTIVE" } });
    try { await expect(publishRoleDefaults(publicationInput(active), actorUserId, db)).rejects.toMatchObject({ status: 403 }); }
    finally { await db.user.update({ where: { id: actorUserId }, data: { status: "ACTIVE" } }); }
    expect(await getActiveRoleDefaults(db)).toEqual(active); expect(await db.roleDefaultVersion.count()).toBe(oldCount);
  });
  it("copies enabled policies, exact maps and neutral blueprints into independent new-chapter rows with no assignees", async () => {
    const active = await getActiveRoleDefaults(db); if (!active) throw new Error("No active fixture version");
    const result = await db.$transaction(async (tx) => {
      const chapter = await tx.chapter.create({ data: { name: "Owned O copy", slug: `o-copy-${randomUUID()}`, settings: { fixtureOwner: "calendar_integrity.o.r1" } } });
      return { chapterId: chapter.id, copied: await copyActiveRoleDefaults(tx, chapter.id) };
    });
    const roles = await db.roleDefinition.findMany({ where: { chapterId: result.chapterId }, include: { slideMappings: true } });
    const enabled = active.templates.filter((role) => role.isEnabled);
    expect(roles).toHaveLength(enabled.length); expect(result.copied.versionId).toBe(active.versionId);
    for (const policy of enabled) {
      const role = roles.find((row) => row.slug === policy.slug); expect(role).toBeDefined();
      expect(role).toMatchObject({ name: policy.name, displayOrder: policy.displayOrder, frequency: policy.frequency, allowMultiple: policy.allowMultiple, displayMode: policy.displayMode, maxPerSlide: policy.maxPerSlide, maxSlidePages: policy.maxSlidePages, isActive: true, defaultTemplateSlug: policy.slug, mappingRevision: 0 });
      expect(role?.id).not.toBe((await db.roleDefaultTemplate.findUniqueOrThrow({ where: { versionId_slug: { versionId: active.versionId, slug: policy.slug } } })).id);
      expect(role?.slideMappings.map((mapping) => ({ slideKey: mapping.slideId, templateKey: mapping.templateKey, displayMode: mapping.displayMode, displayOrder: mapping.displayOrder })).sort((a, b) => a.slideKey.localeCompare(b.slideKey))).toEqual([...policy.mappings].sort((a, b) => a.slideKey.localeCompare(b.slideKey)));
    }
    expect((await db.chapter.findUniqueOrThrow({ where: { id: result.chapterId } })).roleDefaultVersionId).toBe(active.versionId);
    expect(await db.chapterDesignation.count({ where: { chapterId: result.chapterId } })).toBe(0);
    const blueprint = await db.slideDefinition.findUnique({ where: { chapterId_slideKey: { chapterId: result.chapterId, slideKey: "neutral_role_note" } } });
    expect(blueprint).toMatchObject({ slideType: "DESIGNATION", config: {}, masterLayoutId: null, isCustom: true });
    const local = roles[0]; await db.roleDefinition.update({ where: { id: local.id }, data: { name: "Independent local change" } });
    expect(await getActiveRoleDefaults(db)).toEqual(active);
    const oldRoles = await db.roleDefinition.findMany({ where: { chapterId: result.chapterId }, include: { slideMappings: true }, orderBy: { id: "asc" } });
    const reduced = publicationInput(active); reduced.templates = reduced.templates.slice(1);
    await publishRoleDefaults(reduced, actorUserId, db);
    expect(await db.roleDefinition.findMany({ where: { chapterId: result.chapterId }, include: { slideMappings: true }, orderBy: { id: "asc" } })).toEqual(oldRoles);
  });
  it("rolls back the new chapter, mappings and provenance when creation fails after copy", async () => {
    const slug = `o-rollback-${randomUUID()}`;
    await expect(db.$transaction(async (tx) => {
      const chapter = await tx.chapter.create({ data: { name: "Owned rollback", slug } });
      await copyActiveRoleDefaults(tx, chapter.id); throw new Error("Forced business rollback");
    })).rejects.toThrow("Forced business rollback");
    expect(await db.chapter.findUnique({ where: { slug } })).toBeNull();
    expect(await db.roleSlideMapping.count({ where: { chapter: { slug } } })).toBe(0);
  });
  it("refuses even an empty historical chapter as a copy target", async () => {
    const chapter = await db.chapter.create({ data: { name: "Historical zero roles", slug: `o-existing-${randomUUID()}`, createdAt: new Date("2020-01-01T00:00:00Z") } });
    await expect(db.$transaction((tx) => copyActiveRoleDefaults(tx, chapter.id))).rejects.toThrow(/new chapter|creation transaction/i);
    expect(await db.roleDefinition.count({ where: { chapterId: chapter.id } })).toBe(0);
    expect((await db.chapter.findUniqueOrThrow({ where: { id: chapter.id } })).roleDefaultVersionId).toBeNull();
  });
  it("replaying initial setup after later publication cannot reset active defaults", async () => {
    const active = await getActiveRoleDefaults(db);
    expect(await bootstrapCanonicalRoleDefaults(canonicalSource, actorUserId, db)).toEqual(initial);
    expect(await getActiveRoleDefaults(db)).toEqual(active);
  });
});
