import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockAuth, mockAuthorize, mockPrisma, mockResolveContext } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorize: vi.fn(),
  mockPrisma: { presentation: { update: vi.fn(), updateMany: vi.fn(), findFirst: vi.fn() } },
  mockResolveContext: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorize,
}));
vi.mock("../../../master-layout/_chapter", () => ({
  resolveChapterContext: mockResolveContext,
}));
vi.mock("@/lib/ppt/presentation", () => ({
  presentationSlideDocumentSchema: { parse: vi.fn() },
}));

import { DELETE } from "../route";

const CHAPTER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("DELETE /api/presentations/:id", () => {
  it("returns 404 without an update when the presentation belongs to another chapter", async () => {
    mockAuth.mockResolvedValue({ user: { id: "actor-a", role: "CHAPTER_ADMIN" } });
    mockResolveContext.mockResolvedValue({ ok: true, chapterId: CHAPTER_A });
    mockAuthorize.mockResolvedValue({
      ok: true,
      actor: { userId: "actor-a", chapterId: CHAPTER_A },
    });

    mockPrisma.presentation.updateMany.mockResolvedValue({ count: 0 });
    const response = await DELETE(
      new NextRequest(`http://localhost/api/presentations/foreign-id?chapterId=${CHAPTER_A}`, { method: "DELETE" }),
      { params: Promise.resolve({ id: "foreign-id" }) },
    );

    expect(response.status).toBe(404);
    expect(mockPrisma.presentation.update).not.toHaveBeenCalled();
  });
});
