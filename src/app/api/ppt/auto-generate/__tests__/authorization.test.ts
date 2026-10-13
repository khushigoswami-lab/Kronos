import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorizePptChapterAction: vi.fn(),
  memberFindMany: vi.fn(),
  chapterFindUnique: vi.fn(),
  chapterDesignationFindMany: vi.fn(),
  roleDefinitionFindMany: vi.fn(),
  monthlyScoreFindFirst: vi.fn(),
  monthlyScoreFindMany: vi.fn(),
  loadPublishedSeatingMembers: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  authorizePptChapterAction: mocks.authorizePptChapterAction,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    member: { findMany: mocks.memberFindMany },
    chapter: { findUnique: mocks.chapterFindUnique },
    chapterDesignation: { findMany: mocks.chapterDesignationFindMany },
    roleDefinition: { findMany: mocks.roleDefinitionFindMany },
    monthlyScore: { findFirst: mocks.monthlyScoreFindFirst, findMany: mocks.monthlyScoreFindMany },
  },
}));
vi.mock("@/lib/ppt/seating-members", () => ({ loadPublishedSeatingMembers: mocks.loadPublishedSeatingMembers }));

import { GET, POST } from "../route";

const session = { user: { id: "user-a", role: "SUPER_ADMIN", chapterId: "stale-chapter" } };

describe("PPT auto-generate live actor boundary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue(session);
  });

  it("selects and returns tenure for ACTIVE authorized chapter members", async () => {
    const member = { id: "member-a", firstName: "Test", lastName: "Tenure", company: "Test", category: "Test", bniTotalMonths: 25, profile: null };
    mocks.authorizePptChapterAction.mockResolvedValue({ ok: true, chapterId: "chapter-a" });
    mocks.memberFindMany.mockImplementation(async ({ select }: { select: Record<string, unknown> }) => [
      Object.fromEntries(Object.entries(member).filter(([key]) => select[key])),
    ]);
    mocks.chapterDesignationFindMany.mockResolvedValue([]);
    mocks.roleDefinitionFindMany.mockResolvedValue([]);
    mocks.monthlyScoreFindFirst.mockResolvedValue(null);
    mocks.monthlyScoreFindMany.mockResolvedValue([]);
    mocks.loadPublishedSeatingMembers.mockResolvedValue(null);
    const response = await GET(new NextRequest("http://localhost/api/ppt/auto-generate?chapterId=chapter-a"));
    expect(response.status).toBe(200);
    expect(mocks.memberFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { status: "ACTIVE", chapterId: "chapter-a" }, select: expect.objectContaining({ bniTotalMonths: true }),
    }));
    expect((await response.json()).members).toEqual([member]);
  });

  it("requires an explicit chapter for GET before member or chapter reads", async () => {
    mocks.authorizePptChapterAction.mockResolvedValue({
      ok: false,
      status: 400,
      error: "An explicit chapter context is required",
    });

    const response = await GET(new NextRequest("http://localhost/api/ppt/auto-generate"));

    expect(response.status).toBe(400);
    expect(mocks.authorizePptChapterAction).toHaveBeenCalledWith(session, null, "ppt.read");
    expect(mocks.memberFindMany).not.toHaveBeenCalled();
    expect(mocks.chapterFindUnique).not.toHaveBeenCalled();
  });

  it("denies a foreign generation before chapter, member, or job work", async () => {
    mocks.authorizePptChapterAction.mockResolvedValue({
      ok: false,
      status: 403,
      error: "Forbidden",
    });

    const response = await POST(new NextRequest("http://localhost/api/ppt/auto-generate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chapterId: "chapter-b", meetingDate: "2026-10-07" }),
    }));

    expect(response.status).toBe(403);
    expect(mocks.authorizePptChapterAction).toHaveBeenCalledWith(session, "chapter-b", "ppt.generate");
    expect(mocks.memberFindMany).not.toHaveBeenCalled();
    expect(mocks.chapterFindUnique).not.toHaveBeenCalled();
  });
});
