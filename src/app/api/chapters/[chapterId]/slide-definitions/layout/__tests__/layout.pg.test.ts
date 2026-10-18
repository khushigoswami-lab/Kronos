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
// Only session transport is substituted. Chapter authority, live roles,
// designations, membership and module entitlements use the actual guard/DB.
vi.mock("@/lib/auth", () => ({ auth: async () => state.userId ? ({ user: { id: state.userId } }) : null }));
import { GET, POST } from "../route";
import { computeLayoutRevision } from "@/lib/slide-manager/layout-revision";
import { PATCH as sectionPatch } from "../../../slide-sections/route";
import { PUT as legacyReorder } from "../../reorder/route";

const suite = url ? describe : describe.skip;
const db = () => state.db!;
let chapterId: string, otherChapterId: string, ids: string[], foreignId: string, archivedId: string;
let adminId: string, showrunnerId: string, ordinaryId: string, foreignAdminId: string, showrunnerRoleId: string;
const params = () => ({ params: Promise.resolve({ chapterId }) });
const req = (body?: unknown) => new NextRequest("http://localhost/layout", body === undefined ? {} : {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
const revision = async () => (await (await GET(req(), params())).json()).revision as string;
const snapshot = async () => ({
  slides: await db().slideDefinition.findMany({ where: { chapterId: { in: [chapterId, otherChapterId] } }, orderBy: { id: "asc" } }),
  chapter: await db().chapter.findUniqueOrThrow({ where: { id: chapterId } }),
});
const changes = (order = ids) => order.map((id, i) => ({ id, displayOrder: i + 1, isEnabled: i !== 0, section: i === 0 ? "Two" : "One" }));
const positions = (order = ids) => order.map((id, i) => ({ id, displayOrder: i + 1 }));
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

suite.sequential("02E real disposable PostgreSQL layout save", () => {
  beforeAll(async () => {
    const parsed = new URL(url!);
    if (parsed.hostname !== "127.0.0.1" || parsed.pathname !== "/ui_save_fixture" || process.env.UI_SAVE_DISPOSABLE !== "1") {
      throw new Error("UI-SAVE disposable loopback database required");
    }
    chapterId = (await db().chapter.create({ data: { name: "UI Save Fixture", slug: `save-${randomUUID()}`, settings: { slideSections: ["One", "Two"], preserved: "yes" } } })).id;
    otherChapterId = (await db().chapter.create({ data: { name: "Other Fixture", slug: `save-other-${randomUUID()}` } })).id;
    const make = (chapterId: string, key: string, isArchived = false) => db().slideDefinition.create({ data: {
      chapterId, slideKey: key, label: key, slideType: "STATIC", section: "One", templateKey: "blank", displayOrder: 1, isArchived,
    } });
    ids = [(await make(chapterId, "a")).id, (await make(chapterId, "b")).id, (await make(chapterId, "c")).id];
    foreignId = (await make(otherChapterId, "foreign")).id;
    archivedId = (await make(chapterId, "archive", true)).id;
    const pptModule = await db().module.upsert({ where: { key: "ppt" }, update: {}, create: { key: "ppt", name: "Fixture PPT" } });
    await db().chapterModuleSubscription.create({ data: { chapterId, moduleId: pptModule.id, currentPeriodStart: new Date("2020-01-01"), currentPeriodEnd: new Date("2099-01-01") } });
    const user = async (role: "CHAPTER_ADMIN" | "LT_MEMBER", target = chapterId, memberId?: string) => (await db().user.create({ data: {
      email: `${randomUUID()}@fixture.invalid`, passwordHash: "unused-fixture", firstName: "Fixture", lastName: "Operator", role, chapterId: target, memberId,
    } })).id;
    adminId = await user("CHAPTER_ADMIN");
    foreignAdminId = await user("CHAPTER_ADMIN", otherChapterId);
    const member = await db().member.create({ data: { chapterId, firstName: "Fixture", lastName: "Showrunner", email: `${randomUUID()}@fixture.invalid`, company: "Fixture", category: "Fixture", joinDate: new Date() } });
    showrunnerId = await user("LT_MEMBER", chapterId, member.id);
    ordinaryId = await user("LT_MEMBER");
    showrunnerRoleId = (await db().roleDefinition.create({ data: { chapterId, name: "Showrunner", slug: "showrunner" } })).id;
    await db().chapterDesignation.create({ data: { chapterId, memberId: member.id, roleDefinitionId: showrunnerRoleId } });
  });
  beforeEach(async () => {
    state.userId = adminId;
    await db().$executeRawUnsafe('DROP TRIGGER IF EXISTS ui_save_fail_row ON "SlideDefinition"');
    await db().chapter.update({ where: { id: chapterId }, data: { settings: { slideSections: ["One", "Two"], preserved: "yes" } } });
    for (const [i, id] of ids.entries()) await db().slideDefinition.update({ where: { id }, data: { displayOrder: i + 1, isEnabled: true, section: i === 2 ? "Two" : "One" } });
    await db().slideDefinition.update({ where: { id: archivedId }, data: { displayOrder: 99 } });
    await db().roleDefinition.update({ where: { id: showrunnerRoleId }, data: { isActive: true } });
  });
  afterAll(async () => { await db().$disconnect(); });

  // These barriers wrap only real reads; writes use a second real DB connection.
  async function pausedRead(boundary: "chapter" | "definitions", write: () => Promise<void>) {
    const held = signal(), release = signal();
    const original = db().$transaction.bind(db()) as (fn: (tx: Prisma.TransactionClient) => Promise<unknown>, options?: object) => Promise<unknown>;
    const spy = vi.spyOn(db(), "$transaction").mockImplementation(((fn: (tx: Prisma.TransactionClient) => Promise<unknown>, options?: object) => original(tx => fn(new Proxy(tx, {
      get(target, property) {
        const model = boundary === "chapter" ? "chapter" : "slideDefinition";
        const method = boundary === "chapter" ? "findUnique" : "findMany";
        if (property !== model) return Reflect.get(target, property);
        const delegate = Reflect.get(target, property);
        return new Proxy(delegate, { get(object, key) {
          if (key !== method) return Reflect.get(object, key);
          return async (...args: unknown[]) => {
            const read = Reflect.get(object, key) as (...args: unknown[]) => Promise<unknown>;
            const result = await read.apply(object, args);
            held.resolve(); await release.promise;
            return result;
          };
        } });
      },
    })), options)) as never);
    const pending = GET(req(), params());
    try {
      await Promise.race([held.promise, pending.then(() => { throw new Error("GET completed without read barrier"); })]);
      await write(); release.resolve();
      return await pending;
    } finally { release.resolve(); await pending; spy.mockRestore(); }
  }
  const payload = async () => {
    const response = await GET(req(), params());
    expect(response.status).toBe(200);
    return response.json();
  };
  const setLayout = async (connection: PrismaClient, enabled: boolean, names: string[]) => {
    await connection.$transaction(async tx => {
      await tx.chapter.update({ where: { id: chapterId }, data: { settings: { slideSections: names } } });
      await tx.slideDefinition.updateMany({ where: { chapterId, isArchived: false }, data: { isEnabled: enabled, section: names[0] } });
    });
  };
  it("GET data and revision remain one snapshot when a writer commits between settings and definitions reads", async () => {
    const initial = await payload();
    const writer = new PrismaClient({ datasources: { db: { url } } });
    try {
      const response = await pausedRead("chapter", () => setLayout(writer, false, ["Changed"]));
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.definitions, "GET must return the live layout fields from the settings snapshot").toEqual(initial.definitions);
      expect(body.sections).toEqual([{ id: "One", order: 0, name: "One" }, { id: "Two", order: 1, name: "Two" }]);
      expect(body.definitions).toHaveLength(3);
      expect(body.definitions.every((row: { isEnabled: boolean }) => row.isEnabled)).toBe(true);
      expect(body.revision).toBe(computeLayoutRevision(body.definitions, body.sections));
      expect(body.revision).toBe(initial.revision);
      expect((await payload()).revision).not.toBe(body.revision);
    } finally { await writer.$disconnect(); }
  });
  it("barrier A->B->A refresh returns B data with B revision and its later stale Save gets 409 with zero writes", async () => {
    const initial = await payload();
    const writer = new PrismaClient({ datasources: { db: { url } } });
    try {
      await setLayout(writer, false, ["Changed"]);
      const response = await pausedRead("definitions", async () => {
        await writer.$transaction(async tx => {
          await tx.chapter.update({ where: { id: chapterId }, data: { settings: { slideSections: ["One", "Two"], preserved: "yes" } } });
          for (const [i, id] of ids.entries()) await tx.slideDefinition.update({ where: { id }, data: { displayOrder: i + 1, isEnabled: true, section: i === 2 ? "Two" : "One" } });
        });
      });
      const body = await response.json();
      expect(body.definitions, "B view must be returned together with B's revision").toEqual(ids.map((id, i) => ({ id, displayOrder: i + 1, isEnabled: false, section: "Changed" })));
      expect(body.sections).toEqual([{ id: "Changed", order: 0, name: "Changed" }]);
      expect(body.revision).toBe(computeLayoutRevision(body.definitions, body.sections));
      expect((await payload()).revision).toBe(initial.revision);
      const before = await snapshot();
      const save = await POST(req({ expectedRevision: body.revision, changes: body.definitions }), params());
      expect(save.status).toBe(409);
      expect(await save.json()).toMatchObject({ code: "STALE_LAYOUT", currentRevision: initial.revision });
      expect(await snapshot()).toEqual(before);
    } finally { await writer.$disconnect(); }
  });
  it("saves order, enabled flags, section assignment and configured sections in one transaction", async () => {
    const response = await POST(req({ expectedRevision: await revision(), changes: changes([...ids].reverse()), sections: ["Two", "One"] }), params());
    expect(response.status).toBe(200);
    expect((await response.json()).revision).toBe(await revision());
    const rows = await db().slideDefinition.findMany({ where: { chapterId, isArchived: false }, orderBy: { displayOrder: "asc" } });
    expect(rows.map(s => ({ id: s.id, displayOrder: s.displayOrder, isEnabled: s.isEnabled, section: s.section }))).toEqual(changes([...ids].reverse()));
    expect((await db().chapter.findUniqueOrThrow({ where: { id: chapterId } })).settings).toEqual({ slideSections: ["Two", "One"], preserved: "yes" });
  });
  it("toggle writes only enabled state and returns the confirmed revision for a later drag Save", async () => {
    const before = await liveOrder();
    const response = await POST(req({ expectedRevision: await revision(), changes: [{ id: ids[0], isEnabled: false }] }), params());
    expect(response.status).toBe(200);
    expect(await liveOrder()).toEqual(before);
    expect((await db().slideDefinition.findUniqueOrThrow({ where: { id: ids[0] } })).isEnabled).toBe(false);
    const next = (await response.json()).revision;
    expect(next).toBe(await revision());
    expect((await POST(req({ expectedRevision: next, changes: positions([...ids].reverse()) }), params())).status).toBe(200);
  });
  it("Sol HIGH 1: stale toggle then stale full Save both return 409 with zero writes and preserve B", async () => {
    const baseline = await revision();
    expect((await POST(req({ expectedRevision: baseline, changes: changes([...ids].reverse()) }), params())).status).toBe(200);
    const winner = await snapshot();
    const toggle = await POST(req({ expectedRevision: baseline, changes: [{ id: ids[0], isEnabled: false }] }), params());
    expect(toggle.status).toBe(409);
    expect(await toggle.json()).toMatchObject({ code: "STALE_LAYOUT" });
    expect(await snapshot()).toEqual(winner);
    expect((await POST(req({ expectedRevision: baseline, changes: changes() }), params())).status).toBe(409);
    expect(await snapshot()).toEqual(winner);
  });
  it("partial toggle rejects missing revision and unknown IDs without writes", async () => {
    const before = await snapshot();
    expect((await POST(req({ changes: [{ id: ids[0], isEnabled: false }] }), params())).status).toBe(409);
    expect((await POST(req({ expectedRevision: await revision(), changes: [{ id: foreignId, isEnabled: false }] }), params())).status).toBe(400);
    expect(await snapshot()).toEqual(before);
  });
  it("rolls back configured sections and every earlier row when the second row fails", async () => {
    const expectedRevision = await revision();
    const before = await snapshot();
    // Real PostgreSQL exception, after the first row has been updated.
    await db().$executeRawUnsafe(`CREATE OR REPLACE FUNCTION ui_save_reject_row() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."id" = '${ids[1]}' THEN RAISE EXCEPTION 'forced second row failure'; END IF; RETURN NEW; END $$`);
    await db().$executeRawUnsafe('CREATE TRIGGER ui_save_fail_row BEFORE UPDATE ON "SlideDefinition" FOR EACH ROW EXECUTE FUNCTION ui_save_reject_row()');
    try {
      const response = await POST(req({ expectedRevision, changes: changes([...ids].reverse()), sections: ["Changed", "Two"] }), params());
      expect(await snapshot(), "transaction rollback must leave zero writes, including the first row and settings").toEqual(before);
      expect(response.status).toBe(500);
    } finally {
      await db().$executeRawUnsafe('DROP TRIGGER ui_save_fail_row ON "SlideDefinition"');
    }
  });
  it("allows exactly one concurrent writer and leaves the winner's order", async () => {
    const expectedRevision = await revision();
    const drafts = [changes([...ids].reverse()), changes()];
    const responses = await withChapterBarrier(
      () => POST(req({ expectedRevision, changes: drafts[0] }), params()),
      () => POST(req({ expectedRevision, changes: drafts[1] }), params()),
    );
    expect(responses.map(r => r.status).sort()).toEqual([200, 409]);
    const winner = responses.findIndex(r => r.status === 200);
    const loser = await responses[1 - winner].json();
    expect(loser).toMatchObject({ code: "STALE_LAYOUT", currentRevision: await revision() });
    const rows = await db().slideDefinition.findMany({ where: { chapterId, isArchived: false }, orderBy: { displayOrder: "asc" } });
    expect(rows.map(s => s.id)).toEqual(drafts[winner].map(s => s.id));
  });
  it("rejects an identical-membership stale draft after a pure reorder", async () => {
    const oldRevision = await revision();
    await db().slideDefinition.update({ where: { id: ids[0] }, data: { displayOrder: 99 } });
    const before = await snapshot();
    const response = await POST(req({ expectedRevision: oldRevision, changes: changes() }), params());
    expect(await snapshot(), "stale revision must leave zero writes").toEqual(before);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "STALE_LAYOUT", currentRevision: await revision() });
    expect(await snapshot()).toEqual(before);
  });
  it.each(["foreign", "archived", "unknown"])("rejects %s IDs with 400 and zero writes", async kind => {
    const before = await snapshot();
    const id = kind === "foreign" ? foreignId : kind === "archived" ? archivedId : "does-not-exist";
    const response = await POST(req({ expectedRevision: await revision(), changes: changes([ids[0], id, ids[2]]), sections: ["Changed"] }), params());
    expect(await snapshot(), "chapter/live-ID validation must leave zero writes").toEqual(before);
    expect(response.status, "foreign, archived and unknown IDs must be rejected as bad input").toBe(400);
  });
  it("rejects a missing revision with current revision and zero writes", async () => {
    const before = await snapshot();
    const response = await POST(req({ changes: changes() }), params());
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "STALE_LAYOUT", currentRevision: await revision() });
    expect(await snapshot()).toEqual(before);
  });
  it("rejects duplicates, omitted slides and invalid positions before writing", async () => {
    for (const draft of [changes([ids[0], ids[0], ids[2]]), changes(ids.slice(1)), changes().map(s => ({ ...s, displayOrder: 1 }))]) {
      const before = await snapshot();
      expect((await POST(req({ expectedRevision: await revision(), changes: draft }), params())).status).toBe(400);
      expect(await snapshot()).toEqual(before);
    }
  });
  it("detects configured section changes", async () => {
    const expectedRevision = await revision();
    await db().chapter.update({ where: { id: chapterId }, data: { settings: { slideSections: ["Renamed", "Two"] } } });
    const before = await snapshot();
    expect((await POST(req({ expectedRevision, changes: changes() }), params())).status).toBe(409);
    expect(await snapshot()).toEqual(before);
  });
  it("content edits do not bump GET or transaction revision and layout Save preserves that content", async () => {
    const expectedRevision = await revision();
    await db().slideDefinition.update({ where: { id: ids[0] }, data: { label: "Edited content", config: { text: "Keep this" }, updatedAt: new Date("2030-01-01") } });
    expect(await revision()).toBe(expectedRevision);
    expect((await POST(req({ expectedRevision, changes: positions([...ids].reverse()) }), params())).status).toBe(200);
    expect(await db().slideDefinition.findUniqueOrThrow({ where: { id: ids[0] } })).toMatchObject({ label: "Edited content", config: { text: "Keep this" } });
  });
  it.each(["Chapter Admin", "active Showrunner", "ordinary LT", "anonymous", "foreign chapter", "inactive Showrunner"])("real guard: %s has the same authorization as legacy reorder", async role => {
    const expectedRevision = await revision();
    state.userId = role === "Chapter Admin" ? adminId : role.includes("Showrunner") ? showrunnerId : role === "ordinary LT" ? ordinaryId : role === "foreign chapter" ? foreignAdminId : null;
    if (role === "inactive Showrunner") await db().roleDefinition.update({ where: { id: showrunnerRoleId }, data: { isActive: false } });
    const before = await snapshot();
    const body = { expectedRevision, changes: positions([...ids].reverse()) };
    const response = await POST(req(body), params());
    const allowed = role === "Chapter Admin" || role === "active Showrunner";
    const expected = allowed ? 200 : role === "anonymous" ? 401 : 403;
    expect(response.status).toBe(expected);
    if (!allowed) expect(await snapshot()).toEqual(before);
    const legacy = await legacyReorder(req({ orderedIds: ids }), params());
    expect(legacy.status).toBe(expected);
    if (!allowed) expect(await snapshot()).toEqual(before);
  });
  it.each(["Save first", "sections first"])("barrier: Save vs section reorder, %s, preserves within-section moves and contiguous live positions", async order => {
    const expectedRevision = await revision();
    const save = () => POST(req({ expectedRevision, changes: positions([ids[1], ids[0], ids[2]]) }), params());
    const section = () => sectionPatch(req({ action: "reorder", orderedSections: ["Two", "One"], expectedRevision }), params());
    const [first, second] = await withChapterBarrier(order === "Save first" ? save : section, order === "Save first" ? section : save);
    expect(first.status).toBe(200);
    expect(second.status).toBe(409);
    expect(await liveOrder()).toEqual(positions(order === "Save first" ? [ids[1], ids[0], ids[2]] : [ids[2], ids[0], ids[1]]));
    expect((await db().slideDefinition.findUniqueOrThrow({ where: { id: archivedId } })).displayOrder).toBe(99);
  });
  it.each(["Save first", "reorder first"])("barrier: Save vs revision-aware legacy reorder, %s, rejects the stale loser", async order => {
    const expectedRevision = await revision();
    const save = () => POST(req({ expectedRevision, changes: positions([ids[1], ids[0], ids[2]]) }), params());
    const reorder = () => legacyReorder(req({ expectedRevision, orderedIds: [ids[2], ids[0], ids[1]] }), params());
    const [first, second] = await withChapterBarrier(order === "Save first" ? save : reorder, order === "Save first" ? reorder : save);
    expect(first.status).toBe(200);
    expect(second.status).toBe(409);
    expect(await second.json()).toMatchObject({ code: "STALE_LAYOUT", currentRevision: await revision() });
    expect(await liveOrder()).toEqual(positions(order === "Save first" ? [ids[1], ids[0], ids[2]] : [ids[2], ids[0], ids[1]]));
  });
  it("unversioned legacy reorder remains compatible and uses a contiguous live namespace", async () => {
    expect((await legacyReorder(req({ orderedIds: [...ids].reverse() }), params())).status).toBe(200);
    expect(await liveOrder()).toEqual(positions([...ids].reverse()));
  });
  it.each(["Save first", "reorder first"])("barrier: Save vs unversioned legacy reorder, %s, overlapping loser cannot undo the first move", async order => {
    const expectedRevision = await revision();
    const save = () => POST(req({ expectedRevision, changes: positions([ids[1], ids[0], ids[2]]) }), params());
    const reorder = () => legacyReorder(req({ orderedIds: [ids[2], ids[0], ids[1]] }), params());
    const [first, second] = await withChapterBarrier(order === "Save first" ? save : reorder, order === "Save first" ? reorder : save);
    expect(first.status).toBe(200);
    expect(second.status).toBe(409);
    expect(await liveOrder()).toEqual(positions(order === "Save first" ? [ids[1], ids[0], ids[2]] : [ids[2], ids[0], ids[1]]));
  });
});
