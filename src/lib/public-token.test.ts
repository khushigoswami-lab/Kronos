import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: {
      findFirst: vi.fn(),
    },
  },
}));

import { prisma } from "@/lib/prisma";
import { resolveChapterByToken } from "./public-token";

const findFirst = vi.mocked(prisma.chapter.findFirst);

const KRONOS = {
  id: "chapter-1",
  name: "Kronos",
  slug: "kronos",
  publicToken: "kR7xmP2qN4vW8L1y9bT3cFxx",
  meetingDay: "WEDNESDAY",
  membershipFee: { toString: () => "0" },
  currency: "INR",
  timezone: "Asia/Kolkata",
  slipCutoffTimeOfDay: "21:30",
  settings: {},
  isReferenceChapter: false,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("resolveChapterByToken — slug-or-token resolution", () => {
  it("returns null for empty input", async () => {
    expect(await resolveChapterByToken("")).toBeNull();
    expect(findFirst).not.toHaveBeenCalled();
  });

  it("returns null for input shorter than the minimum slug length", async () => {
    // Slugs like "x" are too short to be meaningful and we don't bother hitting the DB
    expect(await resolveChapterByToken("a")).toBeNull();
    expect(findFirst).not.toHaveBeenCalled();
  });

  it("flags matchedBy='slug' when input matches the chapter slug", async () => {
    findFirst.mockResolvedValue(KRONOS as never);

    const result = await resolveChapterByToken("kronos");

    expect(result).not.toBeNull();
    expect(result?.matchedBy).toBe("slug");
    expect(result?.slug).toBe("kronos");
  });

  it("flags matchedBy='token' when input matches the legacy publicToken", async () => {
    findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(KRONOS as never);

    const result = await resolveChapterByToken("kR7xmP2qN4vW8L1y9bT3cFxx");

    expect(result).not.toBeNull();
    expect(result?.matchedBy).toBe("token");
    expect(result?.slug).toBe("kronos");
  });

  it("returns null when no chapter matches", async () => {
    findFirst.mockResolvedValue(null);

    expect(await resolveChapterByToken("does-not-exist")).toBeNull();
  });
});

describe("public chapter isolation", () => {
  const clone = { ...KRONOS, id: "chapter-clone", name: "Kronos1", slug: "test-kronos", publicToken: "clone-token" };
  const realKronos1 = { ...KRONOS, id: "chapter-kronos1", name: "Kronos One", slug: "kronos1", publicToken: "kronos1-token" };

  function mockRows(rows: typeof KRONOS[]) {
    // Model database matching with the clone first, as on staging. The
    // resolver must not depend on which row an overlapping OR returns.
    findFirst.mockImplementation((args) => {
      const matches = (row: typeof KRONOS, where: Record<string, unknown>): boolean => {
        if (Array.isArray(where.OR)) return where.OR.some((clause) => matches(row, clause));
        return Object.entries(where).every(([key, value]) => row[key as keyof typeof KRONOS] === value);
      };
      return Promise.resolve(rows.find((row) => matches(row, args!.where as Record<string, unknown>)) ?? null) as never;
    });
  }

  beforeEach(() => {
    mockRows([clone, KRONOS]);
  });

  it.each(["kronos", "Kronos"])("resolves %s to Kronos when the clone also exists", async (slug) => {
    expect(await resolveChapterByToken(slug)).toMatchObject({ id: "chapter-1", slug: "kronos", matchedBy: "slug" });
  });

  it("resolves test-kronos to its own chapter", async () => {
    expect(await resolveChapterByToken("test-kronos")).toMatchObject({ id: "chapter-clone", slug: "test-kronos", matchedBy: "slug" });
  });

  it("resolves a genuine kronos1 slug instead of applying the historic alias", async () => {
    mockRows([clone, KRONOS, realKronos1]);

    expect(await resolveChapterByToken("kronos1")).toMatchObject({
      id: "chapter-kronos1",
      slug: "kronos1",
      matchedBy: "slug",
    });
  });

  it("preserves case-sensitive legacy tokens and their canonical redirect", async () => {
    expect(await resolveChapterByToken(KRONOS.publicToken)).toMatchObject({ id: "chapter-1", matchedBy: "token" });
    expect(await resolveChapterByToken(KRONOS.publicToken.toLowerCase())).toBeNull();
  });

  it("redirects the historic kronos1 alias to the clone canonical slug", async () => {
    expect(await resolveChapterByToken("kronos1")).toMatchObject({ id: "chapter-clone", slug: "test-kronos", matchedBy: "token" });
  });

  it("does not redirect unrelated slugs to a reference chapter", async () => {
    expect(await resolveChapterByToken("titans")).toBeNull();
  });
});
