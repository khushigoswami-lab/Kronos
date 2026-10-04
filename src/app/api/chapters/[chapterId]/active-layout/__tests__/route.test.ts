import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorize: vi.fn(),
  findLayout: vi.fn(),
  findAssets: vi.fn(),
  updateChapter: vi.fn(),
  transaction: vi.fn(),
  txFindLayout: vi.fn(),
  txFindAssets: vi.fn(),
  queryRaw: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  authorizePptChapterAction: mocks.authorize,
  pptAuthErrorResponse: (authorization: { status: number; error: string }) =>
    NextResponse.json({ error: authorization.error }, { status: authorization.status }),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    masterLayout: { findFirst: mocks.findLayout },
    layoutAsset: { findMany: mocks.findAssets },
    chapter: { update: mocks.updateChapter },
    $transaction: mocks.transaction,
  },
}));

import { PATCH } from "../route";

const document = {
  version: 1,
  size: { w: 13.333, h: 7.5, unit: "in" },
  background: { type: "color", value: "#ABCDEF" },
  elements: [],
  slots: [],
};

const params = { params: Promise.resolve({ chapterId: "chapter-a" }) };

function request(body: unknown) {
  return new Request("http://x", { method: "PATCH", body: JSON.stringify(body) }) as unknown as import("next/server").NextRequest;
}

describe("PATCH /api/chapters/[chapterId]/active-layout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ user: { id: "stale-admin", role: "SUPER_ADMIN" } });
    mocks.authorize.mockResolvedValue({
      ok: true,
      chapterId: "chapter-a",
      actor: { userId: "live-editor", chapterId: "chapter-a", capabilities: ["ppt.edit"] },
    });
    mocks.findLayout.mockResolvedValue({
      id: "layout-b",
      chapterId: "chapter-a",
      document,
      updatedAt: new Date("2026-10-04T00:00:00.000Z"),
    });
    mocks.findAssets.mockResolvedValue([]);
    mocks.txFindLayout.mockResolvedValue({
      id: "layout-b",
      chapterId: "chapter-a",
      document,
      updatedAt: new Date("2026-10-04T00:00:00.000Z"),
    });
    mocks.txFindAssets.mockResolvedValue([]);
    mocks.queryRaw.mockResolvedValue([{ "?column?": 1 }]);
    mocks.transaction.mockImplementation(async (callback) => callback({
      $queryRaw: mocks.queryRaw,
      masterLayout: { findFirst: mocks.txFindLayout },
      layoutAsset: { findMany: mocks.txFindAssets },
      chapter: { update: mocks.updateChapter },
    }));
    mocks.updateChapter.mockResolvedValue({
      id: "chapter-a",
      activeMasterLayoutId: "layout-b",
      activeLayoutSnapshot: document,
      pptLayoutOption: "CUSTOM",
    });
  });

  it("updates the layout ID, snapshot, apply time and CUSTOM option in one write", async () => {
    const response = await PATCH(request({
      masterLayoutId: "layout-b",
      activateCustom: true,
      expectedUpdatedAt: "2026-10-04T00:00:00.000Z",
    }), params);

    expect(response.status).toBe(200);
    expect(mocks.updateChapter).toHaveBeenCalledTimes(1);
    expect(mocks.updateChapter).toHaveBeenCalledWith({
      where: { id: "chapter-a" },
      data: {
        activeMasterLayoutId: "layout-b",
        activeLayoutSnapshot: document,
        activeLayoutAppliedAt: expect.any(Date),
        pptLayoutOption: "CUSTOM",
      },
    });
    expect(mocks.authorize).toHaveBeenCalledWith(
      expect.anything(),
      "chapter-a",
      "ppt.edit",
    );
  });

  it("does not make a follow-up state write when atomic CUSTOM activation fails", async () => {
    mocks.updateChapter.mockRejectedValueOnce(new Error("write failed"));

    const response = await PATCH(request({
      masterLayoutId: "layout-b",
      activateCustom: true,
      expectedUpdatedAt: "2026-10-04T00:00:00.000Z",
    }), params);

    expect(response.status).toBe(500);
    expect(mocks.updateChapter).toHaveBeenCalledTimes(1);
  });

  it("denies a revoked super-admin session before parsing a layout or writing", async () => {
    mocks.authorize.mockResolvedValueOnce({ ok: false, status: 403, error: "Forbidden" });

    const response = await PATCH(request({ masterLayoutId: "layout-b", activateCustom: true }), params);

    expect(response.status).toBe(403);
    expect(mocks.findLayout).not.toHaveBeenCalled();
    expect(mocks.updateChapter).not.toHaveBeenCalled();
  });

  it("does not let a super-admin activate a foreign chapter layout", async () => {
    mocks.findLayout.mockResolvedValueOnce(null);

    const response = await PATCH(request({ masterLayoutId: "layout-b", activateCustom: true }), params);

    expect(response.status).toBe(404);
    expect(mocks.updateChapter).not.toHaveBeenCalled();
    expect(mocks.findLayout).toHaveBeenCalledWith({
      where: { id: "layout-b", chapterId: "chapter-a", isArchived: false },
      select: { id: true, document: true, updatedAt: true },
    });
  });

  it("rejects a stale apply revision before changing the published snapshot", async () => {
    const response = await PATCH(request({
      masterLayoutId: "layout-b",
      activateCustom: true,
      expectedUpdatedAt: "2026-10-03T23:59:59.000Z",
    }), params);

    expect(response.status).toBe(409);
    expect(mocks.updateChapter).not.toHaveBeenCalled();
  });

  it("does not publish when the master changes after the early lookup but before the locked apply", async () => {
    mocks.txFindLayout.mockResolvedValueOnce({
      id: "layout-b",
      chapterId: "chapter-a",
      document,
      updatedAt: new Date("2026-10-04T00:00:01.000Z"),
    });

    const response = await PATCH(request({
      masterLayoutId: "layout-b",
      activateCustom: true,
      expectedUpdatedAt: "2026-10-04T00:00:00.000Z",
    }), params);

    expect(response.status).toBe(409);
    expect(mocks.updateChapter).not.toHaveBeenCalled();
  });

  it("rejects a layout document that references an asset from another chapter", async () => {
    const layoutWithAsset = {
      ...document,
      elements: [{ id: "image", type: "image", assetId: "foreign-asset" }],
    };
    mocks.findLayout.mockResolvedValueOnce({
      id: "layout-b",
      document: layoutWithAsset,
      updatedAt: new Date("2026-10-04T00:00:00.000Z"),
    });
    mocks.txFindLayout.mockResolvedValueOnce({
      id: "layout-b",
      document: layoutWithAsset,
      updatedAt: new Date("2026-10-04T00:00:00.000Z"),
    });
    mocks.txFindAssets.mockResolvedValueOnce([]);

    const response = await PATCH(request({
      masterLayoutId: "layout-b",
      activateCustom: true,
      expectedUpdatedAt: "2026-10-04T00:00:00.000Z",
    }), params);

    expect(response.status).toBe(404);
    expect(mocks.txFindAssets).toHaveBeenCalledWith({
      where: { chapterId: "chapter-a", id: { in: ["foreign-asset"] } },
      select: { id: true },
    });
    expect(mocks.updateChapter).not.toHaveBeenCalled();
  });
});
