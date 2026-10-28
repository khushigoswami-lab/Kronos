// @vitest-environment node
import { randomUUID } from "node:crypto";
import { Prisma, PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const url = process.env.UI_SAVE_DATABASE_URL;
const state = vi.hoisted(() => ({ db: null as PrismaClient | null, userId: null as string | null }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  state.db = new PrismaClient({ datasources: { db: { url: process.env.UI_SAVE_DATABASE_URL ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } });
  return { prisma: state.db };
});
// Only the session transport is substituted; authorization runs for real against the fixture rows.
vi.mock("@/lib/auth", () => ({ auth: async () => state.userId ? ({ user: { id: state.userId } }) : null }));
const assets = vi.hoisted(() => ({ deleteAssetFiles: vi.fn(async () => ({ failed: [] })) }));
vi.mock("@/lib/slide-content-assets", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/slide-content-assets")>()), deleteAssetFiles: assets.deleteAssetFiles,
}));
import { PUT } from "../route";

const suite = url ? describe : describe.skip;
const db = () => state.db!;
let chapterId: string, adminId: string, slideId: string, statsId: string;
const put = (id: string, body: unknown) => PUT(new NextRequest(`http://localhost/api/chapters/${chapterId}/slide-definitions/${id}`, {
  method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
}), { params: Promise.resolve({ chapterId, slideId: id }) });
const NEW_CONTENT = { title: "New", image: "/uploads/slide-content/new.png" };
function signal() { let resolve!: () => void; const promise = new Promise<void>((done) => { resolve = done; }); return { promise, resolve }; }

// A second connection holds the Chapter lock (like a layout writer). Start the note, prove PostgreSQL reports it
// blocked behind that lock, then run `whileHeld` inside the holder's transaction and commit.
async function noteWhileChapterLocked(body: unknown, whileHeld: (tx: Prisma.TransactionClient) => Promise<void>) {
  const holder = new PrismaClient({ datasources: { db: { url } } });
  const monitor = new PrismaClient({ datasources: { db: { url } } });
  const held = signal(), release = signal();
  let holdingPid = 0;
  let holding: Promise<void> | undefined, note: Promise<Response> | undefined;
  try {
    holding = holder.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR NO KEY UPDATE`;
      const [backend] = await tx.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`;
      holdingPid = backend.pid;
      held.resolve();
      await release.promise;
      await whileHeld(tx);
    }, { timeout: 15_000 });
    await held.promise;
    note = put(slideId, body);
    let blocked = false;
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
      const [activity] = await monitor.$queryRaw<Array<{ waiting: number }>>`
        SELECT count(*)::int AS waiting FROM pg_stat_activity a
        WHERE ${holdingPid}::int = ANY(pg_blocking_pids(a.pid)) AND a.wait_event_type = 'Lock'`;
      if (activity.waiting > 0) { blocked = true; break; }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    release.resolve();
    await holding;
    return { blocked, response: await note };
  } finally {
    release.resolve();
    await Promise.allSettled([holding, note].filter((p): p is Promise<never> => p !== undefined));
    await holder.$disconnect();
    await monitor.$disconnect();
  }
}
const noteRow = () => db().slideDefinition.findUniqueOrThrow({ where: { id: slideId } });

