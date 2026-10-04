// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { defaultLayoutDocument } from "@/lib/ppt/layout-defaults";
import { createManagedLayoutDocument } from "@/lib/ppt/managed-layout-catalog";
import { POST } from "../route";

const databaseUrl = process.env.PPT_LIVE_GUARD_TEST_DATABASE_URL;
if (databaseUrl) {
  const target = new URL(databaseUrl);
  if (!["127.0.0.1", "localhost", "[::1]", "::1"].includes(target.hostname)
    || process.env.DATABASE_URL !== databaseUrl) {
    throw new Error("Managed publication tests require matching loopback-only PostgreSQL fixture URLs");
  }
}
const pg = databaseUrl ? describe.sequential : describe.skip;

const ids = {
  chapterA: randomUUID(),
  chapterB: randomUUID(),
  admin: randomUUID(),
  managedLayout: randomUUID(),
  legacyLayout: randomUUID(),
  role: randomUUID(),
  videoSlide: randomUUID(),
  mappedSlide: randomUUID(),
  unrelatedSlide: randomUUID(),
  foreignSlide: randomUUID(),
  foreignAsset: randomUUID(),
};
const prefix = `managed-publication-${process.pid}-${randomUUID().slice(0, 8)}`;
const keys = {
  video: `${prefix}-video`,
  mapped: `${prefix}-mapped`,
  unrelated: `${prefix}-unrelated`,
  foreign: `${prefix}-foreign`,
};

function fixtureSha(): string {
  return randomUUID().replaceAll("-", "").repeat(2);
}

function request(
  masterLayoutId: string,
  expectedUpdatedAt: Date | string,
  scope: "ALL" | "MEMBER_SLIDES" | "STATIC_SLIDES" | "CUSTOM" = "ALL",
  selectedSlideKeys?: string[],
) {
  return new NextRequest("http://fixture.test/target-layout", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      masterLayoutId,
      scope,
      expectedUpdatedAt: typeof expectedUpdatedAt === "string"
        ? expectedUpdatedAt
        : expectedUpdatedAt.toISOString(),
      ...(selectedSlideKeys ? { selectedSlideKeys } : {}),
    }),
  });
}

async function cleanup() {
  await prisma.chapter.updateMany({
    where: { id: { in: [ids.chapterA, ids.chapterB] } },
    data: { activeMasterLayoutId: null, activeLayoutSnapshot: Prisma.DbNull },
  });
  await prisma.roleSlideMapping.deleteMany({ where: { chapterId: { in: [ids.chapterA, ids.chapterB] } } });
  await prisma.slideDefinition.deleteMany({ where: { id: { in: [ids.videoSlide, ids.mappedSlide, ids.unrelatedSlide, ids.foreignSlide] } } });
  await prisma.roleDefinition.deleteMany({ where: { id: ids.role } });
  await prisma.chapterTheme.deleteMany({ where: { chapterId: ids.chapterA } });
  await prisma.masterLayout.deleteMany({ where: { id: { in: [ids.managedLayout, ids.legacyLayout] } } });
  await prisma.layoutAsset.deleteMany({ where: { id: ids.foreignAsset } });
  await prisma.chapterModuleSubscription.deleteMany({ where: { chapterId: { in: [ids.chapterA, ids.chapterB] } } });
  await prisma.user.deleteMany({ where: { id: ids.admin } });
  await prisma.chapter.deleteMany({ where: { id: { in: [ids.chapterA, ids.chapterB] } } });
}

