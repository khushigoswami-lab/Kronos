import { NextRequest, NextResponse } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "../route";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorizePlatformAction: vi.fn(),
  chapter: {
    count: vi.fn(),
    findMany: vi.fn(),
    groupBy: vi.fn(),
  },
  member: {
    count: vi.fn(),
    findMany: vi.fn(),
  },
  user: {
    count: vi.fn(),
    findMany: vi.fn(),
    groupBy: vi.fn(),
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizePlatformAction: mocks.authorizePlatformAction,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: mocks.chapter,
    member: mocks.member,
    user: mocks.user,
  },
}));

const authorized = {
  ok: true,
  actor: {
    userId: "super-admin-id",
    role: "SUPER_ADMIN",
    chapterId: null,
    memberId: null,
    capabilities: [],
    permissionRevision: "analytics.read:2026-10-03T00:00:00.000Z",
  },
};

function request(search = "") {
  return new NextRequest(`http://localhost/api/admin/analytics${search}`);
}

function stubAggregate(total: number) {
  mocks.chapter.count.mockResolvedValue(total);
  mocks.member.count.mockResolvedValue(total * 2);
  mocks.user.count.mockResolvedValue(total);
  mocks.chapter.groupBy.mockResolvedValue(total === 0 ? [] : [{ status: "ACTIVE", _count: { _all: total } }]);
  mocks.user.groupBy.mockImplementation(async ({ by }: { by: string[] }) => {
    if (by[0] === "status") {
      return total === 0 ? [] : [{ status: "ACTIVE", _count: { _all: total } }];
    }
    return total === 0 ? [] : [{ role: "CHAPTER_ADMIN", _count: { _all: total } }];
  });
}

describe("GET /api/admin/analytics", () => {
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("uses live platform authorization before any aggregate query", async () => {
    mocks.auth.mockResolvedValue(null);
    mocks.authorizePlatformAction.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    });

    const response = await GET(request());

    expect(response.status).toBe(401);
    expect(mocks.authorizePlatformAction).toHaveBeenCalledWith(null, "analytics.read");
    expect(mocks.chapter.count).not.toHaveBeenCalled();
    expect(mocks.member.count).not.toHaveBeenCalled();
    expect(mocks.user.count).not.toHaveBeenCalled();
  });

  it("returns exact aggregate totals for 0, 1, 100, 101, and 201 rows without list reads", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "super-admin-id" } });
    mocks.authorizePlatformAction.mockResolvedValue(authorized);

    for (const total of [0, 1, 100, 101, 201]) {
      stubAggregate(total);

      const response = await GET(request());

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toMatchObject({
        data: {
          chapters: { total, active: total, inactive: 0, members: total * 2 },
          users: {
            total,
            active: total,
            inactive: 0,
            pending: 0,
            superAdmins: 0,
            chapterAdmins: total,
          },
        },
      });
    }

    expect(mocks.chapter.findMany).not.toHaveBeenCalled();
    expect(mocks.member.findMany).not.toHaveBeenCalled();
    expect(mocks.user.findMany).not.toHaveBeenCalled();
  });

  it("applies supported status and role filters to aggregate queries", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "super-admin-id" } });
    mocks.authorizePlatformAction.mockResolvedValue(authorized);
    stubAggregate(101);

    const response = await GET(
      request("?chapterStatus=ACTIVE&userStatus=ACTIVE&userRole=CHAPTER_ADMIN"),
    );

    expect(response.status).toBe(200);
    expect(mocks.chapter.count).toHaveBeenCalledWith({ where: { status: "ACTIVE" } });
    expect(mocks.member.count).toHaveBeenCalledWith({
      where: { chapter: { status: "ACTIVE" } },
    });
    expect(mocks.user.count).toHaveBeenCalledWith({
      where: { status: "ACTIVE", role: "CHAPTER_ADMIN" },
    });
  });

  it("rejects an invalid filter instead of silently widening the aggregate", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "super-admin-id" } });
    mocks.authorizePlatformAction.mockResolvedValue(authorized);

    const response = await GET(request("?userStatus=DELETED"));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "Invalid analytics filters" });
    expect(mocks.chapter.count).not.toHaveBeenCalled();
  });

  it("returns a recoverable error rather than synthetic zero totals when a query fails", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "super-admin-id" } });
    mocks.authorizePlatformAction.mockResolvedValue(authorized);
    mocks.chapter.count.mockResolvedValue(201);
    mocks.member.count.mockResolvedValue(402);
    mocks.user.count.mockRejectedValue(new Error("database unavailable"));
    mocks.chapter.groupBy.mockResolvedValue([]);
    mocks.user.groupBy.mockResolvedValue([]);

    const response = await GET(request());

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: "Unable to load platform analytics" });
  });
});
