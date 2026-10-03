import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { defaultLayoutDocument } from "@/lib/ppt/layout-defaults";
import { POST } from "../route";

const hasFixture = Boolean(process.env.PPT_LIVE_GUARD_TEST_DATABASE_URL);
const describePg = hasFixture ? describe : describe.skip;

const CHAPTER_A = "ppt-guard-pg-target-a";
const CHAPTER_B = "ppt-guard-pg-target-b";
const ADMIN_A = "ppt-guard-pg-target-admin-a";
const ADMIN_INACTIVE = "ppt-guard-pg-target-admin-inactive";
const LAYOUT_A = "ppt-guard-pg-target-layout-a";
const LAYOUT_B = "ppt-guard-pg-target-layout-b";

async function reset() {
  await prisma.chapter.updateMany({
    where: { id: { in: [CHAPTER_A, CHAPTER_B] } },
    data: { activeMasterLayoutId: null, activeLayoutSnapshot: Prisma.DbNull },
  });
  await prisma.masterLayout.deleteMany({ where: { id: { in: [LAYOUT_A, LAYOUT_B] } } });
  await prisma.user.deleteMany({ where: { id: { in: [ADMIN_A, ADMIN_INACTIVE] } } });
  await prisma.chapter.deleteMany({ where: { id: { in: [CHAPTER_A, CHAPTER_B] } } });
}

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

async function createLayout(id: string, chapterId: string, userId: string) {
  return prisma.masterLayout.create({
    data: {
      id,
      chapterId,
      name: id,
      document: defaultLayoutDocument("single_person"),
      createdBy: userId,
      updatedBy: userId,
    },
  });
}

function request(layoutId: string) {
  return new NextRequest("http://fixture.test", {
    method: "POST",
    body: JSON.stringify({ masterLayoutId: layoutId, scope: "ALL" }),
    headers: { "content-type": "application/json" },
  });
}

describePg("target layout live authorization (Postgres fixture)", () => {
  beforeEach(async () => {
    await reset();
    await createChapter(CHAPTER_A);
    await createChapter(CHAPTER_B);
  });

  afterEach(async () => {
    await reset();
    vi.clearAllMocks();
  });

  it("allows an active own-chapter admin to activate its owned layout", async () => {
    await createUser(ADMIN_A, CHAPTER_A);
    await createLayout(LAYOUT_A, CHAPTER_A, ADMIN_A);
    vi.mocked(auth).mockResolvedValue({ user: { id: ADMIN_A, role: "CHAPTER_ADMIN" } } as never);

    const response = await POST(request(LAYOUT_A), { params: Promise.resolve({ chapterId: CHAPTER_A }) });

    expect(response.status).toBe(200);
    expect((await prisma.chapter.findUniqueOrThrow({ where: { id: CHAPTER_A } })).activeMasterLayoutId).toBe(LAYOUT_A);
  });

  it("denies an inactive old-session admin before changing the chapter layout", async () => {
    await createUser(ADMIN_INACTIVE, CHAPTER_A, "INACTIVE");
    await createLayout(LAYOUT_A, CHAPTER_A, ADMIN_INACTIVE);
    vi.mocked(auth).mockResolvedValue({ user: { id: ADMIN_INACTIVE, role: "CHAPTER_ADMIN" } } as never);

    const response = await POST(request(LAYOUT_A), { params: Promise.resolve({ chapterId: CHAPTER_A }) });

    expect(response.status).toBe(403);
    expect((await prisma.chapter.findUniqueOrThrow({ where: { id: CHAPTER_A } })).activeMasterLayoutId).toBeNull();
  });

  it("denies a foreign target before activating its layout", async () => {
    await createUser(ADMIN_A, CHAPTER_A);
    await createLayout(LAYOUT_B, CHAPTER_B, ADMIN_A);
    vi.mocked(auth).mockResolvedValue({ user: { id: ADMIN_A, role: "CHAPTER_ADMIN" } } as never);

    const response = await POST(request(LAYOUT_B), { params: Promise.resolve({ chapterId: CHAPTER_B }) });

    expect(response.status).toBe(403);
    expect((await prisma.chapter.findUniqueOrThrow({ where: { id: CHAPTER_B } })).activeMasterLayoutId).toBeNull();
  });
});