suite.sequential("NOTE-PG description-only writes on a real disposable PostgreSQL", () => {
  beforeAll(async () => {
    const parsed = new URL(url!);
    if (parsed.hostname !== "127.0.0.1" || parsed.pathname !== "/ui_save_fixture" || process.env.UI_SAVE_DISPOSABLE !== "1") {
      throw new Error("UI-SAVE disposable loopback database required");
    }
    chapterId = (await db().chapter.create({ data: { name: "Note Fixture", slug: `note-${randomUUID()}` } })).id;
    const pptModule = await db().module.upsert({ where: { key: "ppt" }, update: {}, create: { key: "ppt", name: "Fixture PPT" } });
    const subscriptionEnd = new Date(); subscriptionEnd.setUTCFullYear(subscriptionEnd.getUTCFullYear() + 1);
    await db().chapterModuleSubscription.create({ data: { chapterId, moduleId: pptModule.id, currentPeriodStart: new Date(0), currentPeriodEnd: subscriptionEnd } });
    adminId = (await db().user.create({ data: { email: `${randomUUID()}@fixture.invalid`, passwordHash: "unused-fixture",
      firstName: "Fixture", lastName: "Admin", role: "CHAPTER_ADMIN", chapterId } })).id;
    const make = (slideKey: string, displayOrder: number) => db().slideDefinition.create({ data: {
      chapterId, slideKey, label: slideKey, slideType: "STATIC", section: "One", templateKey: "blank", displayOrder } });
    slideId = (await make(`note_${randomUUID()}`, 1)).id;
    statsId = (await make("slide_28_global_stats", 2)).id;
  });
  beforeEach(async () => {
    state.userId = adminId;
    assets.deleteAssetFiles.mockClear();
    await db().user.update({ where: { id: adminId }, data: { status: "ACTIVE" } });
    await db().slideDefinition.update({ where: { id: slideId }, data: { config: { title: "Old" }, isArchived: false, archivedAt: null, archiveBatchId: null } });
  });
  afterAll(async () => { await db().$disconnect(); });

  it("NOTE-PG adding a note while another editor holds the chapter keeps their newer content", async () => {
    const { blocked, response } = await noteWhileChapterLocked(
      { description: "VP" },
      (tx) => tx.slideDefinition.update({ where: { id: slideId }, data: { config: NEW_CONTENT } }).then(() => undefined),
    );
    expect(blocked, "the note must wait on the Chapter lock").toBe(true);
    expect(response.status).toBe(200);
    expect((await noteRow()).config).toEqual({ ...NEW_CONTENT, description: "VP" });
    expect(assets.deleteAssetFiles).not.toHaveBeenCalled();
  });

  it("NOTE-PG removing a note while another editor holds the chapter keeps their newer content", async () => {
    await db().slideDefinition.update({ where: { id: slideId }, data: { config: { title: "Old", description: "Old note" } } });
    const { blocked, response } = await noteWhileChapterLocked(
      { description: null },
      (tx) => tx.slideDefinition.update({ where: { id: slideId }, data: { config: { ...NEW_CONTENT, description: "Old note" } } }).then(() => undefined),
    );
    expect(blocked, "the note must wait on the Chapter lock").toBe(true);
    expect(response.status).toBe(200);
    expect((await noteRow()).config).toEqual(NEW_CONTENT);
    expect(assets.deleteAssetFiles).not.toHaveBeenCalled();
  });

  it("NOTE-PG a competing archive wins over a waiting note", async () => {
    const batch = randomUUID();
    const { blocked, response } = await noteWhileChapterLocked(
      { description: "VP" },
      (tx) => tx.slideDefinition.update({ where: { id: slideId }, data: { isArchived: true, archivedAt: new Date(), archiveBatchId: batch } }).then(() => undefined),
    );
    expect(blocked, "the note must wait on the Chapter lock").toBe(true);
    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe("SLIDE_ARCHIVED");
    const row = await noteRow();
    expect(row.isArchived).toBe(true);
    expect(row.archiveBatchId).toBe(batch);
    expect(row.config).toEqual({ title: "Old" });
    expect(assets.deleteAssetFiles).not.toHaveBeenCalled();
  });

  it("NOTE-PG access is rechecked after the lock", async () => {
    const { blocked, response } = await noteWhileChapterLocked(
      { description: "VP" },
      (tx) => tx.user.update({ where: { id: adminId }, data: { status: "INACTIVE" } }).then(() => undefined),
    );
    expect(blocked, "the note must wait on the Chapter lock").toBe(true);
    expect(response.status).toBe(403);
    expect((await noteRow()).config).toEqual({ title: "Old" });
    expect(assets.deleteAssetFiles).not.toHaveBeenCalled();
  });

  it("NOTE-PG a note on a stats slide keeps stats, revision and history", async () => {
    const initRes = await put(statsId, {
      expectedRevision: 0,
      config: { hasOverride: true, title: "Global Stats Fixture", stats: [{ value: "1", label: "Chapters" }] },
    });
    expect(initRes.status).toBe(200);
    const before = await db().slideDefinition.findUniqueOrThrow({ where: { id: statsId } });
    expect(before.statsConfigVersion).toBe(1);
    const [histBefore] = await db().$queryRaw<Array<{ n: number }>>`SELECT count(*)::int AS n FROM "StatsChangeHistory" WHERE "slideDefinitionId" = ${statsId}`;
    expect(histBefore.n).toBe(1);

    for (const description of ["VP", null] as const) {
      const res = await put(statsId, { description });
      expect(res.status).toBe(200);
      const current = await db().slideDefinition.findUniqueOrThrow({ where: { id: statsId } });
      const { description: gotDesc, ...rest } = current.config as Record<string, unknown>;
      expect(rest).toEqual(before.config);
      if (description === "VP") {
        expect(gotDesc).toBe("VP");
      } else {
        expect(Object.hasOwn(current.config as Record<string, unknown>, "description")).toBe(false);
      }
      expect(current.statsConfigVersion).toBe(1);
    }

    const afterNotes = await db().slideDefinition.findUniqueOrThrow({ where: { id: statsId } });
    const staleRes = await put(statsId, {
      expectedRevision: 0,
      config: { hasOverride: true, title: "Stale Fixture", stats: [{ value: "2", label: "Chapters" }] },
    });
    expect(staleRes.status).toBe(409);
    expect((await staleRes.json()).code).toBe("STATS_VERSION_CONFLICT");
    expect(await db().slideDefinition.findUniqueOrThrow({ where: { id: statsId } })).toEqual(afterNotes);

    const [histAfter] = await db().$queryRaw<Array<{ n: number }>>`SELECT count(*)::int AS n FROM "StatsChangeHistory" WHERE "slideDefinitionId" = ${statsId}`;
    expect(histAfter.n).toBe(1);
    expect(assets.deleteAssetFiles).not.toHaveBeenCalled();
  });
});

