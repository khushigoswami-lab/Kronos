import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { POST } from "../route";

const hasFixture = Boolean(process.env.PPT_LIVE_GUARD_TEST_DATABASE_URL);
const describePg = hasFixture ? describe : describe.skip;

const CHAPTER_A = "ppt-guard-pg-layout-a";
const CHAPTER_B = "ppt-guard-pg-layout-b";
const ADMIN_A = "ppt-guard-pg-layout-admin-a";
const ADMIN_INACTIVE = "ppt-guard-pg-layout-admin-inactive";
const SUPER_ADMIN = "ppt-guard-pg-layout-super-admin";

async function createChapter(id: string) {
  return prisma.chapter.create({ data: { id, name: id, slug: id, meetingDay: "WEDNESDAY" } });
}

async function createUser(
  id: string,
  role: "CHAPTER_ADMIN" | "SUPER_ADMIN",
  chapterId: string | null,
  status: "ACTIVE" | "INACTIVE" = "ACTIVE",
) {
  return prisma.user.create({
    data: {
      id,
      email: `${id}@fixture.test`,
      passwordHash: "fixture-only",
      role,
      chapterId,
      firstName: "Fixture",
      lastName: "Operator",
      status,
    },
  });
}

function createRequest(chapterId?: string) {
  const url = new URL("http://fixture.test/api/master-layout");
  if (chapterId) url.searchParams.set("chapterId", chapterId);
  return new NextRequest(url, {
    method: "POST",
    body: JSON.stringify({ name: "Fixture layout", templateKey: "single_person" }),
    headers: { "content-type": "application/json" },
  });
}

describePg("POST master layout live authorization (Postgres fixture)", () => {
  beforeEach(async () => {
    await prisma.chapterModuleSubscription.deleteMany({ where: { chapterId: { in: [CHAPTER_A, CHAPTER_B] } } });
    await prisma.masterLayout.deleteMany({ where: { chapterId: { in: [CHAPTER_A, CHAPTER_B] } } });
    await prisma.user.deleteMany({ where: { id: { in: [ADMIN_A, ADMIN_INACTIVE, SUPER_ADMIN] } } });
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
    await prisma.user.deleteMany({ where: { id: { in: [ADMIN_A, ADMIN_INACTIVE, SUPER_ADMIN] } } });
    await prisma.chapter.deleteMany({ where: { id: { in: [CHAPTER_A, CHAPTER_B] } } });
    vi.clearAllMocks();
  });

  it("allows an active current chapter admin to create within its explicit chapter", async () => {
    await createUser(ADMIN_A, "CHAPTER_ADMIN", CHAPTER_A);
    vi.mocked(auth).mockResolvedValue({ user: { id: ADMIN_A, role: "CHAPTER_ADMIN" } } as never);

    const response = await POST(createRequest(CHAPTER_A));

    expect(response.status).toBe(201);
    expect(await prisma.masterLayout.count({ where: { chapterId: CHAPTER_A } })).toBe(1);
  });

  it("denies an inactive old-session admin before any layout write", async () => {
    await createUser(ADMIN_INACTIVE, "CHAPTER_ADMIN", CHAPTER_A, "INACTIVE");
    vi.mocked(auth).mockResolvedValue({ user: { id: ADMIN_INACTIVE, role: "CHAPTER_ADMIN" } } as never);

    const response = await POST(createRequest(CHAPTER_A));

    expect(response.status).toBe(403);
    expect(await prisma.masterLayout.count({ where: { chapterId: CHAPTER_A } })).toBe(0);
  });

  it("denies a foreign explicit chapter target with zero writes", async () => {
    await createUser(ADMIN_A, "CHAPTER_ADMIN", CHAPTER_A);
    vi.mocked(auth).mockResolvedValue({ user: { id: ADMIN_A, role: "CHAPTER_ADMIN" } } as never);

    const response = await POST(createRequest(CHAPTER_B));

    expect(response.status).toBe(403);
    expect(await prisma.masterLayout.count({ where: { chapterId: CHAPTER_B } })).toBe(0);
  });

  it("requires explicit selected context for an active super admin", async () => {
    await createUser(SUPER_ADMIN, "SUPER_ADMIN", null);
    vi.mocked(auth).mockResolvedValue({ user: { id: SUPER_ADMIN, role: "SUPER_ADMIN" } } as never);

    const response = await POST(createRequest());

    expect(response.status).toBe(400);
    expect(await prisma.masterLayout.count({ where: { chapterId: { in: [CHAPTER_A, CHAPTER_B] } } })).toBe(0);
  });
});
