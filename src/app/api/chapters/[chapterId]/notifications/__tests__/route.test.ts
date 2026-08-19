import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { mockPrisma, mockAuth } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockPrisma: {
    notification: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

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
      user: { id: "u1", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID },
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
          OR: [{ userId: "u1" }, { userId: null }],
        },
      }),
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
  });
});
