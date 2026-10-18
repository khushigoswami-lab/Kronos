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
import { GET, POST } from "../../layout/route";
import { PUT } from "../route";
import { PATCH } from "../../../slide-sections/route";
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


(url ? describe : describe.skip).sequential("SAVE-S2 guarded legacy reorder", () => {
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
  const legacy = async (route: string, guard: object) => route === "slides"
    ? PUT(req({ orderedIds: ids, ...guard }), params())
    : PATCH(req({ action: "reorder", orderedSections: ["Two", "One"], expectedRevision: await revision(), ...guard }), params());
  it.each(["slides", "sections"])("stale %s baseOrder after committed Save refuses with zero writes", async route => {
    expect((await POST(req({ expectedRevision: await revision(), changes: positions([ids[1], ids[0], ids[2]]) }), params())).status).toBe(200);
    const before = await snapshot();
    const response = await legacy(route, { baseOrder: ids });
    expect(await snapshot(), "stale baseOrder must leave zero writes").toEqual(before);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "STALE_LAYOUT", currentRevision: await revision() });
  });
  it.each(["slides", "sections"])("stale %s expectedRevision after committed Save refuses with zero writes", async route => {
    const expectedRevision = await revision();
    expect((await POST(req({ expectedRevision, changes: positions([ids[1], ids[0], ids[2]]) }), params())).status).toBe(200);
    const before = await snapshot();
    const response = await legacy(route, { expectedRevision });
    expect(await snapshot(), "stale expectedRevision must leave zero writes").toEqual(before);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "STALE_LAYOUT", currentRevision: await revision() });
  });
  it.each([["One", "One", "Two"], [" One ", "oNe", "Two"]])("duplicate sections %j return 400 and zero writes", async (...orderedSections) => {
    const before = await snapshot();
    const response = await PATCH(req({ action: "reorder", orderedSections, expectedRevision: await revision() }), params());
    expect(await snapshot(), "duplicate sections must leave zero writes").toEqual(before);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/duplicate.*one/i);
  });
  it("valid section reorder emits each slide once in contiguous positions", async () => {
    expect((await PATCH(req({ action: "reorder", orderedSections: ["Two", "One"], expectedRevision: await revision(), baseOrder: ids }), params())).status).toBe(200);
    expect(await liveOrder()).toEqual(positions([ids[2], ids[0], ids[1]]));
  });
  it.each(["slides", "sections"])("%s Chapter lock permits history FK KEY SHARE before slide writes", async route => {
    const monitor = new PrismaClient({ datasources: { db: { url } } });
    const original = db().$transaction.bind(db()) as (fn: (tx: Prisma.TransactionClient) => Promise<unknown>, options?: object) => Promise<unknown>;
    let shared = false;
    const spy = vi.spyOn(db(), "$transaction").mockImplementation(((fn: (tx: Prisma.TransactionClient) => Promise<unknown>, options?: object) =>
      original(tx => fn(new Proxy(tx, { get(target, property) {
        if (property !== "$queryRaw") return Reflect.get(target, property);
        return async (...args: Parameters<Prisma.TransactionClient["$queryRaw"]>) => {
          const result = await target.$queryRaw(...args);
          await monitor.$transaction(async history => {
            await history.$executeRaw`SET LOCAL lock_timeout = '500ms'`;
            await history.$queryRaw`SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR KEY SHARE`;
            shared = true;
          });
          return result;
        };
      } })), options)) as never);
    try {
      const response = await legacy(route, { baseOrder: ids });
      expect(shared, "Chapter writer must allow concurrent history foreign-key KEY SHARE").toBe(true);
      expect(response.status).toBe(200);
    } finally {
      spy.mockRestore();
      await monitor.$disconnect();
    }
  });
  it.each(["slides", "sections"])("unversioned %s compatibility or mandatory revision is enforced", async route => {
    expect((await POST(req({ expectedRevision: await revision(), changes: positions([...ids].reverse()) }), params())).status).toBe(200);
    const response = route === "slides" ? await legacy(route, {}) : await PATCH(req({ action: "reorder", orderedSections: ["Two", "One"] }), params());
    expect(response.status).toBe(route === "slides" ? 200 : 400);
    if (route === "sections") expect(await response.json()).toMatchObject({ code: "EXPECTED_REVISION_REQUIRED" });
  });
  for (const route of ["slides", "sections"]) for (const guard of ["baseOrder", "expectedRevision"]) {
    it.each(["Save first", "legacy first"])(`barrier ${route} ${guard}: %s preserves winner with unique contiguous positions`, async order => {
      const expectedRevision = await revision();
      const saveOrder = [ids[1], ids[0], ids[2]];
      const save = () => POST(req({ expectedRevision, changes: positions(saveOrder) }), params());
      const move = () => route === "slides"
        ? PUT(req({ orderedIds: [...ids].reverse(), ...(guard === "baseOrder" ? { baseOrder: ids } : { expectedRevision }) }), params())
        : PATCH(req({ action: "reorder", orderedSections: ["Two", "One"], expectedRevision, ...(guard === "baseOrder" ? { baseOrder: ids } : {}) }), params());
      const responses = await withChapterBarrier(order === "Save first" ? save : move, order === "Save first" ? move : save);
      expect(responses.map(r => r.status)).toEqual([200, 409]);
      expect(await responses[1].json()).toMatchObject({ code: "STALE_LAYOUT" });
      expect(await liveOrder()).toEqual(positions(order === "Save first" ? saveOrder : route === "slides" ? [...ids].reverse() : [ids[2], ids[0], ids[1]]));
    });
  }
});
