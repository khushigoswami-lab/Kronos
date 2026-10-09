// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";

import { authorizePptChapterAction } from "../authorization";

function isolatedDatabaseUrl(): string | null {
  const databaseUrl = process.env.PPT_LIVE_GUARD_TEST_DATABASE_URL;
  if (!databaseUrl) return null;

  const parsed = new URL(databaseUrl);
  if (!["127.0.0.1", "localhost", "::1"].includes(parsed.hostname)) {
    throw new Error("PPT_LIVE_GUARD_TEST_DATABASE_URL must point to a loopback PostgreSQL fixture.");
  }
  if (process.env.DATABASE_URL !== databaseUrl) {
    throw new Error("DATABASE_URL must exactly match PPT_LIVE_GUARD_TEST_DATABASE_URL for this fixture.");
  }
  return databaseUrl;
}

const databaseUrl = isolatedDatabaseUrl();
const postgresTest = databaseUrl ? it : it.skip;
const prisma = databaseUrl
  ? new PrismaClient({ datasources: { db: { url: databaseUrl } } })
  : null;
const slugPrefix = `ppt-live-guard-fixture-${process.pid}-${randomUUID().slice(0, 8)}`;
const ids = {
  chapterA: randomUUID(),
  chapterB: randomUUID(),
  chapterAdmin: randomUUID(),
  foreignAdmin: randomUUID(),
  inactiveAdmin: randomUUID(),
  showrunnerMember: randomUUID(),
  showrunnerUser: randomUUID(),
  showrunnerRole: randomUUID(),
  showrunnerDesignation: randomUUID(),
  superAdmin: randomUUID(),
};

function session(userId: string, role = "SUPER_ADMIN", chapterId: string | null = "stale-session-chapter") {
  return { user: { id: userId, role, chapterId } } as never;
}