async function seed() {
  const legacyDocument = defaultLayoutDocument("single_person");
  const managedDocument = createManagedLayoutDocument("bni-video-centred");
  await prisma.chapter.createMany({ data: [
    { id: ids.chapterA, name: "Managed fixture A", slug: `${prefix}-a`, status: "ACTIVE" },
    { id: ids.chapterB, name: "Managed fixture B", slug: `${prefix}-b`, status: "ACTIVE" },
  ] });
  const ppt = await prisma.module.upsert({
    where: { key: "ppt" },
    create: { key: "ppt", name: "PPT fixture module" },
    update: {},
  });
  const now = Date.now();
  await prisma.chapterModuleSubscription.createMany({ data: [ids.chapterA, ids.chapterB].map((chapterId) => ({
    chapterId,
    moduleId: ppt.id,
    status: "ACTIVE",
    currentPeriodStart: new Date(now - 86_400_000),
    currentPeriodEnd: new Date(now + 86_400_000),
  })) });
  await prisma.user.create({ data: {
    id: ids.admin,
    email: `${prefix}@fixture.invalid`,
    passwordHash: "fixture-only",
    firstName: "Fixture",
    lastName: "Editor",
    role: "CHAPTER_ADMIN",
    status: "ACTIVE",
    chapterId: ids.chapterA,
  } });
  await prisma.masterLayout.createMany({ data: [
    { id: ids.managedLayout, chapterId: ids.chapterA, name: `${prefix}-managed`, document: managedDocument, createdBy: ids.admin, updatedBy: ids.admin },
    { id: ids.legacyLayout, chapterId: ids.chapterA, name: `${prefix}-legacy`, document: legacyDocument, createdBy: ids.admin, updatedBy: ids.admin },
  ] });
  await prisma.chapter.update({
    where: { id: ids.chapterA },
    data: { activeMasterLayoutId: ids.legacyLayout, activeLayoutSnapshot: legacyDocument },
  });
  await prisma.slideDefinition.createMany({ data: [
    { id: ids.videoSlide, chapterId: ids.chapterA, slideKey: keys.video, label: "Fixture video", slideType: "STATIC", section: "fixture", templateKey: "video", displayOrder: 0 },
    { id: ids.mappedSlide, chapterId: ids.chapterA, slideKey: keys.mapped, label: "Mapped fixture", slideType: "DESIGNATION", section: "fixture", templateKey: "single_person", displayOrder: 1 },
    { id: ids.unrelatedSlide, chapterId: ids.chapterA, slideKey: keys.unrelated, label: "Unrelated fixture", slideType: "STATIC", section: "fixture", templateKey: "single_person", displayOrder: 2, masterLayoutId: ids.legacyLayout, appliedLayoutSnapshot: legacyDocument },
    { id: ids.foreignSlide, chapterId: ids.chapterB, slideKey: keys.foreign, label: "Foreign fixture", slideType: "STATIC", section: "fixture", templateKey: "video", displayOrder: 0 },
  ] });
  await prisma.roleDefinition.create({ data: {
    id: ids.role,
    chapterId: ids.chapterA,
    name: "Fixture video role",
    slug: `${prefix}-role`,
  } });
  await prisma.roleSlideMapping.create({ data: {
    roleDefinitionId: ids.role,
    chapterId: ids.chapterA,
    slideId: keys.mapped,
    templateKey: "video",
  } });
  vi.mocked(auth).mockResolvedValue({ user: { id: ids.admin, role: "CHAPTER_ADMIN" } } as never);
  return { legacyDocument, managedDocument };
}

async function readSlides() {
  return prisma.slideDefinition.findMany({
    where: { id: { in: [ids.videoSlide, ids.mappedSlide, ids.unrelatedSlide, ids.foreignSlide] } },
    orderBy: { id: "asc" },
  });
}

