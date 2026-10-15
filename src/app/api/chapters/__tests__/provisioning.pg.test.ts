// @vitest-environment node
// Synthetic auth only; route authorization, Prisma, provisioning and PostgreSQL are real.
import { createHash, randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { createRoleDefaultManifestHash } from "@/lib/roles/role-default-manifest";
import { roleDefaultDraftSchema } from "@/lib/roles/role-default-validation";
import { copyActiveRoleDefaults, RoleDefaultError } from "@/lib/roles/role-default-versions";
import { provisionChapterOnce } from "@/lib/roles/chapter-provisioning";
import { parseChapterProvisioningCommand } from "@/lib/roles/chapter-provisioning-contract";
import { POST } from "../route";

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: session.userId } }) }));

const fixtureUrl = process.env.BNI_S17_TEST_DATABASE_URL;
let fixtureSchema = "public";
if (fixtureUrl) {
  const target = new URL(fixtureUrl);
  fixtureSchema = target.searchParams.get("schema") ?? "public";
  if (target.hostname !== "127.0.0.1" || target.port !== "55471"
    || target.pathname !== "/s17_chapter_provisioning_20261015"
    || target.username !== "s17_fixture" || target.password
    || !/^(public|s17_[a-z0-9_]+)$/.test(fixtureSchema)
    || [...target.searchParams.keys()].some(key => key !== "schema")
    || process.env.DATABASE_URL !== fixtureUrl) {
    throw new Error("S1.7 requires its dedicated passwordless loopback PostgreSQL database");
  }
}

const ownerRequest = {
  name: "QA Test", membershipFee: 1, currency: "INR", timezone: "Asia/Kolkata",
  meetingDay: "WEDNESDAY", memberBandId: "under-30",
};

async function post(body: unknown) {
  return POST(new NextRequest("http://127.0.0.1/api/chapters", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }));
}

