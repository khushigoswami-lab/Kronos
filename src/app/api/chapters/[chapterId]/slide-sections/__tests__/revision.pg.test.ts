// @vitest-environment node
import { randomUUID } from "node:crypto";
import { Prisma, PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
const url = process.env.UI_SAVE_DATABASE_URL;
const state = vi.hoisted(() => ({ db: null as PrismaClient | null, userId: "" }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  state.db = new PrismaClient({ datasources: { db: { url: process.env.UI_SAVE_DATABASE_URL ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } });
  return { prisma: state.db };
});
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: state.userId } }) }));
import { GET, POST } from "../../slide-definitions/layout/route";
import { POST as addSection, PATCH, DELETE } from "../route";
const db = () => state.db!;
let chapterId: string, ids: string[];
const params = () => ({ params: Promise.resolve({ chapterId }) });
const req = (body?: unknown) => new NextRequest("http://localhost/layout", body === undefined ? {} : {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
const revision = async () => (await (await GET(req(), params())).json()).revision as string;
const snapshot = async () => ({
  chapter: await db().chapter.findUniqueOrThrow({ where: { id: chapterId } }),
  slides: await db().slideDefinition.findMany({ where: { chapterId }, orderBy: { id: "asc" } }),
});
const positions = (order: string[]) => order.map((id, i) => ({ id, displayOrder: i + 1 }));
const liveOrder = async () => (await db().slideDefinition.findMany({ where: { chapterId, isArchived: false }, orderBy: { displayOrder: "asc" } })).map(s => ({ id: s.id, displayOrder: s.displayOrder }));
function signal() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}

// Hold the first route AFTER its real PostgreSQL chapter lock. Let the second
// route reach that same lock, then observe PostgreSQL's blocked waiter before
// releasing the first. No uncoordinated Promise.all or production test hooks.
async function withChapterBarrier(first: () => Promise<Response>, second: () => Promise<Response>) {
  const held = signal(), waiting = signal(), release = signal();
  let arrivals = 0;
  let holdingPid = 0;
  const monitor = new PrismaClient({ datasources: { db: { url } } });
  const original = db().$transaction.bind(db()) as (fn: (tx: Prisma.TransactionClient) => Promise<unknown>, options?: object) => Promise<unknown>;
  const spy = vi.spyOn(db(), "$transaction").mockImplementation(((fn: (tx: Prisma.TransactionClient) => Promise<unknown>, options?: object) => {
    if (Array.isArray(fn)) return original(fn, options);
    return original(tx => fn(new Proxy(tx, { get(target, property) {
      if (property !== "$queryRaw") return Reflect.get(target, property);
      return async (...args: Parameters<Prisma.TransactionClient["$queryRaw"]>) => {
        const arrival = ++arrivals;
        if (arrival === 2) waiting.resolve();
        const value = await target.$queryRaw(...args);
        if (arrival === 1) {
          const [backend] = await target.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`;
          holdingPid = backend.pid;
          held.resolve(); await release.promise;
        }
        return value;
      };
    } })), options);
  }) as never);
  let one: Promise<Response> | undefined, two: Promise<Response> | undefined;
  try {
    one = first();
    await Promise.race([held.promise, one.then(() => { expect(arrivals, "first writer must acquire the chapter lock").toBeGreaterThan(0); })]);
    two = second();
    await Promise.race([waiting.promise, two.then(() => { expect(arrivals, "second writer must take the same chapter lock").toBeGreaterThan(1); })]);
    const deadline = Date.now() + 3000;
    let blocked = false;
    while (Date.now() < deadline) {
      const [activity] = await monitor.$queryRaw<Array<{ waiting: number }>>`
        SELECT count(*)::int AS waiting FROM pg_stat_activity a
        WHERE ${holdingPid}::int = ANY(pg_blocking_pids(a.pid)) AND a.wait_event_type = 'Lock'
      `;
      if (activity.waiting > 0) { blocked = true; break; }
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    expect(blocked, "PostgreSQL must report the second writer blocked by the first chapter lock").toBe(true);
    release.resolve();
    return await Promise.all([one, two]);
  } finally {
    release.resolve();
    await Promise.allSettled([one, two]);
    spy.mockRestore();
    await monitor.$disconnect();
  }
}


(url ? describe : describe.skip).sequential("SAVE-S3a section revisions", () => {
  beforeAll(async () => {
    const parsed = new URL(url!);
    if (parsed.hostname !== "127.0.0.1" || parsed.pathname !== "/ui_save_fixture" || process.env.UI_SAVE_DISPOSABLE !== "1") throw new Error("Disposable loopback DB required");
    chapterId = (await db().chapter.create({ data: { name: "S2 Fixture", slug: `s2-${randomUUID()}` } })).id;
    const pptModule = await db().module.upsert({ where: { key: "ppt" }, update: {}, create: { key: "ppt", name: "Fixture PPT" } });
    await db().chapterModuleSubscription.create({ data: { chapterId, moduleId: pptModule.id, currentPeriodStart: new Date("2020-01-01"), currentPeriodEnd: new Date("2099-01-01") } });
    state.userId = (await db().user.create({ data: { email: `${randomUUID()}@fixture.invalid`, passwordHash: "unused", firstName: "Fixture", lastName: "Operator", role: "CHAPTER_ADMIN", chapterId } })).id;
    ids = [];
    for (const key of ["a", "b", "c"]) ids.push((await db().slideDefinition.create({ data: { chapterId, slideKey: key, label: key, slideType: "STATIC", section: "One", templateKey: "blank", displayOrder: ids.length + 1 } })).id);
  });
  beforeEach(async () => {
    await db().chapter.update({ where: { id: chapterId }, data: { settings: { slideSections: ["One", "Two"], preserved: true } } });
    for (const [i, id] of ids.entries()) await db().slideDefinition.update({ where: { id }, data: { displayOrder: i + 1, section: i === 2 ? "Two" : "One", isEnabled: true } });
  });
  afterAll(async () => { await db().$disconnect(); });

  const cases = [
    { name: "add", handler: addSection, body: { name: "Empty" } },
    { name: "rename", handler: PATCH, body: { action: "rename", oldName: "One", newName: "First" } },
    { name: "move", handler: PATCH, body: { action: "reorder", orderedSections: ["Two", "One"] } },
    { name: "delete", handler: DELETE, body: { name: "Two" } },
  ] as const;
  it.each(cases)("$name requires expectedRevision and leaves zero writes", async ({ handler, body }) => {
    const before = await snapshot();
    const response = await handler(req(body), params());
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "EXPECTED_REVISION_REQUIRED" });
    expect(await snapshot()).toEqual(before);
  });
  it.each(cases)("stale $name after committed Save returns 409 and zero writes", async ({ handler, body }) => {
    const expectedRevision = await revision();
    expect((await POST(req({ expectedRevision, changes: positions([ids[1], ids[0], ids[2]]) }), params())).status).toBe(200);
    const before = await snapshot();
    const response = await handler(req({ ...body, expectedRevision }), params());
    expect(await snapshot(), "stale section mutation must leave zero writes").toEqual(before);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "STALE_LAYOUT", currentRevision: await revision() });
  });
  it.each(cases)("$name returns the locked revision matching a fresh layout GET", async ({ name, handler, body }) => {
    if (name === "delete") await db().slideDefinition.updateMany({ where: { chapterId }, data: { section: "One" } });
    const expectedRevision = await revision();
    const response = await handler(req({ ...body, expectedRevision }), params());
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.revision).toMatch(/^[a-f0-9]{64}$/);
    expect(result.revision).not.toBe(expectedRevision);
    expect(result.revision).toBe(await revision());
  });
  it.each(["Save first", "section first"])("locked section move: %s rejects the stale loser", async order => {
    const expectedRevision = await revision();
    const save = () => POST(req({ expectedRevision, changes: positions([ids[1], ids[0], ids[2]]) }), params());
    const move = () => PATCH(req({ action: "reorder", orderedSections: ["Two", "One"], expectedRevision }), params());
    const [first, second] = await withChapterBarrier(order === "Save first" ? save : move, order === "Save first" ? move : save);
    expect(first.status).toBe(200);
    expect(second.status).toBe(409);
    expect(await liveOrder()).toEqual(positions(order === "Save first" ? [ids[1], ids[0], ids[2]] : [ids[2], ids[0], ids[1]]));
  });
});
