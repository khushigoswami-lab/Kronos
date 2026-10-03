import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAuth, mockAuthorizePlatformAction, mockGetPagePlanMap, mockListConfigurablePages, mockSavePagePlanMap } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorizePlatformAction: vi.fn(),
  mockGetPagePlanMap: vi.fn(),
  mockListConfigurablePages: vi.fn(),
  mockSavePagePlanMap: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizePlatformAction: mockAuthorizePlatformAction,
}));
vi.mock("@/lib/page-plan-map", () => ({
  getPagePlanMap: mockGetPagePlanMap,
  listConfigurablePages: mockListConfigurablePages,
  savePagePlanMap: mockSavePagePlanMap,
}));

import { GET, PUT } from "../route";

const liveSa = { user: { id: "live-sa", role: "SUPER_ADMIN" } };
const allowed = { ok: true, actor: { userId: "live-sa" } };

function putRequest(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/admin/page-plan-map", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("/api/admin/page-plan-map live platform authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue(liveSa);
    mockAuthorizePlatformAction.mockResolvedValue(allowed);
    mockGetPagePlanMap.mockResolvedValue({ "/dashboard": null });
    mockListConfigurablePages.mockReturnValue([{ href: "/dashboard", title: "Dashboard" }]);
    mockSavePagePlanMap.mockResolvedValue({ "/dashboard": null });
  });

  it("returns the live-actor GET denial before reading platform configuration", async () => {
    const denial = NextResponse.json({ error: "Forbidden" }, { status: 403 });
    mockAuthorizePlatformAction.mockResolvedValue({ ok: false, response: denial });

    const response = await GET();

    expect(response.status).toBe(403);
    expect(mockAuthorizePlatformAction).toHaveBeenCalledWith(liveSa, "page-plan-map.read");
    expect(mockGetPagePlanMap).not.toHaveBeenCalled();
    expect(mockListConfigurablePages).not.toHaveBeenCalled();
  });

  it("returns the live-actor PUT denial before parsing or saving a map", async () => {
    const denial = NextResponse.json({ error: "Forbidden" }, { status: 403 });
    mockAuthorizePlatformAction.mockResolvedValue({ ok: false, response: denial });

    const response = await PUT(putRequest({ pagePlanMap: { "/dashboard": "off" } }));

    expect(response.status).toBe(403);
    expect(mockAuthorizePlatformAction).toHaveBeenCalledWith(liveSa, "page-plan-map.manage");
    expect(mockSavePagePlanMap).not.toHaveBeenCalled();
  });

  it("reads the page plan map only after a current active super admin is authorized", async () => {
    const response = await GET();

    expect(response.status).toBe(200);
    expect(mockAuthorizePlatformAction).toHaveBeenCalledWith(liveSa, "page-plan-map.read");
    expect(await response.json()).toEqual({
      data: {
        pagePlanMap: { "/dashboard": null },
        pages: [{ href: "/dashboard", title: "Dashboard" }],
        planKeys: ["traffic-lights", "ppt", "reports"],
      },
    });
  });

  it("saves a valid map with the live actor ID returned by authorization", async () => {
    const response = await PUT(putRequest({ pagePlanMap: { "/dashboard": "off" } }));

    expect(response.status).toBe(200);
    expect(mockAuthorizePlatformAction).toHaveBeenCalledWith(liveSa, "page-plan-map.manage");
    expect(mockSavePagePlanMap).toHaveBeenCalledWith({ "/dashboard": "off" }, "live-sa");
  });
});
