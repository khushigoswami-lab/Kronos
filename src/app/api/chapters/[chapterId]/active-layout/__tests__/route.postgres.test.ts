// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { defaultLayoutDocument } from "@/lib/ppt/layout-defaults";
import { PATCH } from "../route";

const databaseUrl = process.env.PPT_LIVE_GUARD_TEST_DATABASE_URL;
if (databaseUrl) {
  const parsed = new URL(databaseUrl);
  if (![["127.0.0.1"], ["localhost"], ["::1"]].flat().includes(parsed.hostname)) {
    throw new Error("PPT_LIVE_GUARD_TEST_DATABASE_URL must be a loopback-only fixture");
  }
  if (process.env.DATABASE_URL !== databaseUrl) {
    throw new Error("DATABASE_URL must exactly match PPT_LIVE_GUARD_TEST_DATABASE_URL");
  }
}

const postgresTest = databaseUrl ? it : it.skip;
const ids = {
  chapterA: randomUUID(),
  chapterB: randomUUID(),
  chapterAdmin: randomUUID(),
  inactiveAdmin: randomUUID(),
  superAdmin: randomUUID(),
  layoutA: randomUUID(),
  layoutB: randomUUID(),
  foreignAsset: randomUUID(),
};
const slugPrefix = `active-layout-live-${process.pid}-${randomUUID().slice(0, 8)}`;

function request(masterLayoutId: string, expectedUpdatedAt?: string | Date) {
  return new NextRequest("http://fixture.test", {
    method: "PATCH",
    body: JSON.stringify({
      masterLayoutId,
      activateCustom: true,
      ...(expectedUpdatedAt
        ? {
            expectedUpdatedAt:
              typeof expectedUpdatedAt === "string"
                ? expectedUpdatedAt
                : expectedUpdatedAt.toISOString(),
          }
        : {}),
    }),
    headers: { "content-type": "application/json" },
  });
}

function session(userId: string, role: string) {
  return { user: { id: userId, role, chapterId: "stale-session-chapter" } } as never;
}

async function reset() {
  await prisma.chapter.updateMany({
    where: { id: { in: [ids.chapterA, ids.chapterB] } },
    data: { activeMasterLayoutId: null, activeLayoutSnapshot: Prisma.DbNull },
  });
  await prisma.masterLayout.deleteMany({ where: { id: { in: [ids.layoutA, ids.layoutB] } } });
  await prisma.layoutAsset.deleteMany({ where: { id: ids.foreignAsset } });
  await prisma.user.deleteMany({ where: { id: { in: [ids.chapterAdmin, ids.inactiveAdmin, ids.superAdmin] } } });
  await prisma.chapter.deleteMany({ where: { id: { in: [ids.chapterA, ids.chapterB] } } });
}

async function seed() {
  await prisma.chapter.createMany({
    data: [
      { id: ids.chapterA, name: "Active layout A", slug: `${slugPrefix}-a`, status: "ACTIVE" },
      { id: ids.chapterB, name: "Active layout B", slug: `${slugPrefix}-b`, status: "ACTIVE" },
    ],
  });
  const ppt = await prisma.module.upsert({ where: { key: "ppt" }, create: { key: "ppt", name: "Owned PPT fixture" }, update: {} });
  const now = Date.now();
  await prisma.chapterModuleSubscription.createMany({ data: [ids.chapterA, ids.chapterB].map((chapterId) => ({
    chapterId, moduleId: ppt.id, currentPeriodStart: new Date(now - 86_400_000), currentPeriodEnd: new Date(now + 86_400_000),
  })) });
  await prisma.user.createMany({
    data: [
      { id: ids.chapterAdmin, email: `${slugPrefix}-admin@example.test`, passwordHash: "fixture", firstName: "Chapter", lastName: "Admin", role: "CHAPTER_ADMIN", status: "ACTIVE", chapterId: ids.chapterA },
      { id: ids.inactiveAdmin, email: `${slugPrefix}-inactive@example.test`, passwordHash: "fixture", firstName: "Inactive", lastName: "Admin", role: "CHAPTER_ADMIN", status: "INACTIVE", chapterId: ids.chapterA },
      { id: ids.superAdmin, email: `${slugPrefix}-super@example.test`, passwordHash: "fixture", firstName: "Super", lastName: "Admin", role: "SUPER_ADMIN", status: "ACTIVE" },
    ],
  });
}

