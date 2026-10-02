import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockAuth, mockAuthorize, mockPrisma } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorize: vi.fn(),
  mockPrisma: {
    seatingAvoidancePair: { findUnique: vi.fn(), delete: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/chapter-api-access", () => ({ userMayAccessChapterRoute: vi.fn(() => true) }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mockAuthorize }));

import { DELETE } from "../route";

const CHAPTER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("DELETE /api/chapters/:chapterId/avoidance-pairs/:pairId", () => {
  it("denies a revoked actor before looking up or deleting a pair", async () => {
    mockAuth.mockResolvedValue({ user: { id: "revoked-a", role: "CHAPTER_ADMIN", planKeys: ["ppt"] } });
    mockAuthorize.mockResolvedValue({
      ok: false,
      response: Response.json({ error: "Forbidden" }, { status: 403 }),
    });
    mockPrisma.seatingAvoidancePair.findUnique.mockResolvedValue({ id: "pair-a", chapterId: CHAPTER_A });

    const response = await DELETE(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_A}/avoidance-pairs/pair-a`, { method: "DELETE" }),
      { params: Promise.resolve({ chapterId: CHAPTER_A, pairId: "pair-a" }) },
    );

    expect(response.status).toBe(403);
    expect(mockPrisma.seatingAvoidancePair.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.seatingAvoidancePair.delete).not.toHaveBeenCalled();
  });
});
