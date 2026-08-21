import { describe, test, expect } from "vitest";
import path from "path";
import { buildLayoutAssetLookup, buildLayoutAssetDimensions } from "../layout-asset-lookup";

describe("buildLayoutAssetLookup", () => {
  test("maps each asset id to its absolute filesystem path under public/uploads/layouts/<chapterId>", () => {
    const assets = [
      { id: "a1", chapterId: "chapter-1", filename: "abc123.png" },
      { id: "a2", chapterId: "chapter-1", filename: "def456.jpg" },
    ];
    const result = buildLayoutAssetLookup(assets);
    expect(result.a1).toBe(path.join(process.cwd(), "public", "uploads", "layouts", "chapter-1", "abc123.png"));
    expect(result.a2).toBe(path.join(process.cwd(), "public", "uploads", "layouts", "chapter-1", "def456.jpg"));
  });

  test("returns seed assets lookup when asset list is empty", () => {
    const result = buildLayoutAssetLookup([]);
    expect(result["_seed/kronos-bg"]).toBeDefined();
    expect(result["_seed/kronos-header"]).toBeDefined();
    expect(result["_seed/kronos-footer"]).toBeDefined();
  });
});

describe("buildLayoutAssetDimensions", () => {
  test("maps each asset id to its stored pixel width/height", () => {
    const assets = [
      { id: "a1", width: 400, height: 200 },
      { id: "a2", width: 100, height: 100 },
    ];
    const result = buildLayoutAssetDimensions(assets);
    expect(result.a1).toEqual({ width: 400, height: 200 });
    expect(result.a2).toEqual({ width: 100, height: 100 });
  });
});
