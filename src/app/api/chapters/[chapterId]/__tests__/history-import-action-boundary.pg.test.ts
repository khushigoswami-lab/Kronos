// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const databaseUrl = process.env.BNI_HISTORY_IMPORT_GUARD_TEST_DATABASE_URL;
if (databaseUrl) {
  const target = new URL(databaseUrl);
  if (
    target.hostname !== "127.0.0.1" ||
    target.port !== "55602" ||
    target.pathname !== "/bni_history_import_review" ||
    process.env.DATABASE_URL !== databaseUrl
  ) {
    throw new Error("history/import route test requires its exact owned loopback fixture");
  }
}

const state = vi.hoisted(() => ({
  session: null as { user: { id: string; role: string; chapterId: string | null } } | null,
}));

vi.mock("@/lib/auth", () => ({ auth: async () => state.session }));
vi.mock("@/lib/import/processor", () => ({
  processImport: vi.fn(),
  processPdfImport: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { GET as fetchHistory } from "@/app/api/chapters/[chapterId]/bni-fetch/history/route";
import { GET as importHistory } from "@/app/api/chapters/[chapterId]/import/history/route";
import { POST as importPost } from "@/app/api/chapters/[chapterId]/import/route";

const suite = databaseUrl ? describe : describe.skip;
const stamp = randomUUID();
let chapterA = "";
let chapterB = "";
let chapterAdmin = "";
let ltFromA = "";
let inactiveAdmin = "";

function params(chapterId: string) {
  return { params: Promise.resolve({ chapterId }) };
}

function session(userId: string, staleRole: "SUPER_ADMIN" | "CHAPTER_ADMIN" | "LT_MEMBER") {
  state.session = { user: { id: userId, role: staleRole, chapterId: chapterA } };
}

function importRequest(chapterId: string) {
  const body = new FormData();
  body.append("reportMonth", "2026-10");
  body.append("weeksInPeriod", "4");
  return new NextRequest(`http://localhost/api/chapters/${chapterId}/import`, { method: "POST", body });
}

suite.sequential("history/import handlers with live PostgreSQL authority", () => {
  beforeAll(async () => {
    const [own, foreign] = await Promise.all([
      prisma.chapter.create({ data: { name: `History own ${stamp}`, slug: `history-own-${stamp}` } }),
      prisma.chapter.create({ data: { name: `History foreign ${stamp}`, slug: `history-foreign-${stamp}` } }),
    ]);
    chapterA = own.id;
    chapterB = foreign.id;
    const [admin, lt, inactive] = await Promise.all([
      prisma.user.create({ data: { email: `history-admin-${stamp}@fixture.invalid`, passwordHash: "fixture", firstName: "Current", lastName: "Admin", role: "CHAPTER_ADMIN", chapterId: chapterA } }),
      prisma.user.create({ data: { email: `history-lt-${stamp}@fixture.invalid`, passwordHash: "fixture", firstName: "Foreign", lastName: "Lt", role: "LT_MEMBER", chapterId: chapterA } }),
      prisma.user.create({ data: { email: `history-inactive-${stamp}@fixture.invalid`, passwordHash: "fixture", firstName: "Inactive", lastName: "Admin", role: "CHAPTER_ADMIN", status: "INACTIVE", chapterId: chapterA } }),
    ]);
    chapterAdmin = admin.id;
    ltFromA = lt.id;
    inactiveAdmin = inactive.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("preserves current own-chapter BNI history, import-history, and import-validation flows", async () => {
    session(chapterAdmin, "LT_MEMBER");
    expect((await fetchHistory(new NextRequest(`http://localhost/api/chapters/${chapterA}/bni-fetch/history`), params(chapterA))).status).toBe(200);

    session(ltFromA, "SUPER_ADMIN");
    expect((await importHistory(new NextRequest(`http://localhost/api/chapters/${chapterA}/import/history`), params(chapterA))).status).toBe(200);

    session(chapterAdmin, "LT_MEMBER");
    const before = await prisma.importBatch.count({ where: { chapterId: chapterA } });
    expect((await importPost(importRequest(chapterA), params(chapterA))).status).toBe(400);
    expect(await prisma.importBatch.count({ where: { chapterId: chapterA } })).toBe(before);
  });

  it("rejects an LT member from chapter A at every chapter-B history/import boundary", async () => {
    session(ltFromA, "SUPER_ADMIN");
    expect((await fetchHistory(new NextRequest(`http://localhost/api/chapters/${chapterB}/bni-fetch/history`), params(chapterB))).status).toBe(403);
    expect((await importHistory(new NextRequest(`http://localhost/api/chapters/${chapterB}/import/history`), params(chapterB))).status).toBe(403);
    const before = await prisma.importBatch.count({ where: { chapterId: chapterB } });
    expect((await importPost(importRequest(chapterB), params(chapterB))).status).toBe(403);
    expect(await prisma.importBatch.count({ where: { chapterId: chapterB } })).toBe(before);
  });

  it("rejects an inactive chapter administrator despite an old super-admin session claim", async () => {
    session(inactiveAdmin, "SUPER_ADMIN");
    expect((await fetchHistory(new NextRequest(`http://localhost/api/chapters/${chapterA}/bni-fetch/history`), params(chapterA))).status).toBe(403);
    expect((await importHistory(new NextRequest(`http://localhost/api/chapters/${chapterA}/import/history`), params(chapterA))).status).toBe(403);
    const before = await prisma.importBatch.count({ where: { chapterId: chapterA } });
    expect((await importPost(importRequest(chapterA), params(chapterA))).status).toBe(403);
    expect(await prisma.importBatch.count({ where: { chapterId: chapterA } })).toBe(before);
  });
});
