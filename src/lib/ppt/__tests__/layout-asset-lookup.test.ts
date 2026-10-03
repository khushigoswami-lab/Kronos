import { describe, test, expect } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { buildLayoutAssetLookup, buildLayoutAssetDimensions } from "../layout-asset-lookup";

describe("buildLayoutAssetLookup", () => {
  test("maps each asset id to its canonical private filesystem path", () => {
    const assets = [
      { id: "a1", chapterId: "chapter-1", filename: "abc123.png" },
      { id: "a2", chapterId: "chapter-1", filename: "def456.jpg" },
    ];
    const result = buildLayoutAssetLookup(assets);
    expect(result.a1).toBe(path.join(process.cwd(), "uploads", "private-layouts", "chapter-1", "abc123.png"));
    expect(result.a2).toBe(path.join(process.cwd(), "uploads", "private-layouts", "chapter-1", "def456.jpg"));
  });

  test("returns seed assets lookup when asset list is empty", () => {
    const result = buildLayoutAssetLookup([]);
    expect(result["_seed/kronos-bg"]).toBeDefined();
    expect(result["_seed/kronos-header"]).toBeDefined();
    expect(result["_seed/kronos-footer"]).toBeDefined();
  });

  test("uses the verified private copy before any legacy public candidate", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "layout-lookup-"));
    const previousUploadDir = process.env.UPLOAD_DIR;
    process.env.UPLOAD_DIR = path.join(root, "uploads");
    const privatePath = path.join(
      process.env.UPLOAD_DIR,
      "private-layouts",
      "chapter-1",
      "abc123.png",
    );
    fs.mkdirSync(path.dirname(privatePath), { recursive: true });
    fs.writeFileSync(privatePath, "private");

    try {
      expect(buildLayoutAssetLookup([
        { id: "a1", chapterId: "chapter-1", filename: "abc123.png" },
      ]).a1).toBe(privatePath);
    } finally {
      if (previousUploadDir === undefined) delete process.env.UPLOAD_DIR;
      else process.env.UPLOAD_DIR = previousUploadDir;
      fs.rmSync(root, { recursive: true, force: true });
    }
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
