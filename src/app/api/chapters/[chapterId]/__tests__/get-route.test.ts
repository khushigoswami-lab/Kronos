import { encryptPin } from "@/lib/public-pin";
import { NextResponse } from "next/server";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: { findFirst: vi.fn(), findUnique: vi.fn() },
  },
}));
vi.mock("@/lib/chapter-access", () => ({
  archivedSlugForSoftDelete: vi.fn(),
  userCanAccessChapter: vi.fn(),
}));
vi.mock("@/lib/scoring/calculator", () => ({ recalculateAllScores: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendChapterSettingsChangeEmail: vi.fn() }));

import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { GET } from "../route";

const actualKronos = {
  id: "11111111-1111-4111-8111-111111111111",
  slug: "kronos",
  name: "Kronos",
  status: "ACTIVE",
  _count: { members: 8, users: 2 },
  users: [],
};

const referenceKronos = {
  id: "22222222-2222-4222-8222-222222222222",
  slug: "test-kronos",
  name: "Kronos1",
  status: "ACTIVE",
  _count: { members: 88, users: 3 },
  users: [],
};

type ChapterLookupArgs = {
  where: { id?: string; slug?: string; OR?: Array<{ slug?: string }> };
};

type ChapterDetailArgs = { where: { id: string } };

function requestFor(chapterId: string) {
  return new Request(`http://localhost/api/chapters/${chapterId}`) as never;
}

function paramsFor(chapterId: string) {
  return { params: Promise.resolve({ chapterId }) };
}

describe("GET /api/chapters/[chapterId]", () => {
  beforeEach(() => {
    vi.stubEnv("APP_SECRET", "synthetic-k4-only-0123456789abcdef0123456789");
    vi.resetAllMocks();
    // K6.2 consumes live capabilities to choose the chapter response projection.
    vi.mocked(authorizeChapterAction).mockResolvedValue({ ok: true, actor: {
      userId: "super-admin", chapterId: actualKronos.id, role: "SUPER_ADMIN",
      memberId: null, capabilities: ["member.read", "settings.manage"], permissionRevision: "fixture-v1",
    } });
    vi.mocked(auth).mockResolvedValue({
      user: { id: "super-admin", role: "SUPER_ADMIN" },
    } as never);
  });

  afterEach(() => vi.unstubAllEnvs());
  it("authorized chapter read still returns the decrypted PIN used by Traffic Lights", async () => {
    const encrypted = encryptPin("7890");
    vi.mocked(prisma.chapter.findFirst).mockResolvedValue(actualKronos as never);
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ ...actualKronos, settings: { publicPin: encrypted } } as never);
    const response = await GET(requestFor(actualKronos.id), paramsFor(actualKronos.id));
    expect(response.status).toBe(200);
    expect((await response.json()).data.settings.publicPin).toBe("7890");
  });

  it("returns the exact kronos chapter when the reference chapter is also present", async () => {
    vi.mocked(prisma.chapter.findFirst).mockImplementation((async (
      args: unknown,
    ) => {
      const where = (args as ChapterLookupArgs).where;
      if (where.id === actualKronos.id || where.slug === actualKronos.slug) {
        return actualKronos as never;
      }
      if (
        where.id === referenceKronos.id ||
        where.OR?.some((entry) => entry.slug === referenceKronos.slug)
      ) {
        return referenceKronos as never;
      }
      return null as never;
    }) as never);
    vi.mocked(prisma.chapter.findUnique).mockImplementation((async (
      args: unknown,
    ) => {
      return (args as ChapterDetailArgs).where.id === actualKronos.id
        ? (actualKronos as never)
        : (null as never);
    }) as never);

    const response = await GET(requestFor("kronos"), paramsFor("kronos"));

    expect(response.status).toBe(200);
    expect(authorizeChapterAction).toHaveBeenCalledWith({ user: { id: "super-admin", role: "SUPER_ADMIN" } }, actualKronos.id, "member.read");
    await expect(response.json()).resolves.toMatchObject({
      data: {
        id: "11111111-1111-4111-8111-111111111111",
        slug: "kronos",
        name: "Kronos",
      },
    });
  });

  it("denies a cached super-admin label when the live chapter guard rejects the actor", async () => {
    vi.mocked(prisma.chapter.findFirst).mockResolvedValue(actualKronos as never);
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue(actualKronos as never);
    vi.mocked(authorizeChapterAction).mockResolvedValue({ ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) });

    const response = await GET(requestFor("kronos"), paramsFor("kronos"));

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: "Forbidden" });
    expect(authorizeChapterAction).toHaveBeenCalledWith({ user: { id: "super-admin", role: "SUPER_ADMIN" } }, actualKronos.id, "member.read");
  });

  it("does not treat the reference chapter name as an alternate route slug", async () => {
    vi.mocked(prisma.chapter.findFirst).mockImplementation((async (
      args: unknown,
    ) => {
      const where = (args as ChapterLookupArgs).where;
      if (where.slug === "kronos1") return null as never;
      if (where.OR?.some((entry) => entry.slug === "test-kronos")) {
        return referenceKronos as never;
      }
      return null as never;
    }) as never);

    const response = await GET(requestFor("kronos1"), paramsFor("kronos1"));

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      error: "Chapter not found",
    });
  });
});
