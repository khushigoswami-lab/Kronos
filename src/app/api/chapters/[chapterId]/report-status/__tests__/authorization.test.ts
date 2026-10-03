import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAuth, mockAuthorizeChapterAction, mockPrisma } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorizeChapterAction: vi.fn(),
  mockPrisma: {
    rawActivityData: { findMany: vi.fn(), findFirst: vi.fn() },
    importBatch: { findMany: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorizeChapterAction,
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET } from "../route";

const CHAPTER_ID = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";
const liveLt = { user: { id: "lt-1", role: "LT_MEMBER" } };

function paramsFor(chapterId = CHAPTER_ID) {
  return { params: Promise.resolve({ chapterId }) };
}

describe("GET /api/chapters/[chapterId]/report-status authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue(liveLt);
    mockAuthorizeChapterAction.mockResolvedValue({
      ok: true,
      actor: { userId: "lt-1" },
    });
    mockPrisma.rawActivityData.findMany.mockResolvedValue([]);
    mockPrisma.rawActivityData.findFirst.mockResolvedValue(null);
    mockPrisma.importBatch.findMany.mockResolvedValue([]);
  });

  it("returns central inactive/foreign denial before activity and import status are read", async () => {
    const denial = NextResponse.json({ error: "Forbidden" }, { status: 403 });
    mockAuthorizeChapterAction.mockResolvedValue({ ok: false, response: denial });

    const response = await GET(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/report-status`),
      paramsFor(),
    );

    expect(response.status).toBe(403);
    expect(mockAuthorizeChapterAction).toHaveBeenCalledWith(liveLt, CHAPTER_ID, "member.read");
    expect(mockPrisma.rawActivityData.findMany).not.toHaveBeenCalled();
    expect(mockPrisma.rawActivityData.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.importBatch.findMany).not.toHaveBeenCalled();
  });

  it("keeps the authorized primary/supporting LT status read", async () => {
    const response = await GET(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/report-status`),
      paramsFor(),
    );

    expect(response.status).toBe(200);
    expect(mockAuthorizeChapterAction).toHaveBeenCalledWith(liveLt, CHAPTER_ID, "member.read");
    expect(mockPrisma.rawActivityData.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ chapterId: CHAPTER_ID }) }),
    );
    expect(mockPrisma.importBatch.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ chapterId: CHAPTER_ID }) }),
    );
  });

  it("does not expose an internal data-access error", async () => {
    mockPrisma.rawActivityData.findMany.mockRejectedValue(new Error("fixture database diagnostic"));

    const response = await GET(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/report-status`),
      paramsFor(),
    );

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: "Failed to get report status" });
  });
});