describe.skipIf(!fixtureUrl).sequential("S1.7 chapter creation through real route and PostgreSQL", () => {
  let adminId: string;
  let defaultVersionId: string;

  beforeAll(async () => {
    const identity = await prisma.$queryRaw<{ database: string; host: string; port: number; schema: string }[]>`
      SELECT current_database() AS database, host(inet_server_addr()) AS host, inet_server_port() AS port, current_schema() AS schema`;
    expect(identity).toEqual([{ database: "s17_chapter_provisioning_20261015", host: "127.0.0.1", port: 55471, schema: fixtureSchema }]);
    const admin = await prisma.user.create({ data: {
      email: `s17-${randomUUID()}@fixture.invalid`, passwordHash: "synthetic-disabled-login",
      firstName: "Synthetic", lastName: "Administrator", role: "SUPER_ADMIN",
    } });
    adminId = admin.id;
    session.userId = adminId;
  });
  afterAll(async () => { await prisma.$disconnect(); });

  async function installSyntheticDefaults() {
    const draft = roleDefaultDraftSchema.parse({
      sourceManifestHash: createHash("sha256").update("S1.7 synthetic defaults").digest("hex"),
      templates: [{ slug: "synthetic-presenter", name: "Synthetic Presenter", displayOrder: 1,
        isEnabled: true, allowMultiple: false, frequency: "WEEKLY", displayMode: "ROLE_TITLE",
        maxPerSlide: 1, maxSlidePages: null,
        mappings: [{ slideKey: "slide_03_success_story", displayOrder: 1, displayMode: "ROLE_TITLE", templateKey: "single_person" }],
      }], blueprints: [],
    });
    const version = await prisma.roleDefaultVersion.create({ data: {
      versionNumber: 1, createdBy: adminId, sourceKind: "S17_SYNTHETIC", sourceReference: "s17-local-only",
      sourceManifestHash: draft.sourceManifestHash, manifestHash: createRoleDefaultManifestHash(draft),
    } });
    defaultVersionId = version.id;
    const { mappings, ...template } = draft.templates[0];
    const role = await prisma.roleDefaultTemplate.create({ data: { ...template, versionId: version.id } });
    await prisma.roleDefaultTemplateSlideMapping.createMany({ data: mappings.map(mapping => ({ ...mapping, versionId: version.id, templateId: role.id })) });
    await prisma.platformSettings.upsert({ where: { id: "singleton" },
      create: { id: "singleton", activeRoleDefaultVersionId: version.id },
      update: { activeRoleDefaultVersionId: version.id },
    });
  }

  it.each(["absent settings", "null active pointer"])("returns actionable 503 for empty defaults with %s and rolls back all provisioning writes", async state => {
    if (state === "null active pointer") await prisma.platformSettings.create({ data: { id: "singleton" } });
    expect(await prisma.roleDefaultVersion.count()).toBe(0);
    expect(await prisma.roleDefaultTemplate.count()).toBe(0);
    const settingsBefore = await prisma.platformSettings.findMany();
    const before = await counts();
    const message = "Role defaults have not been configured. Contact the platform administrator and retry creation.";
    // The service exposes the typed cause; the route must preserve its safe status/message.
    await expect(provisionChapterOnce({ prisma,
      command: parseChapterProvisioningCommand({ creationRequestId: randomUUID(), input: ownerRequest }),
      authority: { kind: "ADMIN_USER", userId: adminId },
    })).rejects.toBeInstanceOf(RoleDefaultError);
    expect(await counts()).toEqual(before);
    const response = await post(ownerRequest);
    const body = await response.json();
    console.info("S1.7 empty defaults", state, response.status, JSON.stringify(body));
    expect(await counts()).toEqual(before);
    expect(await prisma.platformSettings.findMany()).toEqual(settingsBefore);
    expect(await prisma.roleDefaultVersion.count()).toBe(0);
    expect(await prisma.roleDefaultTemplate.count()).toBe(0);
    expect(response.status).toBe(503);
    expect(body).toEqual({ error: message });
  });

  it("creates the exact owner request as one ACTIVE qa-test with copied defaults and no assignments", async () => {
    await installSyntheticDefaults();
    const response = await post(ownerRequest);
    const body = await response.json();
    console.info("S1.7 exact owner response", response.status, JSON.stringify(body));
    expect(response.status).toBe(201);
    expect(body.data).toMatchObject({ name: "QA Test", membershipFee: "1", currency: "INR",
      timezone: "Asia/Kolkata", meetingDay: "WEDNESDAY",
      slug: "qa-test", status: "ACTIVE", seatCeiling: 30, roleDefaultVersionId: defaultVersionId,
      settings: { requireProfileOtp: true }, _count: { members: 0, users: 0 },
    });
    expect(await prisma.chapter.count({ where: { name: "QA Test" } })).toBe(1);
    expect(await prisma.roleDefinition.findMany({ where: { chapterId: body.data.id }, select: { slug: true, defaultTemplateSlug: true } }))
      .toEqual([{ slug: "synthetic-presenter", defaultTemplateSlug: "synthetic-presenter" }]);
    expect(await prisma.roleSlideMapping.count({ where: { chapterId: body.data.id } })).toBe(1);
    expect(await prisma.slideDefinition.count({ where: { chapterId: body.data.id } })).toBeGreaterThan(0);
    expect(await prisma.chapterDesignation.count({ where: { chapterId: body.data.id } })).toBe(0);
    expect(await prisma.chapterProvisioningReceipt.count({ where: { chapterId: body.data.id } })).toBe(1);
    expect(await prisma.chapterProvisioningNotification.count({ where: { receipt: { chapterId: body.data.id }, status: "PENDING" } })).toBe(1);
  });

  it("replays an explicit request ID and rejects a changed request without another chapter", async () => {
    const request = { ...ownerRequest, name: "S17 Replay", creationRequestId: randomUUID() };
    const first = await post(request);
    expect(first.status).toBe(201);
    const created = await first.json();
    const replay = await post(request);
    expect(replay.status).toBe(200);
    expect((await replay.json()).data.id).toBe(created.data.id);
    expect((await post({ ...request, membershipFee: 2 })).status).toBe(409);
    expect(await prisma.chapter.count({ where: { name: request.name } })).toBe(1);
    expect(await prisma.chapterProvisioningReceipt.count({ where: { requestId: request.creationRequestId } })).toBe(1);
    expect(await prisma.chapterProvisioningNotification.count({ where: { receipt: { requestId: request.creationRequestId } } })).toBe(1);
  });

  it("serializes concurrent same-ID route requests into one creation and one replay", async () => {
    const request = { ...ownerRequest, name: "S17 Concurrent", creationRequestId: randomUUID() };
    const responses = await Promise.all([post(request), post(request)]);
    expect(responses.map(response => response.status).sort()).toEqual([200, 201]);
    const bodies = await Promise.all(responses.map(response => response.json()));
    expect(bodies[0].data.id).toBe(bodies[1].data.id);
    expect(await prisma.chapter.count({ where: { name: request.name } })).toBe(1);
    expect(await prisma.chapterProvisioningReceipt.count({ where: { requestId: request.creationRequestId } })).toBe(1);
    expect(await prisma.chapterProvisioningNotification.count({ where: { receipt: { requestId: request.creationRequestId } } })).toBe(1);
  });

  it("preserves active slug suffixing and inactive slug reclamation", async () => {
    const active = await prisma.chapter.create({ data: { name: "S17 Active Slug", slug: "s17-active-slug" } });
    const response = await post({ ...ownerRequest, name: active.name });
    expect(response.status).toBe(201);
    expect((await response.json()).data.slug).toMatch(/^s17-active-slug-[a-z0-9]+$/);
    expect((await prisma.chapter.findUniqueOrThrow({ where: { id: active.id } })).slug).toBe("s17-active-slug");
    const inactive = await prisma.chapter.create({ data: { name: "S17 Inactive Slug", slug: "s17-inactive-slug", status: "INACTIVE" } });
    const replacement = await post({ ...ownerRequest, name: inactive.name });
    expect(replacement.status).toBe(201);
    expect((await replacement.json()).data.slug).toBe("s17-inactive-slug");
    expect((await prisma.chapter.findUniqueOrThrow({ where: { id: inactive.id } })).slug).not.toBe("s17-inactive-slug");
  });

  it("rolls back chapter, copied defaults, receipt and notification after a real SQL failure", async () => {
    const before = await counts();
    await prisma.$executeRawUnsafe('CREATE SEQUENCE s17_failure_reached');
    await prisma.$executeRawUnsafe(`CREATE FUNCTION s17_fail_notification() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN PERFORM nextval('s17_failure_reached'); RAISE EXCEPTION 'S1.7 synthetic notification failure'; END $$`);
    await prisma.$executeRawUnsafe(`CREATE TRIGGER s17_fail_notification BEFORE INSERT ON "ChapterProvisioningNotification"
      FOR EACH ROW EXECUTE FUNCTION s17_fail_notification()`);
    try {
      const response = await post({ ...ownerRequest, name: "S17 Rollback" });
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: "Internal server error" });
      // Sequence increments survive rollback, proving the late SQL failure was reached.
      expect(await prisma.$queryRawUnsafe('SELECT is_called FROM s17_failure_reached')).toEqual([{ is_called: true }]);
      expect(await prisma.chapter.count({ where: { name: "S17 Rollback" } })).toBe(0);
      expect(await counts()).toEqual(before);
    } finally {
      await prisma.$executeRawUnsafe('DROP TRIGGER s17_fail_notification ON "ChapterProvisioningNotification"');
      await prisma.$executeRawUnsafe('DROP FUNCTION s17_fail_notification()');
      await prisma.$executeRawUnsafe('DROP SEQUENCE s17_failure_reached');
    }
  });

  it("preserves a real role-default 409 and rolls back the rejected creation", async () => {
    const before = await counts();
    await prisma.$executeRawUnsafe(`CREATE FUNCTION s17_stale_chapter() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN NEW."createdAt" := '2000-01-01'::timestamp; RETURN NEW; END $$`);
    await prisma.$executeRawUnsafe(`CREATE TRIGGER s17_stale_chapter BEFORE INSERT ON "Chapter"
      FOR EACH ROW EXECUTE FUNCTION s17_stale_chapter()`);
    try {
      const response = await post({ ...ownerRequest, name: "S17 Role Conflict" });
      const body = await response.json();
      console.info("S1.7 role-default conflict", response.status, JSON.stringify(body));
      expect(await counts()).toEqual(before);
      expect(response.status).toBe(409);
      expect(body).toEqual({ error: "Role defaults can be copied only to a new chapter in its creation transaction." });
    } finally {
      await prisma.$executeRawUnsafe('DROP TRIGGER s17_stale_chapter ON "Chapter"');
      await prisma.$executeRawUnsafe('DROP FUNCTION s17_stale_chapter()');
    }
  });

  it("denies non-SA, inactive and activation-pending users and preserves validation 400", async () => {
    const before = await counts();
    for (const change of [{ role: "CHAPTER_ADMIN" as const }, { status: "INACTIVE" as const }, { activationPending: true }]) {
      const user = await prisma.user.create({ data: {
        email: `s17-denied-${randomUUID()}@fixture.invalid`, passwordHash: "synthetic-disabled-login",
        firstName: "Synthetic", lastName: "Denied", role: "SUPER_ADMIN", ...change,
      } });
      session.userId = user.id;
      expect((await post(ownerRequest)).status).toBe(403);
    }
    session.userId = "";
    expect((await post(ownerRequest)).status).toBe(401);
    session.userId = adminId;
    expect((await post({ ...ownerRequest, name: "Q" })).status).toBe(400);
    expect((await post({ ...ownerRequest, memberBandId: "invalid" })).status).toBe(400);
    expect(await counts()).toEqual(before);
  });

  it.each(["UTC", "Asia/Kolkata", "America/New_York"])("copies defaults for a fresh chapter in a %s SQL session", async timezone => {
    const chapter = await prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT set_config('TimeZone', ${timezone}, true)`;
      const created = await tx.chapter.create({ data: { name: "S17 Timezone", slug: `s17-timezone-${randomUUID()}` } });
      const copied = await copyActiveRoleDefaults(tx, created.id);
      expect(copied).toMatchObject({ versionId: defaultVersionId, roleCount: 1, mappingCount: 1 });
      return created;
    });
    expect((await prisma.chapter.findUniqueOrThrow({ where: { id: chapter.id } })).roleDefaultVersionId).toBe(defaultVersionId);
  });

  it.each(["UTC", "Asia/Kolkata", "America/New_York"])("still rejects an old chapter updated in a %s SQL session", async timezone => {
    const chapter = await prisma.chapter.create({ data: {
      name: "S17 Old Chapter", slug: `s17-old-${randomUUID()}`, createdAt: new Date("2000-01-01T00:00:00Z"),
    } });
    await expect(prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT set_config('TimeZone', ${timezone}, true)`;
      await tx.chapter.update({ where: { id: chapter.id }, data: { name: "S17 Old Updated" } });
      return copyActiveRoleDefaults(tx, chapter.id);
    })).rejects.toMatchObject({ status: 409 });
    expect(await prisma.roleDefinition.count({ where: { chapterId: chapter.id } })).toBe(0);
    expect((await prisma.chapter.findUniqueOrThrow({ where: { id: chapter.id } })).roleDefaultVersionId).toBeNull();
  });

  it("requires same-transaction xmin even when a committed chapter passes the timestamp guard", async () => {
    const chapter = await prisma.chapter.create({ data: {
      name: "S17 Previously Committed", slug: `s17-committed-${randomUUID()}`,
      createdAt: new Date("2100-01-01T00:00:00Z"),
    } });
    const before = await counts();
    await expect(prisma.$transaction(async tx => {
      const guard = await tx.$queryRaw<{ fresh: boolean; inserted: boolean }[]>`
        SELECT ("createdAt" >= date_trunc('milliseconds', transaction_timestamp() AT TIME ZONE 'UTC')) AS fresh,
          (xmin::text::bigint = (txid_current() % 4294967296)) AS inserted
        FROM "Chapter" WHERE "id" = ${chapter.id}`;
      expect(guard).toEqual([{ fresh: true, inserted: false }]);
      return copyActiveRoleDefaults(tx, chapter.id);
    })).rejects.toBeInstanceOf(RoleDefaultError);
    expect(await counts()).toEqual(before);
    expect((await prisma.chapter.findUniqueOrThrow({ where: { id: chapter.id } })).roleDefaultVersionId).toBeNull();
  });
});

async function counts() {
  return Promise.all([
    prisma.chapter.count(), prisma.roleDefinition.count(), prisma.roleSlideMapping.count(),
    prisma.slideDefinition.count(), prisma.chapterProvisioningReceipt.count(), prisma.chapterProvisioningNotification.count(),
  ]);
}
