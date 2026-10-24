import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { mockAuth, mockAuthorize, mockEntitlements, mockGetPagePlanMap } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorize: vi.fn(),
  mockEntitlements: vi.fn(),
  mockGetPagePlanMap: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mockAuthorize }));
vi.mock("@/lib/billing/module-entitlements", () => ({ loadChapterModuleEntitlements: mockEntitlements }));
vi.mock("@/lib/page-plan-map", () => ({ getPagePlanMap: mockGetPagePlanMap }));

import { GET } from "./route";

describe("GET /api/chapters/:chapterId/plan-keys", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ user: { id: "u1", role: "CHAPTER_ADMIN" } });
    mockAuthorize.mockResolvedValue({ ok: true, actor: { chapterId: "ch-1" } });
    mockEntitlements.mockResolvedValue({
      planKeys: ["traffic-lights"],
      modules: [{ key: "traffic-lights", state: "ACTIVE" }],
      renewalDate: new Date("2026-11-01T00:00:00.000Z"),
    });
    mockGetPagePlanMap.mockResolvedValue({ "/attendance": "off", "/slide-manager": "ppt" });
  });

  it("returns the current entitlement state after live chapter authorization", async () => {
    const res = await GET(new NextRequest("http://localhost/api/chapters/ch-1/plan-keys"), {
      params: Promise.resolve({ chapterId: "ch-1" }),
    });
    expect(res.status).toBe(200);
    expect(mockAuthorize).toHaveBeenCalledWith(
      await mockAuth.mock.results[0].value,
      "ch-1",
      "member.read",
    );
    expect(mockEntitlements).toHaveBeenCalledWith(expect.anything(), "ch-1");
    expect(await res.json()).toEqual({
      data: {
        planKeys: ["traffic-lights"],
        modules: [{ key: "traffic-lights", state: "ACTIVE" }],
        renewalDate: "2026-11-01T00:00:00.000Z",
        pagePlanMap: { "/attendance": "off", "/slide-manager": "ppt" },
      },
    });
  });

  it("returns the live authorization denial without reading entitlements", async () => {
    mockAuthorize.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    });
    const res = await GET(new NextRequest("http://localhost/api/chapters/ch-1/plan-keys"), {
      params: Promise.resolve({ chapterId: "ch-1" }),
    });
    expect(res.status).toBe(401);
    expect(mockEntitlements).not.toHaveBeenCalled();
  });
});
