import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockAuth, mockAuthorize, mockPrisma } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorize: vi.fn(),
  mockPrisma: {
    seatingLayoutDefaults: { findUnique: vi.fn(), upsert: vi.fn() },
    seatingOrder: { findMany: vi.fn(), updateMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/chapter-api-access", () => ({ userMayAccessChapterRoute: vi.fn(() => true) }));
vi.mock("@/lib/seating/seating-access", () => ({ userMayEditSeating: vi.fn(() => true) }));
vi.mock("@/lib/seating/draft-store", () => ({ lockSeatingChapter: vi.fn(), SeatingError: class SeatingError extends Error {} }));
vi.mock("@/lib/seating/seat-layout", () => ({ buildColumnOrder: vi.fn(() => ({ seats: [] })) }));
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

import { PUT } from "../route";

const CHAPTER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MEMBER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

describe("PUT /api/chapters/:chapterId/seating/layout-defaults", () => {
  it("returns 404 and leaves layout defaults untouched for a foreign showrunner id", async () => {
    mockAuth.mockResolvedValue({ user: { id: "actor-a", role: "CHAPTER_ADMIN", planKeys: ["ppt"] } });
    mockAuthorize.mockResolvedValue({ ok: true, actor: { userId: "actor-a", chapterId: CHAPTER_A } });
    mockPrisma.$transaction.mockImplementation(async (run: (tx: typeof mockPrisma) => unknown) => run(mockPrisma));
    mockPrisma.seatingLayoutDefaults.findUnique.mockResolvedValue(null);
    mockPrisma.seatingOrder.findMany.mockResolvedValue([]);
    mockPrisma.seatingLayoutDefaults.upsert.mockResolvedValue({ chapterId: CHAPTER_A });

    const response = await PUT(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_A}/seating/layout-defaults`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ showrunnerMemberId: MEMBER_B }),
      }),
      { params: Promise.resolve({ chapterId: CHAPTER_A }) },
    );

    expect(response.status).toBe(404);
    expect(mockPrisma.seatingLayoutDefaults.upsert).not.toHaveBeenCalled();
  });
});
