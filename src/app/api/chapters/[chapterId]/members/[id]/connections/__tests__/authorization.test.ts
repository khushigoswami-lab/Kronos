import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { mockAuth, mockAuthorize, mockMayAccess, mockPrisma } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorize: vi.fn(),
  mockMayAccess: vi.fn(),
  mockPrisma: {
    member: { findFirst: vi.fn(), findMany: vi.fn() },
    memberConnection: { findMany: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/chapter-api-access", () => ({ userMayAccessChapterRoute: mockMayAccess }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mockAuthorize }));

import { GET } from "../route";

const CHAPTER_ID = "11111111-1111-4111-8111-111111111111";
const MEMBER_ID = "22222222-2222-4222-8222-222222222222";
const params = { params: Promise.resolve({ chapterId: CHAPTER_ID, id: MEMBER_ID }) };

describe("member connection read central authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ user: { id: "lt-without-member", role: "LT_MEMBER" } });
    mockAuthorize.mockResolvedValue({ ok: true, actor: { userId: "lt-without-member", chapterId: CHAPTER_ID, capabilities: ["member.read"] } });
    mockMayAccess.mockResolvedValue(true);
    mockPrisma.member.findFirst.mockResolvedValue({ id: MEMBER_ID });
    mockPrisma.memberConnection.findMany.mockResolvedValue([]);
    mockPrisma.member.findMany.mockResolvedValue([]);
  });

  it("uses member.read before returning same-chapter connections", async () => {
    const response = await GET(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members/${MEMBER_ID}/connections`),
      params,
    );

    expect(response.status).toBe(200);
    expect(mockAuthorize).toHaveBeenCalledWith(expect.anything(), CHAPTER_ID, "member.read");
  });

  it("filters historical connection targets to the selected chapter", async () => {
    const response = await GET(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members/${MEMBER_ID}/connections`),
      params,
    );

    expect(response.status).toBe(200);
    expect(mockPrisma.memberConnection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          fromMemberId: MEMBER_ID,
          toMember: { chapterId: CHAPTER_ID },
        },
      }),
    );
  });

  it("returns central denial before querying the connection graph", async () => {
    mockAuthorize.mockResolvedValue({ ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) });

    const response = await GET(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members/${MEMBER_ID}/connections`),
      params,
    );

    expect(response.status).toBe(403);
    expect(mockPrisma.member.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.memberConnection.findMany).not.toHaveBeenCalled();
  });
});
