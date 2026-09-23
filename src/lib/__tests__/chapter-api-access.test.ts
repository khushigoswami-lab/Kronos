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
  userMayAccessChapterRoute,
} from "../chapter-api-access";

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
      userMayAccessChapterRoute({ id: "u1", role: "CHAPTER_ADMIN" }, "ch-poseidon"),
    ).resolves.toBe(true);
    expect(userCanAccessChapter).toHaveBeenCalledWith("u1", "CHAPTER_ADMIN", "ch-poseidon");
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
