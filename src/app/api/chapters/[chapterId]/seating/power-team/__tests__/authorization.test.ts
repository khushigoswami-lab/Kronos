import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockAuth, mockAuthorize, mockMembers, mockPowerTeam, mockTransaction } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorize: vi.fn(),
  mockMembers: { findMany: vi.fn() },
  mockPowerTeam: { create: vi.fn(), findMany: vi.fn(), delete: vi.fn() },
  mockTransaction: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({
  prisma: { member: mockMembers, seatingPowerTeamMember: mockPowerTeam, $transaction: mockTransaction },
}));
vi.mock("@/lib/chapter-api-access", () => ({ userMayAccessChapterRoute: vi.fn(() => true) }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorize,
}));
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
const MEMBER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

describe("POST /api/chapters/:chapterId/seating/power-team", () => {
  it("returns 404 and creates no record when a valid UUID belongs to another chapter", async () => {
    mockAuth.mockResolvedValue({ user: { id: "actor-a", role: "CHAPTER_ADMIN", planKeys: ["ppt"] } });
    mockAuthorize.mockResolvedValue({
      ok: true,
      actor: { userId: "actor-a", chapterId: CHAPTER_A },
    });
    mockTransaction.mockImplementation(async (run: (tx: object) => unknown) => run({}));

    const response = await POST(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_A}/seating/power-team`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ memberId: MEMBER_B }),
      }),
      { params: Promise.resolve({ chapterId: CHAPTER_A }) },
    );

    expect(response.status).toBe(404);
    expect(mockPowerTeam.create).not.toHaveBeenCalled();
  });
});
