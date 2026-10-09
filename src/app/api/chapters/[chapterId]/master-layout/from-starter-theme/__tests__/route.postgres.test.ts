import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { POST } from "../route";

const hasFixture = Boolean(process.env.PPT_LIVE_GUARD_TEST_DATABASE_URL);
const describePg = hasFixture ? describe : describe.skip;

const CHAPTER_A = "ppt-guard-pg-starter-a";
const CHAPTER_B = "ppt-guard-pg-starter-b";
const USER_A = "ppt-guard-pg-starter-user-a";
const USER_INACTIVE = "ppt-guard-pg-starter-user-inactive";

async function createChapter(id: string) {
  return prisma.chapter.create({
    data: { id, name: id, slug: id, meetingDay: "WEDNESDAY" },
  });
}

async function createUser(id: string, chapterId: string, status: "ACTIVE" | "INACTIVE" = "ACTIVE") {
  return prisma.user.create({
    data: {
      id,
      email: `${id}@fixture.test`,
      passwordHash: "fixture-only",
      role: "CHAPTER_ADMIN",
      chapterId,
      firstName: "Fixture",
      lastName: "Operator",
      status,
    },
  });
}

function request() {
  return new NextRequest("http://fixture.test", {
    method: "POST",
    body: JSON.stringify({ starterThemeKey: "deep-navy" }),
    headers: { "content-type": "application/json" },
  });
}

describePg("POST starter master layout live authorization (Postgres fixture)", () => {
  beforeEach(async () => {
    await prisma.chapterModuleSubscription.deleteMany({ where: { chapterId: { in: [CHAPTER_A, CHAPTER_B] } } });
    await prisma.masterLayout.deleteMany({ where: { chapterId: { in: [CHAPTER_A, CHAPTER_B] } } });
    await prisma.user.deleteMany({ where: { id: { in: [USER_A, USER_INACTIVE] } } });
    await prisma.chapter.deleteMany({ where: { id: { in: [CHAPTER_A, CHAPTER_B] } } });
    await createChapter(CHAPTER_A);
    await createChapter(CHAPTER_B);
    const ppt = await prisma.module.upsert({
      where: { key: "ppt" },
      create: { key: "ppt", name: "Fixture PPT" },
      update: {},
    });
    const now = Date.now();
    await prisma.chapterModuleSubscription.create({
      data: {
        chapterId: CHAPTER_A,
        moduleId: ppt.id,
        currentPeriodStart: new Date(now - 86_400_000),
        currentPeriodEnd: new Date(now + 30 * 86_400_000),
      },
    });
  });

  afterEach(async () => {
    await prisma.chapterModuleSubscription.deleteMany({ where: { chapterId: { in: [CHAPTER_A, CHAPTER_B] } } });
    await prisma.masterLayout.deleteMany({ where: { chapterId: { in: [CHAPTER_A, CHAPTER_B] } } });
    await prisma.user.deleteMany({ where: { id: { in: [USER_A, USER_INACTIVE] } } });
    await prisma.chapter.deleteMany({ where: { id: { in: [CHAPTER_A, CHAPTER_B] } } });
    vi.clearAllMocks();
  });

  it("allows the current active owning admin and records that live actor", async () => {
    await createUser(USER_A, CHAPTER_A);
    vi.mocked(auth).mockResolvedValue({ user: { id: USER_A, role: "CHAPTER_ADMIN" } } as never);

    const response = await POST(request(), { params: Promise.resolve({ chapterId: CHAPTER_A }) });

    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.layout).toMatchObject({ chapterId: CHAPTER_A, createdBy: USER_A, updatedBy: USER_A });
    expect(await prisma.masterLayout.count({ where: { chapterId: CHAPTER_A } })).toBe(1);
  });

  it("denies an inactive user behind an old session before creating a layout", async () => {
    await createUser(USER_INACTIVE, CHAPTER_A, "INACTIVE");
    vi.mocked(auth).mockResolvedValue({ user: { id: USER_INACTIVE, role: "CHAPTER_ADMIN" } } as never);

    const response = await POST(request(), { params: Promise.resolve({ chapterId: CHAPTER_A }) });

    expect(response.status).toBe(403);
    expect(await prisma.masterLayout.count({ where: { chapterId: CHAPTER_A } })).toBe(0);
  });

  it("denies an owning admin's foreign chapter target with zero foreign writes", async () => {
    await createUser(USER_A, CHAPTER_A);
    vi.mocked(auth).mockResolvedValue({ user: { id: USER_A, role: "CHAPTER_ADMIN" } } as never);

    const response = await POST(request(), { params: Promise.resolve({ chapterId: CHAPTER_B }) });

    expect(response.status).toBe(403);
    expect(await prisma.masterLayout.count({ where: { chapterId: CHAPTER_B } })).toBe(0);
  });
});