pg("managed target publication against owned PostgreSQL", () => {
  beforeEach(async () => {
    await cleanup();
    await seed();
  });

  afterEach(async () => {
    await cleanup();
    vi.clearAllMocks();
  });

  it("rejects real interior header text without writes, then publishes its raw base when the header is safely moved to the edge", async () => {
    await prisma.chapterTheme.create({ data: {
      chapterId: ids.chapterA, headerText: "Owned fixture header", headerHeightIn: 0.6, headerTextYIn: 2,
    } });
    const layout = await prisma.masterLayout.findUniqueOrThrow({ where: { id: ids.managedLayout } });
    const beforeSlides = await readSlides();
    const beforeChapter = await prisma.chapter.findUniqueOrThrow({ where: { id: ids.chapterA } });
    const refused = await POST(request(ids.managedLayout, layout.updatedAt), { params: Promise.resolve({ chapterId: ids.chapterA }) });
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ error: expect.stringMatching(/movable header text overlaps/i) });
    expect(await readSlides()).toEqual(beforeSlides);
    expect(await prisma.chapter.findUniqueOrThrow({ where: { id: ids.chapterA } })).toEqual(beforeChapter);
    await prisma.chapterTheme.update({ where: { chapterId: ids.chapterA }, data: { headerTextYIn: 0.5 } });
    expect((await POST(request(ids.managedLayout, layout.updatedAt), { params: Promise.resolve({ chapterId: ids.chapterA }) })).status).toBe(200);
    const published = await prisma.slideDefinition.findUniqueOrThrow({ where: { id: ids.videoSlide } });
    expect(published.appliedLayoutSnapshot).toEqual(layout.document);
  });

  it("snapshots the raw compatible managed document, honors mapping override, and leaves legacy defaults and links intact", async () => {
    const layout = await prisma.masterLayout.findUniqueOrThrow({ where: { id: ids.managedLayout } });
    const beforeChapter = await prisma.chapter.findUniqueOrThrow({ where: { id: ids.chapterA } });

    const response = await POST(request(ids.managedLayout, layout.updatedAt), { params: Promise.resolve({ chapterId: ids.chapterA }) });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, applied: 2 });
    const [video, mapped, unrelated] = await Promise.all([
      prisma.slideDefinition.findUniqueOrThrow({ where: { id: ids.videoSlide } }),
      prisma.slideDefinition.findUniqueOrThrow({ where: { id: ids.mappedSlide } }),
      prisma.slideDefinition.findUniqueOrThrow({ where: { id: ids.unrelatedSlide } }),
    ]);
    expect(video.masterLayoutId).toBe(ids.managedLayout);
    expect(video.appliedLayoutSnapshot).toEqual(layout.document);
    expect(mapped.masterLayoutId).toBe(ids.managedLayout);
    expect(mapped.appliedLayoutSnapshot).toEqual(layout.document);
    expect(unrelated.masterLayoutId).toBe(ids.legacyLayout);
    expect(unrelated.appliedLayoutSnapshot).toEqual(beforeChapter.activeLayoutSnapshot);
    expect(await prisma.chapter.findUniqueOrThrow({ where: { id: ids.chapterA } })).toMatchObject({
      activeMasterLayoutId: beforeChapter.activeMasterLayoutId,
      activeLayoutSnapshot: beforeChapter.activeLayoutSnapshot,
    });
  });

  it("refuses a stale revision and a foreign CUSTOM key without changing any slide or Chapter default", async () => {
    const layout = await prisma.masterLayout.findUniqueOrThrow({ where: { id: ids.managedLayout } });
    const beforeSlides = await readSlides();
    const beforeChapter = await prisma.chapter.findUniqueOrThrow({ where: { id: ids.chapterA } });

    expect((await POST(request(ids.managedLayout, new Date(layout.updatedAt.getTime() - 1)), {
      params: Promise.resolve({ chapterId: ids.chapterA }),
    })).status).toBe(409);
    expect((await POST(request(ids.managedLayout, layout.updatedAt, "CUSTOM", [keys.foreign]), {
      params: Promise.resolve({ chapterId: ids.chapterA }),
    })).status).toBe(404);

    expect(await readSlides()).toEqual(beforeSlides);
    expect(await prisma.chapter.findUniqueOrThrow({ where: { id: ids.chapterA } })).toEqual(beforeChapter);
  });

  it("refuses a managed document with a foreign asset before changing any publication row", async () => {
    await prisma.layoutAsset.create({ data: {
      id: ids.foreignAsset,
      chapterId: ids.chapterB,
      filename: "foreign.png",
      originalName: "foreign.png",
      mimeType: "image/png",
      width: 1,
      height: 1,
      sizeBytes: 1,
      sha256: fixtureSha(),
      tags: [],
    } });
    const base = createManagedLayoutDocument("bni-video-centred");
    const foreignDocument = {
      ...base,
      elements: [...base.elements, {
        id: "foreign-asset",
        type: "image" as const,
        bbox: { x: 0, y: 0, w: 1, h: 1 },
        assetId: ids.foreignAsset,
      }],
    };
    const layout = await prisma.masterLayout.update({
      where: { id: ids.managedLayout },
      data: { document: foreignDocument },
    });
    const beforeSlides = await readSlides();
    const beforeChapter = await prisma.chapter.findUniqueOrThrow({ where: { id: ids.chapterA } });

    expect((await POST(request(ids.managedLayout, layout.updatedAt), {
      params: Promise.resolve({ chapterId: ids.chapterA }),
    })).status).toBe(404);

    expect(await readSlides()).toEqual(beforeSlides);
    expect(await prisma.chapter.findUniqueOrThrow({ where: { id: ids.chapterA } })).toEqual(beforeChapter);
  });

  it("publishes a full-slide managed document despite suppressed foreign ChapterTheme references", async () => {
    await prisma.layoutAsset.create({ data: {
      id: ids.foreignAsset,
      chapterId: ids.chapterB,
      filename: "hidden.png",
      originalName: "hidden.png",
      mimeType: "image/png",
      width: 1,
      height: 1,
      sizeBytes: 1,
      sha256: fixtureSha(),
      tags: [],
    } });
    await prisma.chapterTheme.create({ data: {
      chapterId: ids.chapterA,
      logoAssetId: ids.foreignAsset,
      headerAssetId: ids.foreignAsset,
      footerAssetId: ids.foreignAsset,
      bgAssetId: ids.foreignAsset,
      logos: [{ assetId: ids.foreignAsset, xIn: -1, yIn: -1, widthIn: 0, opacity: 1 }],
    } });
    const fullSlide = createManagedLayoutDocument("bni-video-full-slide");
    const layout = await prisma.masterLayout.update({
      where: { id: ids.managedLayout },
      data: { document: fullSlide },
    });

    const response = await POST(request(ids.managedLayout, layout.updatedAt), { params: Promise.resolve({ chapterId: ids.chapterA }) });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, applied: 2 });
    expect((await prisma.slideDefinition.findUniqueOrThrow({ where: { id: ids.videoSlide } })).appliedLayoutSnapshot).toEqual(fullSlide);
  });
});
