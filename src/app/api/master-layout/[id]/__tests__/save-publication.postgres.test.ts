// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { defaultLayoutDocument } from "@/lib/ppt/layout-defaults";
import { resolveChapterSlideLayouts } from "@/lib/ppt/chapter-layout-injection";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
import { auth } from "@/lib/auth";
import { PATCH } from "../route";
import { POST as applyTargets } from "@/app/api/chapters/[chapterId]/slide-definitions/target-layout/route";

const databaseUrl = process.env.PPT_LIVE_GUARD_TEST_DATABASE_URL;
if (databaseUrl) {
  const target = new URL(databaseUrl);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) || databaseUrl !== process.env.DATABASE_URL) {
    throw new Error("Master publication tests require an explicitly selected loopback-only fixture");
  }
}
const pg = databaseUrl ? describe : describe.skip;
const ids = { chapter: randomUUID(), user: randomUUID(), first: randomUUID(), other: randomUUID(), slide: randomUUID(), otherSlide: randomUUID() };
const document = defaultLayoutDocument("welcome");
const edited: MasterLayoutDocument = structuredClone(document);
edited.slots[0].bbox.x += 0.25;

function save(doc: MasterLayoutDocument, revision: string) {
  return PATCH(new NextRequest(`http://fixture.test/api/master-layout/${ids.first}?chapterId=${ids.chapter}`, {
    method: "PATCH", headers: { "content-type": "application/json" },
    body: JSON.stringify({ document: doc, expectedUpdatedAt: revision }),
  }), { params: Promise.resolve({ id: ids.first }) });
}
function apply(revision: string) {
  return applyTargets(new NextRequest("http://fixture.test", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ masterLayoutId: ids.first, expectedUpdatedAt: revision, scope: "CUSTOM", selectedSlideKeys: ["fixture_welcome"] }),
  }), { params: Promise.resolve({ chapterId: ids.chapter }) });
}
async function cleanup() {
  await prisma.slideDefinition.deleteMany({ where: { id: { in: [ids.slide, ids.otherSlide] } } });
  await prisma.masterLayout.deleteMany({ where: { id: { in: [ids.first, ids.other] } } });
  await prisma.user.deleteMany({ where: { id: ids.user } });
  await prisma.chapter.deleteMany({ where: { id: ids.chapter } });
}

