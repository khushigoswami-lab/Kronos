import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  PRIVATE_LAYOUTS_DIRNAME,
  ensurePrivateLayoutAssetCopy,
  privateLayoutAssetUrl,
  resolvePrivateLayoutAssetPath,
} from "../private-layout-assets";

const chapterId = "chapter-a";
const filename = "aabbcc.png";
const bytes = Buffer.from("private-layout-asset-bytes");
const sha256 = createHash("sha256").update(bytes).digest("hex");
const tempRoots: string[] = [];

async function fixtureRoot() {
  const root = await mkdtemp(path.join(tmpdir(), "kronos-private-layout-"));
  tempRoots.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(tempRoots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});
describe("private layout assets", () => {
  it("copies an existing managed public asset byte-for-byte into UPLOAD_DIR/private-layouts and proves its hash", async () => {
    const root = await fixtureRoot();
    const oldPublicPath = path.join(root, "public", "uploads", "layouts", chapterId, filename);
    await mkdir(path.dirname(oldPublicPath), { recursive: true });
    await writeFile(oldPublicPath, bytes);

    const result = await ensurePrivateLayoutAssetCopy(
      { id: "asset-a", chapterId, filename, sha256 },
      { uploadDir: path.join(root, "uploads"), cwd: root },
    );

    expect(result.copied).toBe(true);
    expect(result.sourcePath).toBe(oldPublicPath);
    expect(result.destinationPath).toBe(path.join(root, "uploads", PRIVATE_LAYOUTS_DIRNAME, chapterId, filename));
    expect(createHash("sha256").update(await readFile(result.destinationPath)).digest("hex")).toBe(sha256);
    expect(privateLayoutAssetUrl(chapterId, "asset-a")).toBe(`/api/chapters/${chapterId}/ppt-assets/asset-a`);
  });

  it("preflights without copying and refuses a source whose bytes do not match the stored hash", async () => {
    const root = await fixtureRoot();
    const oldPublicPath = path.join(root, "public", "uploads", "layouts", chapterId, filename);
    await mkdir(path.dirname(oldPublicPath), { recursive: true });
    await writeFile(oldPublicPath, bytes);

    await expect(
      ensurePrivateLayoutAssetCopy(
        { id: "asset-a", chapterId, filename, sha256 },
        { uploadDir: path.join(root, "uploads"), cwd: root, dryRun: true },
      ),
    ).resolves.toMatchObject({ copied: false, dryRun: true, sha256 });

    await expect(
      ensurePrivateLayoutAssetCopy(
        { id: "asset-a", chapterId, filename, sha256: "0".repeat(64) },
        { uploadDir: path.join(root, "uploads"), cwd: root },
      ),
    ).rejects.toThrow(/hash/i);
  });

  it("uses path.relative containment so a database filename cannot escape the chapter private root", () => {
    expect(() =>
      resolvePrivateLayoutAssetPath({ uploadDir: "C:/safe/uploads" }, chapterId, "../profile/logo.png"),
    ).toThrow(/private layout asset/i);
    expect(() =>
      resolvePrivateLayoutAssetPath({ uploadDir: "C:/safe/uploads" }, chapterId, "nested/../aabbcc.png"),
    ).toThrow(/private layout asset/i);
  });
});
