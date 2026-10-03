import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorize: vi.fn(),
  count: vi.fn(),
  findMany: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mocks.authorize }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    slideDefinition: { count: mocks.count, findMany: mocks.findMany },
  },
}));

vi.mock("@/lib/seedRoleDefaults", () => ({ seedDefaultSlides: vi.fn() }));

import { GET, POST } from "../route";

const chapterId = "chapter-a";
const denied = { ok: false, response: new Response(null, { status: 403 }) };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: "stale-user", role: "SUPER_ADMIN" } });
  mocks.authorize.mockResolvedValue(denied);
});

describe("slide definition collection live authorization", () => {
  it("denies GET before lazy-seed or any chapter query", async () => {
    const response = await GET(
      new NextRequest(`http://localhost/api/chapters/${chapterId}/slide-definitions`),
      { params: Promise.resolve({ chapterId }) },
    );

    expect(response.status).toBe(403);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), chapterId, "ppt.read");
    expect(mocks.count).not.toHaveBeenCalled();
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it("denies POST before display-order or insert work", async () => {
    const response = await POST(
      new NextRequest(`http://localhost/api/chapters/${chapterId}/slide-definitions`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ label: "Custom", slideType: "STATIC", section: "Test", templateKey: "title_only" }),
      }),
      { params: Promise.resolve({ chapterId }) },
    );

    expect(response.status).toBe(403);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), chapterId, "ppt.edit");
    expect(mocks.count).not.toHaveBeenCalled();
  });
});
