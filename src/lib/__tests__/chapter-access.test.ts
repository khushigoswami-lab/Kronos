import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    userChapterAccess: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      upsert: vi.fn(),
    },
    chapter: { findUnique: vi.fn(), update: vi.fn() },
    bniCredential: { findUnique: vi.fn(), create: vi.fn() },
    bniFetchSchedule: { upsert: vi.fn() },
    chapterModuleSubscription: {
      findMany: vi.fn(),
      create: vi.fn(),
    },
    roleDefinition: { count: vi.fn() },
  },
}));

import { prisma } from "@/lib/prisma";
import {
  userCanAccessChapter,
  listAccessibleChapters,
  copyModuleSubscriptionsIfMissing,
  archivedSlugForSoftDelete,
  reserveChapterSlugForCreate,
} from "../chapter-access";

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

  it("hides inactive supporting chapters", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      chapterId: "ch-1",
    } as never);
    vi.mocked(prisma.userChapterAccess.findMany).mockResolvedValue([
      {
        chapterId: "ch-1",
        kind: "PRIMARY",
        chapter: { id: "ch-1", name: "Ganicus", slug: "ganicus", status: "ACTIVE" },
      },
      {
        chapterId: "ch-2",
        kind: "SUPPORTING",
        chapter: { id: "ch-2", name: "Gone", slug: "gone", status: "INACTIVE" },
      },
    ] as never);

    const result = await listAccessibleChapters("u1", "ch-1");
    expect(result).toHaveLength(1);
    expect(result[0].slug).toBe("ganicus");
  });
});

describe("copyModuleSubscriptionsIfMissing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("copies active modules when target has none", async () => {
    vi.mocked(prisma.chapterModuleSubscription.findMany)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([
        {
          moduleId: "m1",
          currentPeriodStart: new Date("2026-01-01"),
          currentPeriodEnd: new Date("2026-12-31"),
        },
      ] as never);
    vi.mocked(prisma.chapterModuleSubscription.create).mockResolvedValue({} as never);

    await expect(copyModuleSubscriptionsIfMissing("ch-1", "ch-2")).resolves.toBe(true);
    expect(prisma.chapterModuleSubscription.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        chapterId: "ch-2",
        moduleId: "m1",
        status: "ACTIVE",
      }),
    });
  });

  it("skips when target already has every source module", async () => {
    vi.mocked(prisma.chapterModuleSubscription.findMany)
      .mockResolvedValueOnce([
        { moduleId: "m1" },
        { moduleId: "m2" },
      ] as never)
      .mockResolvedValueOnce([
        {
          moduleId: "m1",
          currentPeriodStart: new Date("2026-01-01"),
          currentPeriodEnd: new Date("2026-12-31"),
        },
        {
          moduleId: "m2",
          currentPeriodStart: new Date("2026-01-01"),
          currentPeriodEnd: new Date("2026-12-31"),
        },
      ] as never);

    await expect(copyModuleSubscriptionsIfMissing("ch-1", "ch-2")).resolves.toBe(false);
    expect(prisma.chapterModuleSubscription.create).not.toHaveBeenCalled();
  });

  it("backfills only missing modules when target has a partial set", async () => {
    vi.mocked(prisma.chapterModuleSubscription.findMany)
      .mockResolvedValueOnce([{ moduleId: "m1" }] as never)
      .mockResolvedValueOnce([
        {
          moduleId: "m1",
          currentPeriodStart: new Date("2026-01-01"),
          currentPeriodEnd: new Date("2026-12-31"),
        },
        {
          moduleId: "m2",
          currentPeriodStart: new Date("2026-01-01"),
          currentPeriodEnd: new Date("2026-12-31"),
        },
      ] as never);
    vi.mocked(prisma.chapterModuleSubscription.create).mockResolvedValue({} as never);

    await expect(copyModuleSubscriptionsIfMissing("ch-1", "ch-2")).resolves.toBe(true);
    expect(prisma.chapterModuleSubscription.create).toHaveBeenCalledTimes(1);
    expect(prisma.chapterModuleSubscription.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        chapterId: "ch-2",
        moduleId: "m2",
        status: "ACTIVE",
      }),
    });
  });
});

describe("archivedSlugForSoftDelete", () => {
  it("frees the original slug by appending a deleted suffix", async () => {
    const { archivedSlugForSoftDelete } = await import("../chapter-access");
    expect(archivedSlugForSoftDelete("ganicus", 1_700_000_000_000)).toBe(
      "ganicus-deleted-loyw3v28",
    );
  });
});

describe("reserveChapterSlugForCreate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(["Kronos1", "Test Kronos"])("reserves historical slug for %s even without an owner", async (name) => {
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue(null);
    await expect(reserveChapterSlugForCreate(prisma, name)).resolves.toMatch(
      name === "Kronos1" ? /^kronos1-[a-z0-9]+$/ : /^test-kronos-[a-z0-9]+$/,
    );
    expect(prisma.chapter.update).not.toHaveBeenCalled();
  });

  it.each(["ACTIVE", "INACTIVE"])("does not rename a %s owner of the reserved retired slug", async (status) => {
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ id: "source", slug: "test-kronos", status } as never);
    await expect(reserveChapterSlugForCreate(prisma, "Test Kronos")).resolves.toMatch(/^test-kronos-[a-z0-9]+$/);
    expect(prisma.chapter.update).not.toHaveBeenCalled();
  });

  it("returns the slug when no chapter owns it", async () => {
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue(null);
    await expect(reserveChapterSlugForCreate(prisma, "Ganicus")).resolves.toBe("ganicus");
  });

  it("suffixes when an ACTIVE chapter owns the slug", async () => {
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
      id: "ch-1",
      slug: "ganicus",
      status: "ACTIVE",
    } as never);
    await expect(reserveChapterSlugForCreate(prisma, "Ganicus")).resolves.toMatch(
      /^ganicus-[a-z0-9]+$/,
    );
    expect(prisma.chapter.update).not.toHaveBeenCalled();
  });

  it("archives an INACTIVE slug owner and reuses the clean slug", async () => {
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
      id: "ch-old",
      slug: "ganicus",
      status: "INACTIVE",
    } as never);
    vi.mocked(prisma.chapter.update).mockResolvedValue({} as never);

    await expect(reserveChapterSlugForCreate(prisma, "Ganicus")).resolves.toBe("ganicus");
    expect(prisma.chapter.update).toHaveBeenCalledWith({
      where: { id: "ch-old" },
      data: { slug: expect.stringMatching(/^ganicus-deleted-/) },
    });
  });
});
