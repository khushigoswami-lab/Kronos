import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAuth, mockAuthorizeChapterAction, mockPrisma } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorizeChapterAction: vi.fn(),
  mockPrisma: {
    chapter: { findUnique: vi.fn() },
    member: { findMany: vi.fn() },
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

describe("GET /api/chapters/[chapterId]/drop-off authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue(liveLt);
    mockAuthorizeChapterAction.mockResolvedValue({
      ok: true,
      actor: { userId: "lt-1" },
    });
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_ID });
    mockPrisma.member.findMany.mockResolvedValue([]);
  });

  it("returns a central stale-actor denial before chapter member data is read", async () => {
    const denial = NextResponse.json({ error: "Forbidden" }, { status: 403 });
    mockAuthorizeChapterAction.mockResolvedValue({ ok: false, response: denial });

    const response = await GET(new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/drop-off`), paramsFor());

    expect(response.status).toBe(403);
    expect(mockAuthorizeChapterAction).toHaveBeenCalledWith(liveLt, CHAPTER_ID, "member.read");
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.member.findMany).not.toHaveBeenCalled();
  });

  it("keeps the authorized primary/supporting LT read workflow", async () => {
    const response = await GET(new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/drop-off`), paramsFor());

    expect(response.status).toBe(200);
    expect(mockAuthorizeChapterAction).toHaveBeenCalledWith(liveLt, CHAPTER_ID, "member.read");
    expect(mockPrisma.member.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { chapterId: CHAPTER_ID } }),
    );
  });
});
