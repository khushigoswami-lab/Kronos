import { describe, expect, it, vi } from "vitest";
import {
  ChapterMemberNotFoundError,
  hasActiveChapterMembers,
  requireActiveChapterMembers,
} from "../member-ownership";

const CHAPTER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("hasActiveChapterMembers", () => {
  it("rejects a mixed or inactive member set before a route writes", async () => {
    const findMany = vi.fn().mockResolvedValue([{ id: "member-a" }]);

    await expect(
      hasActiveChapterMembers(
        { member: { findMany } },
        CHAPTER_A,
        ["member-a", "member-b"],
      ),
    ).resolves.toBe(false);
  });

  it("accepts only an exact active member set from the selected chapter", async () => {
    const findMany = vi.fn().mockResolvedValue([
      { id: "member-a" },
      { id: "member-b" },
    ]);

    await expect(
      hasActiveChapterMembers(
        { member: { findMany } },
        CHAPTER_A,
        ["member-a", "member-b", "member-a"],
      ),
    ).resolves.toBe(true);
    expect(findMany).toHaveBeenCalledWith({
      where: {
        id: { in: ["member-a", "member-b"] },
        chapterId: CHAPTER_A,
        status: "ACTIVE",
      },
      select: { id: true },
    });
  });

  it("raises a route-safe not-found error for foreign or inactive members", async () => {
    const findMany = vi.fn().mockResolvedValue([]);

    await expect(
      requireActiveChapterMembers(
        { member: { findMany } },
        CHAPTER_A,
        ["member-b"],
      ),
    ).rejects.toBeInstanceOf(ChapterMemberNotFoundError);
  });
});