pg.sequential("master publication against owned PostgreSQL", () => {
  beforeEach(async () => {
    await cleanup();
    await prisma.chapter.create({ data: { id: ids.chapter, name: "Owned master publication fixture", slug: `master-publication-${ids.chapter}` } });
    await prisma.user.create({ data: { id: ids.user, email: `${ids.user}@example.test`, firstName: "Fixture", lastName: "Operator", passwordHash: "fixture-only", role: "SUPER_ADMIN", status: "ACTIVE" } });
    vi.mocked(auth).mockResolvedValue({ user: { id: ids.user, role: "CHAPTER_ADMIN" } } as never);
    await prisma.masterLayout.createMany({ data: [ids.first, ids.other].map((id) => ({ id, chapterId: ids.chapter, name: `Fixture ${id}`, document, updatedAt: new Date(Date.now() - 200) })) });
    await prisma.slideDefinition.createMany({ data: [
      { id: ids.slide, chapterId: ids.chapter, slideKey: "fixture_welcome", label: "Fixture welcome", slideType: "STATIC", section: "fixture", templateKey: "welcome", displayOrder: 0 },
      { id: ids.otherSlide, chapterId: ids.chapter, slideKey: "fixture_other", label: "Fixture other", slideType: "STATIC", section: "fixture", templateKey: "welcome", displayOrder: 1, masterLayoutId: ids.other, appliedLayoutSnapshot: document },
    ] });
  });
  afterEach(cleanup);

  it("keeps the applied geometry through Save and changes only selected publication on Apply", async () => {
    const first = await prisma.masterLayout.findUniqueOrThrow({ where: { id: ids.first } });
    expect((await apply(first.updatedAt.toISOString())).status).toBe(200);
    const before = await prisma.slideDefinition.findUniqueOrThrow({ where: { id: ids.slide } });
    const other = await prisma.slideDefinition.findUniqueOrThrow({ where: { id: ids.otherSlide } });
    const chapter = await prisma.chapter.findUniqueOrThrow({ where: { id: ids.chapter } });
    const savedResponse = await save(edited, first.updatedAt.toISOString());
    expect(savedResponse.status).toBe(200);
    const saved = (await savedResponse.json()).layout;
    expect(saved.document.slots[0].bbox.x).toBe(edited.slots[0].bbox.x);
    expect(await prisma.slideDefinition.findUniqueOrThrow({ where: { id: ids.slide } })).toEqual(before);
    expect(await prisma.slideDefinition.findUniqueOrThrow({ where: { id: ids.otherSlide } })).toEqual(other);
    expect(await prisma.chapter.findUniqueOrThrow({ where: { id: ids.chapter } })).toEqual(chapter);
    const layouts = await prisma.masterLayout.findMany({ where: { chapterId: ids.chapter } });
    const defs = await prisma.slideDefinition.findMany({ where: { chapterId: ids.chapter } });
    const resolution = resolveChapterSlideLayouts({ chapterId: ids.chapter, isReferenceChapter: false, pptLayoutOption: "CUSTOM", activeLayoutSnapshot: null, masterLayouts: layouts.map((l) => ({ ...l, document: l.document as MasterLayoutDocument })), slideDefs: defs.map((s) => ({ ...s, appliedLayoutSnapshot: s.appliedLayoutSnapshot as MasterLayoutDocument | null })) }, []);
    expect(resolution.resolvedLayouts.fixture_welcome).toEqual(document);
    expect((await apply(first.updatedAt.toISOString())).status).toBe(409);
    expect(await prisma.slideDefinition.findUniqueOrThrow({ where: { id: ids.slide } })).toEqual(before);
    expect((await apply(saved.updatedAt)).status).toBe(200);
    expect((await prisma.slideDefinition.findUniqueOrThrow({ where: { id: ids.slide } })).appliedLayoutSnapshot).toEqual(saved.document);
    expect(await prisma.slideDefinition.findUniqueOrThrow({ where: { id: ids.otherSlide } })).toEqual(other);
  });

  it("rejects a revision stale by only one second without changing the master", async () => {
    const before = await prisma.masterLayout.findUniqueOrThrow({ where: { id: ids.first } });
    const stale = new Date(before.updatedAt.getTime() - 1000).toISOString();
    expect((await save(edited, stale)).status).toBe(409);
    expect(await prisma.masterLayout.findUniqueOrThrow({ where: { id: ids.first } })).toEqual(before);
  });

  it("allows only the first of two saves using the same original revision", async () => {
    const original = await prisma.masterLayout.findUniqueOrThrow({ where: { id: ids.first } });
    expect((await save(edited, original.updatedAt.toISOString())).status).toBe(200);
    const firstSave = await prisma.masterLayout.findUniqueOrThrow({ where: { id: ids.first } });
    expect((await save(document, original.updatedAt.toISOString())).status).toBe(409);
    expect(await prisma.masterLayout.findUniqueOrThrow({ where: { id: ids.first } })).toEqual(firstSave);
  });

  it("accepts exactly one concurrent save from the same revision", async () => {
    const original = await prisma.masterLayout.findUniqueOrThrow({ where: { id: ids.first } });
    const different = structuredClone(document);
    different.slots[0].bbox.x += 0.5;
    const responses = await Promise.all([save(edited, original.updatedAt.toISOString()), save(different, original.updatedAt.toISOString())]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    const winner = await responses.find((r) => r.status === 200)!.json();
    const retained = await prisma.masterLayout.findUniqueOrThrow({ where: { id: ids.first } });
    expect(retained.document).toEqual(winner.layout.document);
    expect(retained.updatedAt.getTime()).toBeGreaterThan(original.updatedAt.getTime());
  });

  it("keeps legacy writes monotonic under clock skew and invalidates the previous revision", async () => {
    const original = await prisma.masterLayout.update({ where: { id: ids.first }, data: { updatedAt: new Date(Date.now() + 60_000) } });
    const response = await PATCH(new NextRequest(`http://fixture.test/api/master-layout/${ids.first}?chapterId=${ids.chapter}`, {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Legacy renamed fixture" }),
    }), { params: Promise.resolve({ id: ids.first }) });
    expect(response.status).toBe(200);
    const legacy = await prisma.masterLayout.findUniqueOrThrow({ where: { id: ids.first } });
    expect(legacy.updatedAt.getTime()).toBeGreaterThan(original.updatedAt.getTime());
    expect((await save(edited, original.updatedAt.toISOString())).status).toBe(409);
    expect(await prisma.masterLayout.findUniqueOrThrow({ where: { id: ids.first } })).toEqual(legacy);
  });
});
