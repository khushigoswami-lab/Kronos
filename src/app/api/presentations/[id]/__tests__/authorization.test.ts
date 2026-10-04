import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockAuth, mockAuthorize, mockPrisma, mockResolveContext, mockTransaction } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorize: vi.fn(),
  mockPrisma: {
    presentation: { update: vi.fn(), updateMany: vi.fn(), findFirst: vi.fn() },
    $transaction: vi.fn(),
  },
  mockResolveContext: vi.fn(),
  mockTransaction: {
    masterLayout: { findMany: vi.fn() },
    presentation: { update: vi.fn(), findUnique: vi.fn() },
    presentationSlide: { deleteMany: vi.fn(), update: vi.fn(), create: vi.fn() },
  },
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
  presentationSlideDocumentSchema: { parse: vi.fn((value) => value) },
}));

import { DELETE, GET, PATCH } from "../route";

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

  it("rejects a foreign nested master layout before any presentation write", async () => {
    mockAuth.mockResolvedValue({ user: { id: "actor-a", role: "CHAPTER_ADMIN" } });
    mockAuthorize.mockResolvedValue({
      ok: true,
      actor: { userId: "actor-a", chapterId: CHAPTER_A },
    });
    mockPrisma.presentation.findFirst.mockResolvedValue({
      id: "presentation-a",
      chapterId: CHAPTER_A,
      slides: [],
    });
    mockPrisma.$transaction.mockImplementation(async (callback: (tx: typeof mockTransaction) => unknown) =>
      callback(mockTransaction),
    );
    mockTransaction.masterLayout.findMany.mockResolvedValue([]);

    const response = await PATCH(
      new NextRequest(`http://localhost/api/presentations/presentation-a?chapterId=${CHAPTER_A}`, {
        method: "PATCH",
        body: JSON.stringify({
          slides: [
            {
              id: "new-slide",
              title: "Foreign layout",
              masterLayoutId: "layout-b",
              displayOrder: 0,
              background: { type: "color", value: "#fff" },
              elements: [],
            },
          ],
        }),
      }),
      { params: Promise.resolve({ id: "presentation-a" }) },
    );

    expect(response.status).toBe(404);
    expect(mockTransaction.masterLayout.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { chapterId: CHAPTER_A, id: { in: ["layout-b"] } },
      }),
    );
    expect(mockTransaction.presentation.update).not.toHaveBeenCalled();
    expect(mockTransaction.presentationSlide.create).not.toHaveBeenCalled();
  });

  it("does not expose a stored foreign master layout document", async () => {
    mockAuth.mockResolvedValue({ user: { id: "actor-a", role: "CHAPTER_ADMIN" } });
    mockAuthorize.mockResolvedValue({
      ok: true,
      actor: { userId: "actor-a", chapterId: CHAPTER_A },
    });
    mockPrisma.presentation.findFirst.mockResolvedValue({
      id: "presentation-a",
      chapterId: CHAPTER_A,
      slides: [
        {
          id: "slide-a",
          masterLayout: {
            id: "layout-b",
            chapterId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
            name: "Foreign layout",
            document: { private: "must-not-leak" },
          },
        },
      ],
    });

    const response = await GET(
      new NextRequest(`http://localhost/api/presentations/presentation-a?chapterId=${CHAPTER_A}`),
      { params: Promise.resolve({ id: "presentation-a" }) },
    );

    expect(response.status).toBe(404);
  });

  it("captures a layout document when a presentation slide selects that master", async () => {
    const document = {
      version: 1,
      size: { w: 13.333, h: 7.5, unit: "in" },
      background: { type: "color", value: "#0F766E" },
      elements: [],
      slots: [],
    };
    mockAuth.mockResolvedValue({ user: { id: "actor-a", role: "CHAPTER_ADMIN" } });
    mockAuthorize.mockResolvedValue({ ok: true, actor: { userId: "actor-a", chapterId: CHAPTER_A } });
    mockPrisma.presentation.findFirst.mockResolvedValue({
      id: "presentation-a",
      chapterId: CHAPTER_A,
      slides: [],
    });
    mockPrisma.$transaction.mockImplementation(async (callback: (tx: typeof mockTransaction) => unknown) =>
      callback(mockTransaction),
    );
    mockTransaction.masterLayout.findMany.mockResolvedValue([{ id: "layout-a", document }]);
    mockTransaction.presentation.findUnique.mockResolvedValue({
      id: "presentation-a",
      slides: [],
    });
    mockTransaction.presentationSlide.create.mockResolvedValue({ id: "new-slide" });

    const response = await PATCH(
      new NextRequest(`http://localhost/api/presentations/presentation-a?chapterId=${CHAPTER_A}`, {
        method: "PATCH",
        body: JSON.stringify({
          slides: [{
            id: "new-slide",
            title: "Slide 1",
            masterLayoutId: "layout-a",
            displayOrder: 0,
            background: { type: "color", value: "#fff" },
            elements: [],
          }],
        }),
      }),
      { params: Promise.resolve({ id: "presentation-a" }) },
    );

    expect(response.status).toBe(200);
    expect(mockTransaction.presentationSlide.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        masterLayoutId: "layout-a",
        appliedLayoutSnapshot: document,
      }),
    }));
  });
});
