// @vitest-environment node
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const url = process.env.UI_SAVE_DATABASE_URL;
const state = vi.hoisted(() => ({ db: null as PrismaClient | null }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  state.db = new PrismaClient({ datasources: { db: { url: process.env.UI_SAVE_DATABASE_URL ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } });
  return { prisma: state.db };
});
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "fixture-admin" } }) }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: async () => ({ ok: true, actor: { userId: "fixture-admin" } }) }));
import { GET, POST } from "../route";

const suite = url ? describe : describe.skip;
const db = () => state.db!;
let chapterId: string, otherChapterId: string, ids: string[], foreignId: string, archivedId: string;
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
  });
  beforeEach(async () => {
    await db().$executeRawUnsafe('DROP TRIGGER IF EXISTS ui_save_fail_row ON "SlideDefinition"');
  });
  afterAll(async () => { await db().$disconnect(); });

  it("saves order, enabled flags, section assignment and configured sections in one transaction", async () => {
    const response = await POST(req({ expectedRevision: await revision(), changes: changes([...ids].reverse()), sections: ["Two", "One"] }), params());
    expect(response.status).toBe(200);
    expect((await response.json()).revision).toBe(await revision());
    const rows = await db().slideDefinition.findMany({ where: { chapterId, isArchived: false }, orderBy: { displayOrder: "asc" } });
    expect(rows.map(s => ({ id: s.id, displayOrder: s.displayOrder, isEnabled: s.isEnabled, section: s.section }))).toEqual(changes([...ids].reverse()));
    expect((await db().chapter.findUniqueOrThrow({ where: { id: chapterId } })).settings).toEqual({ slideSections: ["Two", "One"], preserved: "yes" });
  });
  it("rolls back configured sections and every earlier row when the second row fails", async () => {
    const expectedRevision = await revision();
    const before = await snapshot();
    // Real PostgreSQL exception, after the first row has been updated.
    await db().$executeRawUnsafe(`CREATE OR REPLACE FUNCTION ui_save_reject_row() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."id" = '${ids[1]}' THEN RAISE EXCEPTION 'forced second row failure'; END IF; RETURN NEW; END $$`);
    await db().$executeRawUnsafe('CREATE TRIGGER ui_save_fail_row BEFORE UPDATE ON "SlideDefinition" FOR EACH ROW EXECUTE FUNCTION ui_save_reject_row()');
    try {
      expect((await POST(req({ expectedRevision, changes: changes(), sections: ["One", "Two"] }), params())).status).toBe(500);
      expect(await snapshot()).toEqual(before);
    } finally {
      await db().$executeRawUnsafe('DROP TRIGGER ui_save_fail_row ON "SlideDefinition"');
    }
  });
  it("allows exactly one concurrent writer and leaves the winner's order", async () => {
    const expectedRevision = await revision();
    const drafts = [changes(), changes([...ids].reverse())];
    const responses = await Promise.all(drafts.map(change => POST(req({ expectedRevision, changes: change }), params())));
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
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "STALE_LAYOUT", currentRevision: await revision() });
    expect(await snapshot()).toEqual(before);
  });
  it.each(["foreign", "archived", "unknown"])("rejects %s IDs with 400 and zero writes", async kind => {
    const before = await snapshot();
    const id = kind === "foreign" ? foreignId : kind === "archived" ? archivedId : "does-not-exist";
    const response = await POST(req({ expectedRevision: await revision(), changes: changes([ids[0], id, ids[2]]), sections: ["Changed"] }), params());
    expect(response.status).toBe(400);
    expect(await snapshot()).toEqual(before);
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
  it("detects configured section changes and another editor's content changes", async () => {
    for (const change of [
      () => db().chapter.update({ where: { id: chapterId }, data: { settings: { slideSections: ["Renamed", "Two"] } } }),
      () => db().slideDefinition.update({ where: { id: ids[0] }, data: { label: "Changed elsewhere" } }),
    ]) {
      const expectedRevision = await revision();
      await new Promise(resolve => setTimeout(resolve, 5));
      await change();
      const before = await snapshot();
      expect((await POST(req({ expectedRevision, changes: changes() }), params())).status).toBe(409);
      expect(await snapshot()).toEqual(before);
    }
  });
});
