// P08: deleting a previous upload or allowing a same-name write race loses
// bytes that a submitted/snapshotted profile can still reference.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

let uploadRoot = "";

beforeEach(async () => {
  uploadRoot = await mkdtemp(path.join(os.tmpdir(), "bni-profile-upload-"));
  process.env.UPLOAD_DIR = uploadRoot;
  vi.resetModules();
});

afterEach(async () => {
  if (uploadRoot) {
    await rm(uploadRoot, { recursive: true, force: true });
  }
  delete process.env.UPLOAD_DIR;
});

function photo(name: string, bytes: number): File {
  return new File([new Uint8Array(bytes).fill(7)], name, {
    type: "image/jpeg",
  });
}

describe("saveFile profile retention", () => {
  it("retains every historical version instead of pruning the fourth replacement", async () => {
    const { saveFile } = await import("@/lib/upload");

    await saveFile(photo("one.jpg", 1), "chapter-a", "member-a", "photo");
    await saveFile(photo("two.jpg", 2), "chapter-a", "member-a", "photo");
    await saveFile(photo("three.jpg", 3), "chapter-a", "member-a", "photo");
    await saveFile(photo("four.jpg", 4), "chapter-a", "member-a", "photo");

    await expect(readdir(path.join(uploadRoot, "chapter-a", "member-a"))).resolves.toEqual([
      "photo-v1.jpg",
      "photo-v2.jpg",
      "photo-v3.jpg",
      "photo-v4.jpg",
    ]);
  });

  it("allocates distinct product paths for eight simultaneous uploads", async () => {
    const { saveFile } = await import("@/lib/upload");

    const urls = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        saveFile(photo(`product-${index}.jpg`, index + 1), "chapter-a", "member-concurrent", "product", 2),
      ),
    );

    expect(new Set(urls).size).toBe(8);
    await expect(
      readdir(path.join(uploadRoot, "chapter-a", "member-concurrent", "products")),
    ).resolves.toHaveLength(8);
  });
});
