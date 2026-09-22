import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    userChapterAccess: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      upsert: vi.fn(),
    },
    chapter: { findUnique: vi.fn() },
  },
}));

import { prisma } from "@/lib/prisma";
import { userCanAccessChapter, listAccessibleChapters } from "../chapter-access";

describe("userCanAccessChapter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allows SUPER_ADMIN for any chapter", async () => {
    await expect(
      userCanAccessChapter("u1", "SUPER_ADMIN", "ch-2"),
    ).resolves.toBe(true);
    expect(prisma.userChapterAccess.findUnique).not.toHaveBeenCalled();
  });

  it("allows when home chapter matches", async () => {
    await expect(
      userCanAccessChapter("u1", "CHAPTER_ADMIN", "ch-1", "ch-1"),
    ).resolves.toBe(true);
  });

  it("allows when UserChapterAccess row exists", async () => {
    vi.mocked(prisma.userChapterAccess.findUnique).mockResolvedValue({
      id: "a1",
    } as never);
    await expect(
      userCanAccessChapter("u1", "CHAPTER_ADMIN", "ch-2", "ch-1"),
    ).resolves.toBe(true);
  });

  it("denies when no home match and no access row", async () => {
    vi.mocked(prisma.userChapterAccess.findUnique).mockResolvedValue(null);
    await expect(
      userCanAccessChapter("u1", "CHAPTER_ADMIN", "ch-2", "ch-1"),
    ).resolves.toBe(false);
  });
});

describe("listAccessibleChapters", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns primary and supporting ordered with primary first", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      chapterId: "ch-1",
    } as never);
    vi.mocked(prisma.userChapterAccess.findMany).mockResolvedValue([
      {
        chapterId: "ch-2",
        kind: "SUPPORTING",
        chapter: { id: "ch-2", name: "Poseidon", slug: "poseidon", status: "ACTIVE" },
      },
      {
        chapterId: "ch-1",
        kind: "PRIMARY",
        chapter: { id: "ch-1", name: "Ganicus", slug: "ganicus", status: "ACTIVE" },
      },
    ] as never);

    const result = await listAccessibleChapters("u1", "ch-2");
    expect(result[0].kind).toBe("PRIMARY");
    expect(result[0].name).toBe("Ganicus");
    expect(result[1].isActive).toBe(true);
    expect(result[1].slug).toBe("poseidon");
  });
});
