import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: { findFirst: vi.fn() },
    userChapterAccess: { findUnique: vi.fn() },
    user: { findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/chapter-access", () => ({
  userCanAccessChapter: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { userCanAccessChapter } from "@/lib/chapter-access";
import {
  assertChapterRouteAccess,
  resolveChapterFromRouteParam,
  userMayAccessChapterRoute,
} from "../chapter-api-access";

type ChapterLookupArgs = {
  where: { slug?: string; OR?: Array<{ slug?: string }> };
};

describe("userMayAccessChapterRoute", () => {
  beforeEach(() => vi.clearAllMocks());

  it("allows SUPER_ADMIN without access lookup", async () => {
    await expect(
      userMayAccessChapterRoute({ id: "u1", role: "SUPER_ADMIN" }, "ch-1"),
    ).resolves.toBe(true);
    expect(userCanAccessChapter).not.toHaveBeenCalled();
  });

  it("delegates to userCanAccessChapter for chapter admins", async () => {
    vi.mocked(userCanAccessChapter).mockResolvedValue(true);
    await expect(
      userMayAccessChapterRoute(
        { id: "u1", role: "CHAPTER_ADMIN" },
        "ch-poseidon",
      ),
    ).resolves.toBe(true);
    expect(userCanAccessChapter).toHaveBeenCalledWith(
      "u1",
      "CHAPTER_ADMIN",
      "ch-poseidon",
    );
  });
});

describe("assertChapterRouteAccess", () => {
  beforeEach(() => vi.clearAllMocks());

  it("resolves slug and allows supporting chapter access", async () => {
    vi.mocked(prisma.chapter.findFirst).mockResolvedValue({
      id: "ch-poseidon",
      slug: "poseidon",
      name: "Poseidon",
      status: "ACTIVE",
    } as never);
    vi.mocked(userCanAccessChapter).mockResolvedValue(true);

    const result = await assertChapterRouteAccess(
      { id: "u1", role: "CHAPTER_ADMIN" },
      "poseidon",
    );
    expect(result).toEqual({
      chapter: {
        id: "ch-poseidon",
        slug: "poseidon",
        name: "Poseidon",
        status: "ACTIVE",
      },
    });
  });
});

describe("resolveChapterFromRouteParam", () => {
  beforeEach(() => vi.clearAllMocks());

  it("keeps the kronos URL scoped to the chapter whose exact slug is kronos", async () => {
    const kronos = {
      id: "chapter-kronos",
      slug: "kronos",
      name: "Kronos",
      status: "ACTIVE",
    };
    const testKronos = {
      id: "chapter-test-kronos",
      slug: "test-kronos",
      name: "Kronos1",
      status: "ACTIVE",
    };

    vi.mocked(prisma.chapter.findFirst).mockImplementation((async (
      args: unknown,
    ) => {
      const where = (args as ChapterLookupArgs).where;
      if (where.slug === "kronos") return kronos as never;
      // This mimics the live ambiguity: the historic OR query returns the
      // reference chapter whenever it includes the legacy alias.
      if (where.OR?.some((entry) => entry.slug === "test-kronos")) {
        return testKronos as never;
      }
      return null as never;
    }) as never);

    await expect(resolveChapterFromRouteParam("Kronos")).resolves.toEqual(
      kronos,
    );
  });

  it("does not resolve a chapter display name as a route slug", async () => {
    vi.mocked(prisma.chapter.findFirst).mockImplementation((async (
      args: unknown,
    ) => {
      return (args as ChapterLookupArgs).where.slug === "kronos1"
        ? (null as never)
        : ({
            id: "chapter-test-kronos",
            slug: "test-kronos",
            name: "Kronos1",
            status: "ACTIVE",
          } as never);
    }) as never);

    await expect(resolveChapterFromRouteParam("Kronos1")).resolves.toBeNull();
  });
});
