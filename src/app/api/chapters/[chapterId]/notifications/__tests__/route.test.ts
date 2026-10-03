import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { mockPrisma, mockAuth, mockAuthorize } = vi.hoisted(() => {
  const mockAuth = vi.fn();
  const mockAuthorize = vi.fn();
  const mockPrisma = {
    notification: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
  };
  return { mockPrisma, mockAuth, mockAuthorize };
});

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorize,
}));

import { GET } from "../route";
import { PATCH } from "../[id]/route";

const CHAPTER_ID = "chapter-1";

function makeParams(id?: string) {
  return {
    params: Promise.resolve(id ? { chapterId: CHAPTER_ID, id } : { chapterId: CHAPTER_ID }),
  };
}

describe("notifications API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({
      user: { id: "stale-u1", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID },
    });
    mockAuthorize.mockResolvedValue({
      ok: true,
      actor: {
        userId: "live-u1",
        role: "CHAPTER_ADMIN",
        chapterId: CHAPTER_ID,
        memberId: null,
        capabilities: ["notification.read", "notification.acknowledge"],
        permissionRevision: "test",
      },
    });
  });

  it("GET returns notifications created for the user", async () => {
    mockPrisma.notification.findMany.mockResolvedValue([
      { id: "n1", title: "Meeting complete", body: "Report is ready", readAt: null },
    ]);

    const res = await GET(new NextRequest("http://x/api"), makeParams() as never);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data[0].title).toBe("Meeting complete");
    expect(mockPrisma.notification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          chapterId: CHAPTER_ID,
          OR: [{ userId: "live-u1" }, { userId: null }],
        },
      }),
    );
    expect(mockAuthorize).toHaveBeenCalledWith(
      expect.anything(),
      CHAPTER_ID,
      "notification.read",
    );
  });

  it("PATCH marks a notification as read", async () => {
    mockPrisma.notification.findFirst.mockResolvedValue({
      id: "n1",
      readAt: null,
    });
    mockPrisma.notification.update.mockResolvedValue({
      id: "n1",
      readAt: new Date("2026-08-19T12:00:00.000Z"),
    });

    const res = await PATCH(
      new NextRequest("http://x/api", {
        method: "PATCH",
        body: JSON.stringify({ read: true }),
      }),
      makeParams("n1") as never,
    );
    expect(res.status).toBe(200);
    expect(mockPrisma.notification.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "n1" },
        data: { readAt: expect.any(Date) },
      }),
    );
    expect(mockPrisma.notification.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "n1",
          chapterId: CHAPTER_ID,
          OR: [{ userId: "live-u1" }, { userId: null }],
        },
      }),
    );
  });

  it("returns central denial before listing notifications", async () => {
    mockAuthorize.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const res = await GET(new NextRequest("http://x/api"), makeParams() as never);

    expect(res.status).toBe(403);
    expect(mockPrisma.notification.findMany).not.toHaveBeenCalled();
  });

  it("returns 401 from the central action before a notification query", async () => {
    mockAuth.mockResolvedValue(null);
    mockAuthorize.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    });

    const res = await GET(new NextRequest("http://x/api"), makeParams() as never);

    expect(res.status).toBe(401);
    expect(mockPrisma.notification.findMany).not.toHaveBeenCalled();
  });

  it("returns central denial before parsing or acknowledging a notification", async () => {
    mockAuthorize.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const res = await PATCH(
      new NextRequest("http://x/api", {
        method: "PATCH",
        body: JSON.stringify({ read: true }),
      }),
      makeParams("n1") as never,
    );

    expect(res.status).toBe(403);
    expect(mockPrisma.notification.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.notification.update).not.toHaveBeenCalled();
  });

  it("returns 404 without updating a foreign recipient or chapter notification", async () => {
    mockPrisma.notification.findFirst.mockResolvedValue(null);

    const res = await PATCH(
      new NextRequest("http://x/api", {
        method: "PATCH",
        body: JSON.stringify({ read: true }),
      }),
      makeParams("foreign-notification") as never,
    );

    expect(res.status).toBe(404);
    expect(mockPrisma.notification.update).not.toHaveBeenCalled();
  });
});
