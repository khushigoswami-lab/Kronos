// P08: deleting a previous upload or allowing a same-name write race loses
// bytes that a submitted/snapshotted profile can still reference.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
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

function file(name: string, bytes: Uint8Array, type: string): File {
  const copiedBytes = Uint8Array.from(bytes);
  return new File([copiedBytes.buffer as ArrayBuffer], name, { type });
}

function fileForUrl(url: string): string {
  return path.join(uploadRoot, url.replace(/^\/uploads\//, ""));
}

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

describe("saveFile profile retention", () => {
  it("retains exact historical bytes and SHA at every photo, logo, and video URL", async () => {
    const { saveFile } = await import("@/lib/upload");

    const categories = [
      { category: "photo" as const, type: "image/jpeg", extension: "jpg" },
      { category: "logo" as const, type: "image/png", extension: "png" },
      { category: "video" as const, type: "video/mp4", extension: "mp4" },
    ];

    for (const { category, type, extension } of categories) {
      const versions = await Promise.all(
        Array.from({ length: 4 }, async (_, version) => {
          const bytes = Uint8Array.from({ length: version + 5 }, (_, i) => (version * 31 + i) % 256);
          const url = await saveFile(
            file(`${category}-${version}.${extension}`, bytes, type),
            "chapter-a",
            "member-a",
            category,
          );
          return { url, bytes };
        }),
      );

      expect(versions.map(({ url }) => url)).toHaveLength(4);
      for (const { url, bytes } of versions) {
        const saved = await readFile(fileForUrl(url));
        expect(saved).toEqual(Buffer.from(bytes));
        expect(sha256(saved)).toBe(sha256(bytes));
      }
    }
  });

  it("allocates distinct product paths for eight simultaneous uploads", async () => {
    const { saveFile } = await import("@/lib/upload");

    const saved = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        (async () => {
          const bytes = Uint8Array.from({ length: index + 3 }, (_, offset) => (index * 17 + offset) % 256);
          const url = await saveFile(
            file(`product-${index}.jpg`, bytes, "image/jpeg"),
            "chapter-a",
            "member-concurrent",
            "product",
            2,
          );
          return { url, bytes };
        })(),
      ),
    );

    expect(new Set(saved.map(({ url }) => url)).size).toBe(8);
    await expect(
      readdir(path.join(uploadRoot, "chapter-a", "member-concurrent", "products")),
    ).resolves.toHaveLength(8);
    for (const { url, bytes } of saved) {
      const persisted = await readFile(fileForUrl(url));
      expect(persisted).toEqual(Buffer.from(bytes));
      expect(sha256(persisted)).toBe(sha256(bytes));
    }
  });
});
