import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorize: vi.fn(),
  findTheme: vi.fn(),
  upsertTheme: vi.fn(),
  findAssets: vi.fn(),
  updateAssets: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mocks.authorize,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: mocks.transaction,
    chapterTheme: {
      findUnique: mocks.findTheme,
      upsert: mocks.upsertTheme,
    },
    layoutAsset: {
      findMany: mocks.findAssets,
      updateMany: mocks.updateAssets,
    },
  },
}));

import { GET, PUT } from "../route";

const chapterId = "chapter-a";
const actor = {
  userId: "actor-a",
  chapterId,
  permissionRevision: "revision-a",
  capabilities: ["ppt.read", "ppt.edit"],
};

function params() {
  return { params: Promise.resolve({ chapterId }) };
}

function request(body: unknown) {
  return new NextRequest(`http://localhost/api/chapters/${chapterId}/theme`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: actor.userId } });
  mocks.authorize.mockResolvedValue({ ok: true, actor });
  mocks.findTheme.mockResolvedValue(null);
  mocks.findAssets.mockResolvedValue([]);
  mocks.updateAssets.mockResolvedValue({ count: 0 });
  mocks.upsertTheme.mockResolvedValue({ chapterId, logoAssetId: null, logos: [] });
  mocks.transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback({
    chapterTheme: { findUnique: mocks.findTheme, upsert: mocks.upsertTheme },
    layoutAsset: { findMany: mocks.findAssets, updateMany: mocks.updateAssets },
    // No active named preset in these fixtures (write-through is covered by the theme-presets tests).
    chapterThemePreset: { findFirst: async () => null },
  }));
});

describe("chapter theme live authorization and publication", () => {
  it("denies before any theme or asset query when live ppt.read is unavailable", async () => {
    mocks.authorize.mockResolvedValueOnce({
      ok: false,
      response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }),
    });

    const response = await GET(new NextRequest(`http://localhost/api/chapters/${chapterId}/theme`), params());

    expect(response.status).toBe(403);
    expect(mocks.findTheme).not.toHaveBeenCalled();
    expect(mocks.findAssets).not.toHaveBeenCalled();
  });

  it("uses the explicit primary logo before logos[0] and promotes only that owned private asset", async () => {
    mocks.findAssets.mockResolvedValue([
      { id: "primary", chapterId, filename: "primary.png", sha256: "a", publishingScope: "PRIVATE_PPT" },
      { id: "secondary", chapterId, filename: "secondary.png", sha256: "b", publishingScope: "PUBLIC_APPROVED_MEDIA" },
    ]);
    mocks.upsertTheme.mockResolvedValue({
      chapterId,
      logoAssetId: "primary",
      logos: [{ assetId: "secondary", xIn: 1, yIn: 1, widthIn: 1, opacity: null }],
    });

    const response = await PUT(request({
      logoAssetId: "primary",
      logos: [{ assetId: "secondary", xIn: 1, yIn: 1, widthIn: 1, opacity: null }],
    }), params());

    expect(response.status).toBe(200);
    expect(mocks.updateAssets).toHaveBeenCalledWith({
      where: { id: "primary", chapterId, publishingScope: "PRIVATE_PPT" },
      data: { publishingScope: "PUBLIC_CHAPTER_BRANDING" },
    });
    expect(mocks.updateAssets).not.toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: "secondary" }),
    }));
  });

  it("returns a non-disclosing not-found response for a foreign logo before upsert", async () => {
    mocks.findAssets.mockResolvedValue([]);

    const response = await PUT(request({ logoAssetId: "foreign-logo" }), params());

    expect(response.status).toBe(404);
    expect(mocks.upsertTheme).not.toHaveBeenCalled();
    expect(mocks.updateAssets).not.toHaveBeenCalled();
  });
});
