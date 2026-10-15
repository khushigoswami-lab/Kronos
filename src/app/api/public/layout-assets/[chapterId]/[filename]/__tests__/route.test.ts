import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  layoutAssetFindFirst: vi.fn(),
  chapterFindUnique: vi.fn(),
  resolvePublicLayoutAssetPath: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: { layoutAsset: { findFirst: mocks.layoutAssetFindFirst }, chapter: { findUnique: mocks.chapterFindUnique } },
}));
vi.mock("@/lib/ppt/public-layout-assets", () => ({
  resolvePublicLayoutAssetPath: mocks.resolvePublicLayoutAssetPath,
  PublicLayoutAssetPathError: class PublicLayoutAssetPathError extends Error {},
}));

import { GET } from "../route";

const chapterId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const filename = "legacy-logo.png";
const packagePath = path.join(process.cwd(), "package.json");
const packageSha = createHash("sha256").update(readFileSync(packagePath)).digest("hex");

function params(overrides: Partial<{ chapterId: string; filename: string }> = {}) {
  return { params: Promise.resolve({ chapterId, filename, ...overrides }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.resolvePublicLayoutAssetPath.mockReturnValue(packagePath);
  mocks.layoutAssetFindFirst.mockResolvedValue({
    id: "asset-public",
    chapterId,
    filename,
    mimeType: "image/png",
    sha256: packageSha,
    publishingScope: "PUBLIC_CHAPTER_BRANDING",
  });
});

describe("GET public legacy layout URL", () => {
  it("does not serve approved member media without chapter PIN authorization", async () => {
    mocks.layoutAssetFindFirst.mockResolvedValue({ chapterId, filename, publishingScope: "PUBLIC_APPROVED_MEDIA", sha256: packageSha, mimeType: "image/png" });
    mocks.chapterFindUnique.mockResolvedValue({ id: chapterId, settings: { publicPin: "1234" } });
    const response = await GET(new NextRequest("http://localhost/uploads/layouts"), params());
    expect(response.status).toBe(401);
    expect(mocks.resolvePublicLayoutAssetPath).not.toHaveBeenCalled();
  });
  it("serves an old public URL only when the exact record has a server-owned public scope and a matching hash", async () => {
    const response = await GET(new NextRequest("http://localhost/uploads/layouts"), params());

    expect(mocks.layoutAssetFindFirst).toHaveBeenCalledWith({
      where: {
        chapterId,
        filename,
        publishingScope: { in: ["PUBLIC_CHAPTER_BRANDING", "PUBLIC_APPROVED_MEDIA"] },
      },
      select: expect.any(Object),
    });
    expect(mocks.resolvePublicLayoutAssetPath).toHaveBeenCalledWith(chapterId, filename);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("public");
  });

  it("returns 404 for a private asset even when its old file remains on disk", async () => {
    mocks.layoutAssetFindFirst.mockResolvedValue(null);

    const response = await GET(new NextRequest("http://localhost/uploads/layouts"), params());

    expect(response.status).toBe(404);
  });

  it("returns 404 when a public record points at bytes with a different hash", async () => {
    mocks.layoutAssetFindFirst.mockResolvedValue({
      id: "asset-public",
      chapterId,
      filename,
      mimeType: "image/png",
      sha256: "0".repeat(64),
      publishingScope: "PUBLIC_CHAPTER_BRANDING",
    });

    const response = await GET(new NextRequest("http://localhost/uploads/layouts"), params());

    expect(response.status).toBe(404);
  });
});
