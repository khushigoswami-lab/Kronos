// @vitest-environment node
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const url = process.env.BNI_CORE_ROUTE_GUARD_DATABASE_URL;
if (url) {
  const parsed = new URL(url);
  if (
    parsed.hostname !== "127.0.0.1" ||
    parsed.port !== "54682" ||
    parsed.pathname !== "/bni_core_route_guard_20261003"
  ) {
    throw new Error("Exact owned core-route guard fixture required");
  }
}

const state = vi.hoisted(() => ({
  db: null as PrismaClient | null,
  writes: [] as string[],
  auth: vi.fn(),
}));

vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  state.db = new PrismaClient({
    datasources: {
      db: {
        url: process.env.BNI_CORE_ROUTE_GUARD_DATABASE_URL ?? "postgresql://unused:unused@127.0.0.1:1/unused",
      },
    },
  });
  state.db.$use(async (params, next) => {
    if (["create", "createMany", "update", "updateMany", "upsert", "delete", "deleteMany", "executeRaw"].includes(params.action)) {
      state.writes.push(`${params.model}:${params.action}`);
    }
    return next(params);
  });
  return { prisma: state.db };
});
vi.mock("@/lib/auth", () => ({ auth: state.auth }));
vi.mock("@/lib/email", () => ({ sendChapterSettingsChangeEmail: vi.fn() }));

import { PUT } from "../route";
import { PATCH } from "../settings/route";
import { POST as switchChapter } from "../../../me/chapter-access/switch/route";

const db = () => state.db!;
const routeParams = (chapterId: string) => ({ params: Promise.resolve({ chapterId }) });

async function fixture() {
  const chapter = await db().chapter.create({
    data: { name: "Core route guard fixture", slug: `core-guard-${randomUUID()}` },
  });
  const user = await db().user.create({
    data: {
      email: `${randomUUID()}@fixture.invalid`,
      passwordHash: "fixture",
      firstName: "Core",
      lastName: "Guard",
      role: "CHAPTER_ADMIN",
      chapterId: chapter.id,
    },
  });
  return { chapter, user };
}

afterAll(() => db().$disconnect());

describe.skipIf(!url).sequential("core route live authority", () => {
  it("rejects a stale super-admin PUT when the current user is inactive without any route write", async () => {
    const { chapter, user } = await fixture();
    await db().user.update({ where: { id: user.id }, data: { status: "INACTIVE" } });
    state.writes.length = 0;
    state.auth.mockResolvedValue({ user: { id: user.id, role: "SUPER_ADMIN" } });

    const response = await PUT(
      new NextRequest(`http://localhost/api/chapters/${chapter.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Should not persist" }),
      }),
      routeParams(chapter.id),
    );

    expect(response.status).toBe(403);
    expect(state.writes).toEqual([]);
  });

  it("rejects a stale chapter-admin settings patch after the live account is revoked without any route write", async () => {
    const { chapter, user } = await fixture();
    await db().user.update({ where: { id: user.id }, data: { status: "INACTIVE" } });
    state.writes.length = 0;
    state.auth.mockResolvedValue({ user: { id: user.id, role: "CHAPTER_ADMIN" } });

    const response = await PATCH(
      new NextRequest(`http://localhost/api/chapters/${chapter.id}/settings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requireProfileOtp: true }),
      }),
      routeParams(chapter.id),
    );

    expect(response.status).toBe(403);
    expect(state.writes).toEqual([]);
  });

  it("rejects a stale chapter-admin chapter switch after the live role is demoted without any route write", async () => {
    const { chapter, user } = await fixture();
    await db().user.update({ where: { id: user.id }, data: { role: "LT_MEMBER" } });
    state.writes.length = 0;
    state.auth.mockResolvedValue({ user: { id: user.id, role: "CHAPTER_ADMIN" } });

    const response = await switchChapter(
      new NextRequest("http://localhost/api/me/chapter-access/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chapterId: chapter.id }),
      }),
    );

    expect(response.status).toBe(403);
    expect(state.writes).toEqual([]);
  });
});
