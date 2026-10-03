// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorize: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mocks.authorize }));
vi.mock("@/lib/prisma", () => ({ prisma: { chapter: { findUnique: mocks.findUnique, update: mocks.update } } }));

import { GET, POST } from "./route";

const chapterId = "11111111-1111-4111-8111-111111111111";
const params = { params: Promise.resolve({ chapterId }) };
const request = (method: "GET" | "POST") => new NextRequest(`https://fixture.invalid/api/chapters/${chapterId}/public-token`, { method });

describe("chapter public-token live authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ user: { id: "stale-lt-cookie", role: "LT_MEMBER" } });
    mocks.authorize.mockResolvedValue({ ok: true, actor: { userId: "live-settings-admin", chapterId, capabilities: ["settings.manage"] } });
    mocks.findUnique.mockResolvedValue({ publicToken: "existing-public-token" });
    mocks.update.mockResolvedValue({ publicToken: "rotated-public-token", name: "Fixture" });
  });

  it.each([["GET", GET], ["POST", POST]] as const)("denies a foreign, revoked, or unallowed actor before token access for %s", async (_method, handler) => {
    mocks.authorize.mockResolvedValue({ ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) });

    const response = await handler(request(_method), params);

    expect(response.status).toBe(403);
    expect(mocks.findUnique).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("uses current settings.manage authority for token read and rotation", async () => {
    expect((await GET(request("GET"), params)).status).toBe(200);
    expect(mocks.authorize).toHaveBeenLastCalledWith(expect.anything(), chapterId, "settings.manage");

    expect((await POST(request("POST"), params)).status).toBe(200);
    expect(mocks.authorize).toHaveBeenLastCalledWith(expect.anything(), chapterId, "settings.manage");
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: chapterId } }));
  });
});
