import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorizePptChapterAction: vi.fn(),
  memberFindMany: vi.fn(),
  chapterFindUnique: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  authorizePptChapterAction: mocks.authorizePptChapterAction,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    member: { findMany: mocks.memberFindMany },
    chapter: { findUnique: mocks.chapterFindUnique },
  },
}));

import { GET, POST } from "../route";

const session = { user: { id: "user-a", role: "SUPER_ADMIN", chapterId: "stale-chapter" } };

describe("PPT auto-generate live actor boundary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue(session);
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
