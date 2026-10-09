import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { POST } from "../route";

const hasFixture = Boolean(process.env.PPT_LIVE_GUARD_TEST_DATABASE_URL);
const describePg = hasFixture ? describe : describe.skip;

const CHAPTER_A = "ppt-guard-pg-slide-a";
const CHAPTER_B = "ppt-guard-pg-slide-b";
const ADMIN_A = "ppt-guard-pg-slide-admin-a";
const ADMIN_INACTIVE = "ppt-guard-pg-slide-admin-inactive";

async function createChapter(id: string) {
  return prisma.chapter.create({ data: { id, name: id, slug: id, meetingDay: "WEDNESDAY" } });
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

function request(label: string) {
  return new NextRequest("http://fixture.test", {
    method: "POST",
    body: JSON.stringify({
      slideKey: `custom-${label.toLowerCase().replace(/\s+/g, "-")}`,
      label,
      slideType: "STATIC",
      section: "Fixture",
      templateKey: "single_person",
    }),
    headers: { "content-type": "application/json" },
  });
}

describePg("POST slide definitions live authorization (Postgres fixture)", () => {
  beforeEach(async () => {
    await prisma.chapterModuleSubscription.deleteMany({ where: { chapterId: { in: [CHAPTER_A, CHAPTER_B] } } });
    await prisma.slideDefinition.deleteMany({ where: { chapterId: { in: [CHAPTER_A, CHAPTER_B] } } });
    await prisma.user.deleteMany({ where: { id: { in: [ADMIN_A, ADMIN_INACTIVE] } } });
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
    await prisma.slideDefinition.deleteMany({ where: { chapterId: { in: [CHAPTER_A, CHAPTER_B] } } });
    await prisma.user.deleteMany({ where: { id: { in: [ADMIN_A, ADMIN_INACTIVE] } } });
    await prisma.chapter.deleteMany({ where: { id: { in: [CHAPTER_A, CHAPTER_B] } } });
    vi.clearAllMocks();
  });

  it("allows an active chapter admin to add a slide in its chapter", async () => {
    await createUser(ADMIN_A, CHAPTER_A);
    vi.mocked(auth).mockResolvedValue({ user: { id: ADMIN_A, role: "CHAPTER_ADMIN" } } as never);

    const response = await POST(request("Own slide"), { params: Promise.resolve({ chapterId: CHAPTER_A }) });

    expect(response.status).toBe(201);
    expect(await prisma.slideDefinition.count({ where: { chapterId: CHAPTER_A } })).toBe(1);
  });

  it("denies an inactive old-session admin before the section transaction", async () => {
    await createUser(ADMIN_INACTIVE, CHAPTER_A, "INACTIVE");
    vi.mocked(auth).mockResolvedValue({ user: { id: ADMIN_INACTIVE, role: "CHAPTER_ADMIN" } } as never);

    const response = await POST(request("Inactive slide"), { params: Promise.resolve({ chapterId: CHAPTER_A }) });

    expect(response.status).toBe(403);
    expect(await prisma.slideDefinition.count({ where: { chapterId: CHAPTER_A } })).toBe(0);
  });

  it("denies a foreign chapter before inserting a slide", async () => {
    await createUser(ADMIN_A, CHAPTER_A);
    vi.mocked(auth).mockResolvedValue({ user: { id: ADMIN_A, role: "CHAPTER_ADMIN" } } as never);

    const response = await POST(request("Foreign slide"), { params: Promise.resolve({ chapterId: CHAPTER_B }) });

    expect(response.status).toBe(403);
    expect(await prisma.slideDefinition.count({ where: { chapterId: CHAPTER_B } })).toBe(0);
  });
});
