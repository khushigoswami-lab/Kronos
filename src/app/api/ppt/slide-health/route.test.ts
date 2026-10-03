import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorize: vi.fn(),
  mappings: vi.fn(),
  loadRules: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  authorizePptChapterAction: mocks.authorize,
  pptAuthErrorResponse: (authorization: { status: number; error: string }) =>
    NextResponse.json({ error: authorization.error }, { status: authorization.status }),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: { roleSlideMapping: { findMany: mocks.mappings }, chapter: { findFirst: vi.fn() } },
}));
vi.mock("@/lib/ppt/rules-based-counts", () => ({ loadRulesBasedCounts: mocks.loadRules }));

import { GET } from "./route";

const chapterId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("GET /api/ppt/slide-health", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ user: { id: "old-sa", role: "SUPER_ADMIN" } });
    mocks.authorize.mockResolvedValue({
      ok: true,
      chapterId,
      actor: { userId: "live-reader", chapterId, capabilities: ["ppt.read"] },
    });
    mocks.mappings.mockResolvedValue([]);
    mocks.loadRules.mockResolvedValue({});
  });

  it("requires an explicit live chapter context before it reads any health data", async () => {
    mocks.authorize.mockResolvedValueOnce({ ok: false, status: 400, error: "An explicit chapter context is required" });

    const response = await GET(new NextRequest("http://localhost/api/ppt/slide-health"));

    expect(response.status).toBe(400);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), null, "ppt.read");
    expect(mocks.mappings).not.toHaveBeenCalled();
  });

  it("uses the requested chapter only after live ppt.read authorization", async () => {
    const response = await GET(new NextRequest(`http://localhost/api/ppt/slide-health?chapterId=${chapterId}`));

    expect(response.status).toBe(200);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), chapterId, "ppt.read");
    expect(mocks.mappings).toHaveBeenCalledWith(expect.objectContaining({ where: { chapterId } }));
    expect(mocks.loadRules).toHaveBeenCalledWith(chapterId);
  });

  it("does not expose health data to a revoked super-admin session", async () => {
    mocks.authorize.mockResolvedValueOnce({ ok: false, status: 403, error: "Forbidden" });

    const response = await GET(new NextRequest(`http://localhost/api/ppt/slide-health?chapterId=${chapterId}`));

    expect(response.status).toBe(403);
    expect(mocks.mappings).not.toHaveBeenCalled();
  });
});