describe("PPT live actor authorization PostgreSQL fixture", () => {
  beforeAll(async () => {
    if (!prisma) return;
    await prisma.chapterModuleSubscription.deleteMany({
      where: {
        OR: [
          { chapterId: { in: [ids.chapterA, ids.chapterB] } },
          { chapter: { slug: { startsWith: slugPrefix } } },
        ],
      },
    });
    await prisma.user.deleteMany({ where: { email: { startsWith: slugPrefix } } });
    await prisma.chapter.deleteMany({ where: { slug: { startsWith: slugPrefix } } });

    await prisma.chapter.createMany({
      data: [
        { id: ids.chapterA, name: "PPT Guard A", slug: `${slugPrefix}-a`, status: "ACTIVE" },
        { id: ids.chapterB, name: "PPT Guard B", slug: `${slugPrefix}-b`, status: "ACTIVE" },
      ],
    });
    const ppt = await prisma.module.upsert({
      where: { key: "ppt" },
      create: { key: "ppt", name: "Fixture PPT" },
      update: {},
    });
    const now = Date.now();
    await prisma.chapterModuleSubscription.create({
      data: {
        chapterId: ids.chapterA,
        moduleId: ppt.id,
        currentPeriodStart: new Date(now - 86_400_000),
        currentPeriodEnd: new Date(now + 30 * 86_400_000),
      },
    });
    await prisma.member.create({
      data: {
        id: ids.showrunnerMember,
        chapterId: ids.chapterA,
        firstName: "Fixture",
        lastName: "Showrunner",
        email: `${slugPrefix}-showrunner-member@example.test`,
        company: "Fixture",
        category: "Fixture",
        joinDate: new Date("2026-10-03T00:00:00.000Z"),
        status: "ACTIVE",
      },
    });
    await prisma.roleDefinition.create({
      data: {
        id: ids.showrunnerRole,
        chapterId: ids.chapterA,
        name: "Showrunner",
        slug: "showrunner",
        isActive: true,
      },
    });
    await prisma.chapterDesignation.create({
      data: {
        id: ids.showrunnerDesignation,
        chapterId: ids.chapterA,
        memberId: ids.showrunnerMember,
        roleDefinitionId: ids.showrunnerRole,
      },
    });
    await prisma.user.createMany({
      data: [
        {
          id: ids.chapterAdmin,
          email: `${slugPrefix}-chapter-admin@example.test`,
          passwordHash: "fixture",
          firstName: "Chapter",
          lastName: "Admin",
          role: "CHAPTER_ADMIN",
          status: "ACTIVE",
          chapterId: ids.chapterA,
        },
        {
          id: ids.foreignAdmin,
          email: `${slugPrefix}-foreign-admin@example.test`,
          passwordHash: "fixture",
          firstName: "Foreign",
          lastName: "Admin",
          role: "CHAPTER_ADMIN",
          status: "ACTIVE",
          chapterId: ids.chapterB,
        },
        {
          id: ids.inactiveAdmin,
          email: `${slugPrefix}-inactive-admin@example.test`,
          passwordHash: "fixture",
          firstName: "Inactive",
          lastName: "Admin",
          role: "CHAPTER_ADMIN",
          status: "INACTIVE",
          chapterId: ids.chapterA,
        },
        {
          id: ids.showrunnerUser,
          email: `${slugPrefix}-showrunner@example.test`,
          passwordHash: "fixture",
          firstName: "Showrunner",
          lastName: "Operator",
          role: "LT_MEMBER",
          status: "ACTIVE",
          chapterId: ids.chapterA,
          memberId: ids.showrunnerMember,
          allowedPages: [],
        },
        {
          id: ids.superAdmin,
          email: `${slugPrefix}-super-admin@example.test`,
          passwordHash: "fixture",
          firstName: "Super",
          lastName: "Admin",
          role: "SUPER_ADMIN",
          status: "ACTIVE",
          chapterId: ids.chapterA,
        },
      ],
    });
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.chapterModuleSubscription.deleteMany({
      where: {
        OR: [
          { chapterId: { in: [ids.chapterA, ids.chapterB] } },
          { chapter: { slug: { startsWith: slugPrefix } } },
        ],
      },
    });
    await prisma.user.deleteMany({ where: { email: { startsWith: slugPrefix } } });
    await prisma.chapter.deleteMany({ where: { slug: { startsWith: slugPrefix } } });
    await prisma.$disconnect();
  });

  postgresTest("allows a live same-chapter Chapter Admin and Showrunner for the typed PPT capabilities", async () => {
    await expect(
      authorizePptChapterAction(session(ids.chapterAdmin, "LT_MEMBER"), ids.chapterA, "ppt.generate"),
    ).resolves.toMatchObject({ ok: true, chapterId: ids.chapterA });

    for (const capability of ["ppt.read", "ppt.edit", "ppt.generate"] as const) {
      await expect(
        authorizePptChapterAction(session(ids.showrunnerUser, "CHAPTER_ADMIN"), ids.chapterA, capability),
      ).resolves.toMatchObject({ ok: true, chapterId: ids.chapterA });
    }
  });

  postgresTest("denies foreign, inactive, revoked-designation, and no-context old sessions from live state", async () => {
    await expect(
      authorizePptChapterAction(session(ids.foreignAdmin), ids.chapterA, "ppt.read"),
    ).resolves.toMatchObject({ ok: false, status: 403 });
    await expect(
      authorizePptChapterAction(session(ids.inactiveAdmin, "SUPER_ADMIN"), ids.chapterA, "ppt.edit"),
    ).resolves.toMatchObject({ ok: false, status: 403 });
    await expect(
      authorizePptChapterAction(session(ids.superAdmin, "SUPER_ADMIN", ids.chapterA), null, "ppt.read"),
    ).resolves.toMatchObject({ ok: false, status: 400 });

    await prisma!.chapterDesignation.delete({ where: { id: ids.showrunnerDesignation } });
    await expect(
      authorizePptChapterAction(session(ids.showrunnerUser, "SUPER_ADMIN"), ids.chapterA, "ppt.generate"),
    ).resolves.toMatchObject({ ok: false, status: 403 });
  });
});
