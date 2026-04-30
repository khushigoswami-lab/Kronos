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

  it("queries by slug OR publicToken in a single call", async () => {
    findFirst.mockResolvedValue(KRONOS as never);

    await resolveChapterByToken("kronos");

    expect(findFirst).toHaveBeenCalledTimes(1);
    const args = findFirst.mock.calls[0]?.[0];
    expect(args?.where).toEqual({
      OR: [{ slug: "kronos" }, { publicToken: "kronos" }],
    });
  });

  it("flags matchedBy='slug' when input matches the chapter slug", async () => {
    findFirst.mockResolvedValue(KRONOS as never);

    const result = await resolveChapterByToken("kronos");

    expect(result).not.toBeNull();
    expect(result?.matchedBy).toBe("slug");
    expect(result?.slug).toBe("kronos");
  });

  it("flags matchedBy='token' when input matches the legacy publicToken", async () => {
    findFirst.mockResolvedValue(KRONOS as never);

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
