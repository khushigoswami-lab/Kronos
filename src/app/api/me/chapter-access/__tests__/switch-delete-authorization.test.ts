import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorizePlatformAction: vi.fn(),
  canAccess: vi.fn(),
  prisma: {
    chapter: { findUnique: vi.fn() },
    user: { findUnique: vi.fn() },
    userChapterAccess: { findUnique: vi.fn(), delete: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/lib/chapter-access", () => ({ userCanAccessChapter: mocks.canAccess }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizePlatformAction: mocks.authorizePlatformAction,
}));

import { DELETE } from "../[chapterId]/route";
import { POST } from "../switch/route";

const chapterId = "22222222-2222-4222-8222-222222222222";
const params = { params: Promise.resolve({ chapterId }) };

function denied() {
  return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
}

describe("chapter access switch and removal live authorization", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.auth.mockResolvedValue({ user: { id: "stale-admin", role: "CHAPTER_ADMIN" } });
    mocks.authorizePlatformAction.mockResolvedValue(denied());
  });

  it("denies a stale chapter-admin switch before parsing its body or reading a chapter link", async () => {
    const request = new NextRequest("http://localhost/api/me/chapter-access/switch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chapterId }),
    });
    const readBody = vi.spyOn(request, "json");

    const response = await POST(request);

    expect(response.status).toBe(403);
    expect(mocks.authorizePlatformAction).toHaveBeenCalledWith(expect.anything(), "chapter-access.list");
    expect(readBody).not.toHaveBeenCalled();
    expect(mocks.canAccess).not.toHaveBeenCalled();
    expect(mocks.prisma.chapter.findUnique).not.toHaveBeenCalled();
  });

  it("denies a stale chapter-admin link removal before looking up or deleting a link", async () => {
    const response = await DELETE(new NextRequest(`http://localhost/api/me/chapter-access/${chapterId}`, { method: "DELETE" }), params);

    expect(response.status).toBe(403);
    expect(mocks.authorizePlatformAction).toHaveBeenCalledWith(expect.anything(), "chapter-access.list");
    expect(mocks.prisma.userChapterAccess.findUnique).not.toHaveBeenCalled();
    expect(mocks.prisma.userChapterAccess.delete).not.toHaveBeenCalled();
  });

  it("uses the live actor identity to retain a current linked admin's chapter switch", async () => {
    mocks.authorizePlatformAction.mockResolvedValue({
      ok: true,
      actor: { userId: "live-admin", role: "CHAPTER_ADMIN" },
    });
    mocks.canAccess.mockResolvedValue(true);
    mocks.prisma.chapter.findUnique.mockResolvedValue({
      id: chapterId,
      name: "Linked chapter",
      slug: "linked-chapter",
      status: "ACTIVE",
    });

    const response = await POST(new NextRequest("http://localhost/api/me/chapter-access/switch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chapterId }),
    }));

    expect(response.status).toBe(200);
    expect(mocks.canAccess).toHaveBeenCalledWith("live-admin", "CHAPTER_ADMIN", chapterId);
  });

  it("retains the primary-link prohibition while a live linked admin removes only supporting access", async () => {
    mocks.authorizePlatformAction.mockResolvedValue({
      ok: true,
      actor: { userId: "live-admin", role: "CHAPTER_ADMIN" },
    });
    mocks.prisma.userChapterAccess.findUnique.mockResolvedValue({ id: "supporting-link", kind: "SUPPORTING" });
    mocks.prisma.user.findUnique.mockResolvedValue({ chapterId: "different-primary" });
    mocks.prisma.userChapterAccess.delete.mockResolvedValue({ id: "supporting-link" });

    const response = await DELETE(new NextRequest(`http://localhost/api/me/chapter-access/${chapterId}`, { method: "DELETE" }), params);

    expect(response.status).toBe(200);
    expect(mocks.prisma.userChapterAccess.findUnique).toHaveBeenCalledWith({
      where: { userId_chapterId: { userId: "live-admin", chapterId } },
    });
    expect(mocks.prisma.userChapterAccess.delete).toHaveBeenCalledWith({ where: { id: "supporting-link" } });
  });
});
