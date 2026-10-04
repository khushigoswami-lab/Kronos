import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), authorize: vi.fn(), findLayout: vi.fn(), transaction: vi.fn(),
  updateMany: vi.fn(), txFindLayout: vi.fn(), txFindAssets: vi.fn(), txCountSlides: vi.fn(), queryRaw: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mocks.authorize }));
vi.mock("@/lib/prisma", () => ({ prisma: {
  masterLayout: { findFirst: mocks.findLayout },
  $transaction: mocks.transaction,
} }));
import { POST } from "../route";

const chapterId = "chapter-a";
const params = { params: Promise.resolve({ chapterId }) };
const body = { masterLayoutId: "foreign-layout", scope: "CUSTOM", selectedSlideKeys: ["foreign-slide"] };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: "stale", role: "SUPER_ADMIN" } });
  mocks.authorize.mockResolvedValue({ ok: true, actor: { userId: "live", chapterId, capabilities: ["ppt.edit"], permissionRevision: "r" } });
  mocks.findLayout.mockResolvedValue(null);
});

describe("target layout nested ownership", () => {
  it("requires live ppt.edit and hides a foreign layout before a slide mutation", async () => {
    const response = await POST(new NextRequest(`http://localhost/api/chapters/${chapterId}/slide-definitions/target-layout`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    }), params);

    expect(response.status).toBe(404);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), chapterId, "ppt.edit");
    expect(mocks.findLayout).toHaveBeenCalledWith({ where: { id: "foreign-layout", chapterId, isArchived: false } });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("captures the exact editable document for a custom target apply", async () => {
    const document = {
      version: 1,
      size: { w: 13.333, h: 7.5, unit: "in" },
      background: { type: "color", value: "#115E59" },
      elements: [],
      slots: [],
    };
    mocks.findLayout.mockResolvedValue({
      id: "owned-layout",
      chapterId,
      document,
      updatedAt: new Date("2026-10-04T00:00:00.000Z"),
    });
    mocks.updateMany.mockResolvedValue({ count: 1 });
    mocks.txFindLayout.mockResolvedValue({ id: "owned-layout", chapterId, document, updatedAt: new Date("2026-10-04T00:00:00.000Z") });
    mocks.txFindAssets.mockResolvedValue([]);
    mocks.txCountSlides.mockResolvedValue(1);
    mocks.queryRaw.mockResolvedValue([{ "?column?": 1 }]);
    mocks.transaction.mockImplementation(async (callback) => callback({
      $queryRaw: mocks.queryRaw,
      masterLayout: { findFirst: mocks.txFindLayout },
      layoutAsset: { findMany: mocks.txFindAssets },
      slideDefinition: { updateMany: mocks.updateMany, count: mocks.txCountSlides },
    }));

    const response = await POST(new NextRequest(`http://localhost/api/chapters/${chapterId}/slide-definitions/target-layout`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        masterLayoutId: "owned-layout",
        scope: "CUSTOM",
        selectedSlideKeys: ["slide-owned"],
        expectedUpdatedAt: "2026-10-04T00:00:00.000Z",
      }),
    }), params);

    expect(response.status).toBe(200);
    expect(mocks.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        chapterId,
        slideKey: { in: ["slide-owned"] },
      }),
      data: expect.objectContaining({
        masterLayoutId: "owned-layout",
        appliedLayoutSnapshot: document,
      }),
    }));
    expect(mocks.updateMany).toHaveBeenCalledTimes(1);
  });

  it("rejects an empty custom target before a slide mutation", async () => {
    const document = {
      version: 1,
      size: { w: 13.333, h: 7.5, unit: "in" },
      background: { type: "color", value: "#115E59" },
      elements: [],
      slots: [],
    };
    mocks.findLayout.mockResolvedValue({
      id: "owned-layout", chapterId, document, updatedAt: new Date("2026-10-04T00:00:00.000Z"),
    });

    const response = await POST(new NextRequest(`http://localhost/api/chapters/${chapterId}/slide-definitions/target-layout`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        masterLayoutId: "owned-layout",
        scope: "CUSTOM",
        selectedSlideKeys: [],
        expectedUpdatedAt: "2026-10-04T00:00:00.000Z",
      }),
    }), params);

    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("rejects a duplicate custom target before a slide mutation", async () => {
    const document = {
      version: 1,
      size: { w: 13.333, h: 7.5, unit: "in" },
      background: { type: "color", value: "#115E59" },
      elements: [],
      slots: [],
    };
    mocks.findLayout.mockResolvedValue({
      id: "owned-layout", chapterId, document, updatedAt: new Date("2026-10-04T00:00:00.000Z"),
    });

    const response = await POST(new NextRequest(`http://localhost/api/chapters/${chapterId}/slide-definitions/target-layout`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        masterLayoutId: "owned-layout",
        scope: "CUSTOM",
        selectedSlideKeys: ["slide-owned", "slide-owned"],
        expectedUpdatedAt: "2026-10-04T00:00:00.000Z",
      }),
    }), params);

    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("does not apply a document that changed after the early lookup", async () => {
    const document = {
      version: 1,
      size: { w: 13.333, h: 7.5, unit: "in" },
      background: { type: "color", value: "#115E59" },
      elements: [],
      slots: [],
    };
    mocks.findLayout.mockResolvedValue({
      id: "owned-layout", chapterId, document, updatedAt: new Date("2026-10-04T00:00:00.000Z"),
    });
    mocks.txFindLayout.mockResolvedValue({
      id: "owned-layout", chapterId, document, updatedAt: new Date("2026-10-04T00:00:01.000Z"),
    });
    mocks.txFindAssets.mockResolvedValue([]);
    mocks.txCountSlides.mockResolvedValue(1);
    mocks.queryRaw.mockResolvedValue([{ "?column?": 1 }]);
    mocks.transaction.mockImplementation(async (callback) => callback({
      $queryRaw: mocks.queryRaw,
      masterLayout: { findFirst: mocks.txFindLayout },
      layoutAsset: { findMany: mocks.txFindAssets },
      slideDefinition: { updateMany: mocks.updateMany, count: mocks.txCountSlides },
    }));

    const response = await POST(new NextRequest(`http://localhost/api/chapters/${chapterId}/slide-definitions/target-layout`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        masterLayoutId: "owned-layout",
        scope: "CUSTOM",
        selectedSlideKeys: ["slide-owned"],
        expectedUpdatedAt: "2026-10-04T00:00:00.000Z",
      }),
    }), params);

    expect(response.status).toBe(409);
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

});
