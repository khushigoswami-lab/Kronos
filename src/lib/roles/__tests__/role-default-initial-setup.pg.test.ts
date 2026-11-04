// @vitest-environment node
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_ROLES } from "../../role-defaults";
import { provisionChapterOnce } from "../chapter-provisioning";
import { parseChapterProvisioningCommand } from "../chapter-provisioning-contract";
import { getActiveRoleDefaults, initializeRoleDefaultsFromCatalog } from "../role-default-versions";

// Needs its OWN empty database: the first test expects no defaults version at all. Defaults versions can never be
// deleted (database triggers), so a used database must be thrown away, not cleaned.
const testUrl = process.env.BNI_D1_SETUP_TEST_DATABASE_URL;
const fixture = testUrl ? new URL(testUrl) : null;
if (fixture && (fixture.hostname !== "127.0.0.1" || fixture.port !== "55483" || fixture.pathname !== "/bni_d1_setup")) {
  throw new Error("First-time defaults setup PG tests require the explicit isolated fixture on 127.0.0.1:55483/bni_d1_setup");
}
const db = new PrismaClient({ datasources: { db: { url: testUrl ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } });

const command = (label: string) => parseChapterProvisioningCommand({
  creationRequestId: randomUUID(),
  input: { name: `D1 Setup ${label} ${randomUUID()}`, memberBandId: "31-40" },
});
const newUser = (role: string, extra: Record<string, unknown> = {}) => db.user.create({
  data: { email: `d1-${randomUUID()}@fixture.invalid`, passwordHash: "fixture-only", role: role as never, firstName: "D1", lastName: "Fixture", ...extra },
});
const counts = async () => ({
  versions: await db.roleDefaultVersion.count(), templates: await db.roleDefaultTemplate.count(),
  mappings: await db.roleDefaultTemplateSlideMapping.count(), chapters: await db.chapter.count(),
  active: (await db.platformSettings.findUnique({ where: { id: "singleton" } }))?.activeRoleDefaultVersionId ?? null,
});

describe.skipIf(!testUrl).sequential("SETUP-PG first-time defaults setup against isolated PostgreSQL", () => {
  let actorId: string;
  beforeAll(async () => { actorId = (await newUser("SUPER_ADMIN")).id; });
  afterAll(async () => { await db.$disconnect(); });

  it("SETUP-PG starts on an empty database and chapter creation returns 503 while no version is active", async () => {
    expect(await counts()).toEqual({ versions: 0, templates: 0, mappings: 0, chapters: 0, active: null });
    const attempt = command("before");
    await expect(provisionChapterOnce({ prisma: db, command: attempt, authority: { kind: "ADMIN_USER", userId: actorId } }))
      .rejects.toMatchObject({ status: 503, message: "Role defaults have not been configured. Contact the platform administrator and retry creation." });
    expect(await db.chapter.count({ where: { name: attempt.input.name } })).toBe(0);
  });

  it.each([
    ["a Chapter Admin", () => newUser("CHAPTER_ADMIN")],
    ["an inactive Super Admin", () => newUser("SUPER_ADMIN", { status: "INACTIVE" })],
    ["a user id that does not exist", async () => ({ id: randomUUID() })],
  ])("SETUP-PG refuses %s with 403 and writes nothing", async (_label, make) => {
    const before = await counts();
    const user = await make();
    await expect(initializeRoleDefaultsFromCatalog(user.id, db)).rejects.toMatchObject({ status: 403 });
    expect(await counts()).toEqual(before);
    expect(before).toEqual({ versions: 0, templates: 0, mappings: 0, chapters: 0, active: null });
  });

  it("SETUP-PG two parallel first calls create exactly one version 1; the other is refused with 409", async () => {
    const outcomes = await Promise.allSettled([initializeRoleDefaultsFromCatalog(actorId, db), initializeRoleDefaultsFromCatalog(actorId, db)]);
    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    const refused = outcomes.filter((outcome): outcome is PromiseRejectedResult => outcome.status === "rejected");
    expect(refused).toHaveLength(1);
    expect(refused[0].reason).toMatchObject({ status: 409 });
    expect(await db.roleDefaultVersion.count()).toBe(1);
    expect(await db.roleDefaultTemplate.count()).toBe(DEFAULT_ROLES.length);
  });

  it("SETUP-PG version 1 holds the whole role catalog, is active, and records who made it", async () => {
    const active = await getActiveRoleDefaults(db);
    if (!active) throw new Error("Version 1 was not created");
    expect(active.versionNumber).toBe(1);
    expect(active.sourceKind).toBe("CATALOG_STANDARD");
    expect(active.sourceReference).toBe("role-catalog");
    expect(active.templates.map((role) => role.slug).sort()).toEqual(DEFAULT_ROLES.map((role) => role.slug).sort());
    expect(active.templates).toHaveLength(34);
    expect(active.templates.every((role) => role.isEnabled)).toBe(true);
    expect(active.templates.flatMap((role) => role.mappings)).toHaveLength(44);
    expect(active.blueprints).toEqual([]);
    expect(JSON.stringify(active)).not.toMatch(/memberId|assignees|profilePhoto|passwordHash|sourceChapterId/);
    const row = await db.roleDefaultVersion.findUniqueOrThrow({ where: { versionNumber: 1 } });
    expect(row.createdBy).toBe(actorId);
    expect(row.id).toBe(active.versionId);
    const settings = await db.platformSettings.findUniqueOrThrow({ where: { id: "singleton" } });
    expect(settings.activeRoleDefaultVersionId).toBe(active.versionId);
    expect(settings.updatedBy).toBe(actorId);
  });

  it("SETUP-PG chapter creation now succeeds and the new chapter gets exactly the 34 roles and 44 links", async () => {
    const active = await getActiveRoleDefaults(db);
    const created = await provisionChapterOnce({ prisma: db, command: command("after"), authority: { kind: "ADMIN_USER", userId: actorId } });
    expect(created.state).toBe("CREATED");
    expect(created.result.roleCount).toBe(34);
    expect(created.result.mappingCount).toBe(44);
    const chapter = await db.chapter.findUniqueOrThrow({ where: { id: created.result.chapterId } });
    expect(chapter.roleDefaultVersionId).toBe(active?.versionId);
    expect(await db.roleDefinition.count({ where: { chapterId: chapter.id } })).toBe(34);
    expect(await db.roleSlideMapping.count({ where: { chapterId: chapter.id } })).toBe(44);
  });

  it("SETUP-PG a call after setup is refused with 409 and changes nothing", async () => {
    const before = await counts();
    await expect(initializeRoleDefaultsFromCatalog(actorId, db)).rejects.toMatchObject({ status: 409, message: "Role defaults are already configured." });
    expect(await counts()).toEqual(before);
    expect(before.versions).toBe(1);
  });

  it("SETUP-PG versions that exist with no active pointer are also refused with 409 and nothing is created", async () => {
    const active = await getActiveRoleDefaults(db);
    await db.platformSettings.update({ where: { id: "singleton" }, data: { activeRoleDefaultVersionId: null } });
    try {
      await expect(initializeRoleDefaultsFromCatalog(actorId, db)).rejects.toMatchObject({
        status: 409, message: "Role defaults require administrator recovery before initial setup.",
      });
      expect((await counts()).versions).toBe(1);
      expect((await counts()).active).toBeNull();
    } finally {
      await db.platformSettings.update({ where: { id: "singleton" }, data: { activeRoleDefaultVersionId: active?.versionId ?? null } });
    }
    expect((await counts()).active).toBe(active?.versionId);
  });

  it("SETUP-PG version 1 is sealed: a late template cannot be added to it", async () => {
    const active = await getActiveRoleDefaults(db);
    if (!active) throw new Error("Version 1 was not created");
    await expect(db.roleDefaultTemplate.create({ data: { versionId: active.versionId, slug: "late-probe", name: "Late", displayOrder: 99, isEnabled: true, allowMultiple: false, frequency: "TENURE", displayMode: "ROLE_TITLE", maxPerSlide: 1, maxSlidePages: null } }))
      .rejects.toThrow(/sealed|immutable/i);
    expect(await db.roleDefaultTemplate.count({ where: { versionId: active.versionId } })).toBe(34);
  });
});