describe("active layout live chapter ownership (PostgreSQL fixture)", () => {
  beforeEach(async () => {
    if (!databaseUrl) return;
    await reset();
    await seed();
  });

  afterAll(async () => {
    if (databaseUrl) await reset();
  });

  postgresTest("allows an active own-chapter editor to apply its layout", async () => {
    const layout = await prisma.masterLayout.create({
      data: { id: ids.layoutA, chapterId: ids.chapterA, name: "owned", document: defaultLayoutDocument("single_person"), createdBy: ids.chapterAdmin, updatedBy: ids.chapterAdmin },
    });
    vi.mocked(auth).mockResolvedValue(session(ids.chapterAdmin, "SUPER_ADMIN"));

    const response = await PATCH(request(ids.layoutA, layout.updatedAt.toISOString()), { params: Promise.resolve({ chapterId: ids.chapterA }) });

    expect(response.status).toBe(200);
    const chapter = await prisma.chapter.findUniqueOrThrow({ where: { id: ids.chapterA } });
    expect(chapter.activeMasterLayoutId).toBe(ids.layoutA);
    expect(chapter.activeLayoutSnapshot).not.toBeNull();
  });

  postgresTest("denies inactive old sessions and a foreign layout with zero target-chapter activation", async () => {
    const layout = await prisma.masterLayout.create({
      data: { id: ids.layoutB, chapterId: ids.chapterB, name: "foreign", document: defaultLayoutDocument("single_person"), createdBy: ids.superAdmin, updatedBy: ids.superAdmin },
    });
    vi.mocked(auth).mockResolvedValue(session(ids.inactiveAdmin, "SUPER_ADMIN"));
    expect((await PATCH(request(ids.layoutB), { params: Promise.resolve({ chapterId: ids.chapterA }) })).status).toBe(403);
    expect((await prisma.chapter.findUniqueOrThrow({ where: { id: ids.chapterA } })).activeMasterLayoutId).toBeNull();

    vi.mocked(auth).mockResolvedValue(session(ids.superAdmin, "CHAPTER_ADMIN"));
    expect((await PATCH(request(ids.layoutB, layout.updatedAt.toISOString()), { params: Promise.resolve({ chapterId: ids.chapterA }) })).status).toBe(404);
    expect((await prisma.chapter.findUniqueOrThrow({ where: { id: ids.chapterA } })).activeMasterLayoutId).toBeNull();
  });

  postgresTest("rejects a same-chapter layout that embeds a foreign private asset", async () => {
    await prisma.layoutAsset.create({
      data: { id: ids.foreignAsset, chapterId: ids.chapterB, filename: "foreign.png", originalName: "foreign.png", mimeType: "image/png", width: 1, height: 1, sizeBytes: 1, sha256: "a".repeat(64), tags: [] },
    });
    const document = {
      ...defaultLayoutDocument("single_person"),
      elements: [{ id: "foreign-image", type: "image", bbox: { x: 0, y: 0, w: 1, h: 1 }, assetId: ids.foreignAsset }],
    };
    const layout = await prisma.masterLayout.create({
      data: { id: ids.layoutA, chapterId: ids.chapterA, name: "foreign-asset", document, createdBy: ids.chapterAdmin, updatedBy: ids.chapterAdmin },
    });
    vi.mocked(auth).mockResolvedValue(session(ids.chapterAdmin, "CHAPTER_ADMIN"));

    const response = await PATCH(request(ids.layoutA, layout.updatedAt.toISOString()), { params: Promise.resolve({ chapterId: ids.chapterA }) });

    expect(response.status).toBe(404);
    expect((await prisma.chapter.findUniqueOrThrow({ where: { id: ids.chapterA } })).activeMasterLayoutId).toBeNull();
  });
});
