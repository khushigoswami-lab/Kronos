import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { mockAuth, mockAuthorize, mockPrisma } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorize: vi.fn(),
  mockPrisma: {
    chapter: { findUnique: vi.fn() },
    member: { findMany: vi.fn() },
    meetingRegistration: { findMany: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorize,
}));

import { GET } from "../route";

const CHAPTER_ID = "11111111-1111-4111-8111-111111111111";
const params = { params: Promise.resolve({ chapterId: CHAPTER_ID }) };

describe("meeting-registration central authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ user: { id: "unlinked-lt", role: "LT_MEMBER" } });
    mockAuthorize.mockResolvedValue({
      ok: true,
      actor: {
        userId: "unlinked-lt",
        role: "LT_MEMBER",
        chapterId: CHAPTER_ID,
        memberId: null,
        capabilities: ["meeting.registration.read"],
        permissionRevision: "test",
      },
    });
    mockPrisma.chapter.findUnique.mockResolvedValue({ slug: "coverage-alpha", name: "Coverage Alpha" });
    mockPrisma.member.findMany.mockResolvedValue([]);
    mockPrisma.meetingRegistration.findMany.mockResolvedValue([]);
  });

  it("uses meeting.registration.read before meeting registration queries", async () => {
    const response = await GET(
      new NextRequest(
        `http://localhost/api/chapters/${CHAPTER_ID}/meeting-registrations?meetingDate=2026-10-03`,
      ),
      params,
    );

    expect(response.status).toBe(200);
    expect(mockAuthorize).toHaveBeenCalledWith(
      expect.anything(),
      CHAPTER_ID,
      "meeting.registration.read",
    );
  });

  it("returns central denial before chapter, member, or registration queries", async () => {
    mockAuthorize.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await GET(
      new NextRequest(
        `http://localhost/api/chapters/${CHAPTER_ID}/meeting-registrations?meetingDate=2026-10-03`,
      ),
      params,
    );

    expect(response.status).toBe(403);
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.member.findMany).not.toHaveBeenCalled();
    expect(mockPrisma.meetingRegistration.findMany).not.toHaveBeenCalled();
  });

  it("keeps an invalid date from issuing sensitive queries after authorization", async () => {
    const response = await GET(
      new NextRequest(
        `http://localhost/api/chapters/${CHAPTER_ID}/meeting-registrations?meetingDate=not-a-date`,
      ),
      params,
    );

    expect(response.status).toBe(400);
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.member.findMany).not.toHaveBeenCalled();
    expect(mockPrisma.meetingRegistration.findMany).not.toHaveBeenCalled();
  });
});
