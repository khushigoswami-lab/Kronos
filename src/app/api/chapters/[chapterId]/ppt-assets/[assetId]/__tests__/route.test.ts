import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorizeChapterAction: vi.fn(),
  layoutAssetFindFirst: vi.fn(),
  ensurePrivateLayoutAssetCopy: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mocks.authorizeChapterAction,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: { layoutAsset: { findFirst: mocks.layoutAssetFindFirst } },
}));
vi.mock("@/lib/ppt/private-layout-assets", () => ({
  ensurePrivateLayoutAssetCopy: mocks.ensurePrivateLayoutAssetCopy,
  PrivateLayoutAssetError: class PrivateLayoutAssetError extends Error {},
}));

import { GET } from "../route";

const chapterA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const chapterB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const asset = {
  id: "asset-a",
  chapterId: chapterA,
  filename: "sha.png",
  mimeType: "image/png",
  sha256: "a".repeat(64),
};

function params(chapterId = chapterA, assetId = asset.id) {
  return { params: Promise.resolve({ chapterId, assetId }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: "admin-a" } });
  mocks.authorizeChapterAction.mockResolvedValue({
    ok: true,
    actor: { userId: "admin-a", chapterId: chapterA, capabilities: ["ppt.read"] },
  });
  mocks.layoutAssetFindFirst.mockResolvedValue(asset);
  mocks.ensurePrivateLayoutAssetCopy.mockResolvedValue({
    destinationPath: path.join(process.cwd(), "package.json"),
  });
});

describe("GET /api/chapters/[chapterId]/ppt-assets/[assetId]", () => {
  it("requires live ppt.read authority before finding an asset", async () => {
    mocks.authorizeChapterAction.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    });

    const response = await GET(new NextRequest("http://localhost/private"), params());

    expect(response.status).toBe(401);
    expect(mocks.layoutAssetFindFirst).not.toHaveBeenCalled();
  });

  it("does not let a chapter A actor read chapter B through a nested URL", async () => {
    mocks.authorizeChapterAction.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await GET(new NextRequest("http://localhost/private"), params(chapterB));

    expect(response.status).toBe(403);
    expect(mocks.layoutAssetFindFirst).not.toHaveBeenCalled();
  });

  it("returns 404 for a missing or foreign nested asset after authorizing the requested chapter", async () => {
    mocks.layoutAssetFindFirst.mockResolvedValue(null);

    const response = await GET(new NextRequest("http://localhost/private"), params());

    expect(response.status).toBe(404);
    expect(mocks.layoutAssetFindFirst).toHaveBeenCalledWith({
      where: { id: asset.id, chapterId: chapterA },
      select: expect.any(Object),
    });
  });

  it("serves only the hash-verified private copy with private cache semantics", async () => {
    const response = await GET(new NextRequest("http://localhost/private"), params());

    expect(mocks.authorizeChapterAction).toHaveBeenCalledWith(
      { user: { id: "admin-a" } },
      chapterA,
      "ppt.read",
    );
    expect(mocks.ensurePrivateLayoutAssetCopy).toHaveBeenCalledWith(asset);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(0);
  });
});
