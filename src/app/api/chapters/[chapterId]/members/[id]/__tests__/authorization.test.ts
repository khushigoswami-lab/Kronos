import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { mockAuth, mockAuthorize, mockMayAccess, mockPrisma } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorize: vi.fn(),
  mockMayAccess: vi.fn(),
  mockPrisma: {
    member: { findFirst: vi.fn() },
    rawActivityData: { findFirst: vi.fn() },
    chapter: { findUnique: vi.fn() },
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

describe("member detail central authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ user: { id: "lt-without-member", role: "LT_MEMBER" } });
    mockAuthorize.mockResolvedValue({ ok: true, actor: { userId: "lt-without-member", chapterId: CHAPTER_ID, capabilities: ["member.read"] } });
    mockMayAccess.mockResolvedValue(true);
    mockPrisma.member.findFirst.mockResolvedValue({ id: MEMBER_ID, chapterId: CHAPTER_ID, monthlyScores: [] });
  });

  it("uses member.read and constrains detail lookup to the selected chapter", async () => {
    const response = await GET(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members/${MEMBER_ID}`),
      params,
    );

    expect(response.status).toBe(200);
    expect(mockAuthorize).toHaveBeenCalledWith(expect.anything(), CHAPTER_ID, "member.read");
    expect(mockPrisma.member.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: MEMBER_ID, chapterId: CHAPTER_ID } }),
    );
  });

  it("keeps nested monthly scores and raw activity data in the selected chapter", async () => {
    mockPrisma.member.findFirst.mockResolvedValue({
      id: MEMBER_ID,
      chapterId: CHAPTER_ID,
      monthlyScores: [{ month: "2026-09" }],
    });
    mockPrisma.rawActivityData.findFirst.mockResolvedValue({ tyfcbValue: 1250 });
    mockPrisma.chapter.findUnique.mockResolvedValue({ membershipFee: 100, currency: "INR" });

    const response = await GET(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members/${MEMBER_ID}`),
      params,
    );

    expect(response.status).toBe(200);
    expect(mockPrisma.member.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        include: {
          monthlyScores: expect.objectContaining({ where: { chapterId: CHAPTER_ID } }),
        },
      }),
    );
    expect(mockPrisma.rawActivityData.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          memberId: MEMBER_ID,
          chapterId: CHAPTER_ID,
          reportMonth: "2026-09",
        }),
      }),
    );
  });

  it("returns central denial before looking up a foreign member id", async () => {
    mockAuthorize.mockResolvedValue({ ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) });

    const response = await GET(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members/${MEMBER_ID}`),
      params,
    );

    expect(response.status).toBe(403);
    expect(mockPrisma.member.findFirst).not.toHaveBeenCalled();
  });
});
