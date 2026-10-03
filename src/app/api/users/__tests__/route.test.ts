import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAuth, mockAuthorizePlatformAction, mockPrisma } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorizePlatformAction: vi.fn(),
  mockPrisma: {
    user: { findMany: vi.fn(), count: vi.fn(), findUnique: vi.fn(), create: vi.fn() },
    chapter: { findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizePlatformAction: mockAuthorizePlatformAction }));

import { GET, POST } from "../route";

const oldSaSession = { user: { id: "sa-1", role: "SUPER_ADMIN" } };
const allowed = { ok: true, actor: { userId: "sa-1" } };

describe("/api/users platform authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue(oldSaSession);
    mockAuthorizePlatformAction.mockResolvedValue(allowed);
    mockPrisma.user.findMany.mockResolvedValue([{ id: "user-1", email: "private@example.test" }]);
    mockPrisma.user.count.mockResolvedValue(1);
  });

  it("returns a live guard denial before a stale super-admin session can list users", async () => {
    mockAuthorizePlatformAction.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await GET(new NextRequest("http://localhost/api/users?search=private"));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Forbidden" });
    expect(mockAuthorizePlatformAction).toHaveBeenCalledWith(oldSaSession, "users.read");
    expect(mockPrisma.user.findMany).not.toHaveBeenCalled();
    expect(mockPrisma.user.count).not.toHaveBeenCalled();
  });

  it("returns a live guard denial before a stale super-admin session can create a user", async () => {
    mockAuthorizePlatformAction.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await POST(new NextRequest("http://localhost/api/users", {
      method: "POST",
      body: JSON.stringify({ email: "new@example.test", firstName: "New", lastName: "User", role: "CHAPTER_ADMIN", chapterId: "chapter-1" }),
    }));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Forbidden" });
    expect(mockAuthorizePlatformAction).toHaveBeenCalledWith(oldSaSession, "users.manage");
    expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
  });
});
