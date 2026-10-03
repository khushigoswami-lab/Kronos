import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { mockAuth, mockAuthorize, mockMayAccess, mockPrisma } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorize: vi.fn(),
  mockMayAccess: vi.fn(),
  mockPrisma: {
    chapter: { findUnique: vi.fn() },
    member: { findMany: vi.fn(), count: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/chapter-api-access", () => ({ userMayAccessChapterRoute: mockMayAccess }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mockAuthorize }));

import { GET } from "../route";

const CHAPTER_ID = "11111111-1111-4111-8111-111111111111";
const params = { params: Promise.resolve({ chapterId: CHAPTER_ID }) };

describe("member list central authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ user: { id: "lt-without-member", role: "LT_MEMBER" } });
    mockAuthorize.mockResolvedValue({
      ok: true,
      actor: {
        userId: "lt-without-member",
        role: "LT_MEMBER",
        chapterId: CHAPTER_ID,
        memberId: null,
        capabilities: ["member.read"],
        permissionRevision: "test",
      },
    });
    mockMayAccess.mockResolvedValue(true);
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_ID });
    mockPrisma.member.findMany.mockResolvedValue([]);
    mockPrisma.member.count.mockResolvedValue(0);
  });

  it("keeps the established unlinked active LT own-chapter list read through member.read", async () => {
    const response = await GET(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members`),
      params,
    );

    expect(response.status).toBe(200);
    expect(mockAuthorize).toHaveBeenCalledWith(
      expect.anything(),
      CHAPTER_ID,
      "member.read",
    );
  });

  it("returns the central foreign/revoked denial before member or chapter reads", async () => {
    mockAuthorize.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await GET(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members`),
      params,
    );

    expect(response.status).toBe(403);
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.member.findMany).not.toHaveBeenCalled();
  });
});
