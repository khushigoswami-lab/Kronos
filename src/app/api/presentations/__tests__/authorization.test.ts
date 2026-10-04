import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { mockAuth, mockAuthorize, mockPrisma, mockTransaction } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorize: vi.fn(),
  mockPrisma: {
    presentation: { findMany: vi.fn(), create: vi.fn() },
    $transaction: vi.fn(),
  },
  mockTransaction: {
    masterLayout: { findFirst: vi.fn() },
    presentation: { create: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorize,
}));
vi.mock("@/lib/ppt/presentation", () => ({
  presentationSlideDocumentSchema: { parse: vi.fn((value) => value) },
}));

import { GET, POST } from "../route";

const CHAPTER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("/api/presentations authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ user: { id: "stale-session-user", role: "CHAPTER_ADMIN" } });
    mockAuthorize.mockResolvedValue({
      ok: true,
      actor: { userId: "live-actor", chapterId: CHAPTER_A },
    });
    mockPrisma.$transaction.mockImplementation(
      async (callback: (tx: typeof mockTransaction) => unknown) => callback(mockTransaction),
    );
  });

  it("requires live ppt.read authority before listing a requested chapter", async () => {
    mockAuthorize.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await GET(
      new NextRequest(`http://localhost/api/presentations?chapterId=${CHAPTER_A}`),
    );

    expect(response.status).toBe(403);
    expect(mockAuthorize).toHaveBeenCalledWith(
      expect.anything(),
      CHAPTER_A,
      "ppt.read",
    );
    expect(mockPrisma.presentation.findMany).not.toHaveBeenCalled();
  });

  it("rejects a foreign initial layout before creating a presentation", async () => {
    mockTransaction.masterLayout.findFirst.mockResolvedValue(null);

    const response = await POST(
      new NextRequest(`http://localhost/api/presentations?chapterId=${CHAPTER_A}`, {
        method: "POST",
        body: JSON.stringify({ name: "Foreign layout", masterLayoutId: "layout-b" }),
      }),
    );

    expect(response.status).toBe(404);
    expect(mockAuthorize).toHaveBeenCalledWith(
      expect.anything(),
      CHAPTER_A,
      "ppt.edit",
    );
    expect(mockTransaction.masterLayout.findFirst).toHaveBeenCalledWith({
      where: { id: "layout-b", chapterId: CHAPTER_A },
      select: { id: true, document: true },
    });
    expect(mockTransaction.presentation.create).not.toHaveBeenCalled();
  });

  it("creates only under the authorized chapter with an owned initial layout", async () => {
    const document = {
      version: 1,
      size: { w: 13.333, h: 7.5, unit: "in" },
      background: { type: "color", value: "#0F766E" },
      elements: [],
      slots: [],
    };
    mockTransaction.masterLayout.findFirst.mockResolvedValue({ id: "layout-a", document });
    mockTransaction.presentation.create.mockResolvedValue({
      id: "presentation-a",
      chapterId: CHAPTER_A,
      slides: [],
    });

    const response = await POST(
      new NextRequest(`http://localhost/api/presentations?chapterId=${CHAPTER_A}`, {
        method: "POST",
        body: JSON.stringify({ name: "Owned layout", masterLayoutId: "layout-a" }),
      }),
    );

    expect(response.status).toBe(201);
    expect(mockTransaction.presentation.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          chapterId: CHAPTER_A,
          createdBy: "live-actor",
          updatedBy: "live-actor",
          slides: expect.objectContaining({
            create: expect.objectContaining({
              masterLayoutId: "layout-a",
              appliedLayoutSnapshot: document,
            }),
          }),
        }),
      }),
    );
  });
});
