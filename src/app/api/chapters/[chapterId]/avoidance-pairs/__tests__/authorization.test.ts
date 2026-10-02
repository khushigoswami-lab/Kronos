import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockAuth, mockAuthorize, mockPrisma } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorize: vi.fn(),
  mockPrisma: {
    chapter: { findUnique: vi.fn() },
    seatingAvoidancePair: { create: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), delete: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/chapter-api-access", () => ({ userMayAccessChapterRoute: vi.fn(() => true) }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mockAuthorize }));
vi.mock("@/lib/authorization/member-ownership", () => {
  class ChapterMemberNotFoundError extends Error {}
  return {
    ChapterMemberNotFoundError,
    requireActiveChapterMembers: vi.fn(async () => {
      throw new ChapterMemberNotFoundError();
    }),
  };
});

import { POST } from "../route";

const CHAPTER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MEMBER_A = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const MEMBER_B = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

describe("POST /api/chapters/:chapterId/avoidance-pairs", () => {
  it("rejects a mixed-chapter pair before creating an avoidance record", async () => {
    mockAuth.mockResolvedValue({ user: { id: "actor-a", role: "CHAPTER_ADMIN", planKeys: ["ppt"] } });
    mockAuthorize.mockResolvedValue({ ok: true, actor: { userId: "actor-a", chapterId: CHAPTER_A } });
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_A });
    mockPrisma.seatingAvoidancePair.create.mockResolvedValue({ id: "pair" });
    mockPrisma.$transaction.mockImplementation(async (run: (tx: object) => unknown) => run({}));

    const response = await POST(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_A}/avoidance-pairs`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ memberAId: MEMBER_A, memberBId: MEMBER_B }),
      }),
      { params: Promise.resolve({ chapterId: CHAPTER_A }) },
    );

    expect(response.status).toBe(404);
    expect(mockPrisma.seatingAvoidancePair.create).not.toHaveBeenCalled();
  });
});
