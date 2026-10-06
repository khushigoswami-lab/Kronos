import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { validateSubmittedProfileMedia } from "./profile-submission-media";

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => import("node:fs/promises").then(({ rm }) => rm(root, { recursive: true, force: true }))));
});

describe("validateSubmittedProfileMedia", () => {
  it("keeps a readable newly uploaded chapter/member file without copying it", async () => {
    const uploadRoot = await mkdtemp(path.join(os.tmpdir(), "profile-media-"));
    roots.push(uploadRoot);
    const url = "/uploads/chapter-1/member-1/photo-v1.jpg";
    const filePath = path.join(uploadRoot, "chapter-1", "member-1", "photo-v1.jpg");
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, "image");

    await expect(validateSubmittedProfileMedia(
      { memberPhotoUrl: url, productPhotos: [url] },
      { uploadRoot, publicUploadsRoot: path.join(uploadRoot, "public") },
    )).resolves.toEqual({
      profile: { memberPhotoUrl: url, productPhotos: [url] },
      warnings: [],
    });
  });

  it("skips an unreadable uploaded value and leaves unrelated media untouched", async () => {
    const uploadRoot = await mkdtemp(path.join(os.tmpdir(), "profile-media-"));
    roots.push(uploadRoot);

    await expect(validateSubmittedProfileMedia(
      {
        memberPhotoUrl: "/uploads/chapter-1/member-1/missing.jpg",
        companyLogoUrl: "https://import.example.test/logo.jpg",
        productPhotos: ["/uploads/chapter-1/member-1/missing-product.jpg", "https://import.example.test/photo.jpg"],
      },
      { uploadRoot, publicUploadsRoot: path.join(uploadRoot, "public") },
    )).resolves.toEqual({
      profile: {
        companyLogoUrl: "https://import.example.test/logo.jpg",
        productPhotos: ["https://import.example.test/photo.jpg"],
      },
      warnings: [
        { field: "memberPhotoUrl", reason: "uploaded media is not readable" },
        { field: "productPhotos", reason: "ignored 1 unreadable uploaded media value" },
      ],
    });
  });

  it("retains an uploaded URL when the serving origin can read it despite an unavailable local mount", async () => {
    const uploadRoot = await mkdtemp(path.join(os.tmpdir(), "profile-media-"));
    roots.push(uploadRoot);
    const fetcher = async () => new Response(null, { status: 200 });

    await expect(validateSubmittedProfileMedia(
      { memberPhotoUrl: "/uploads/chapter-1/member-1/photo-v1.jpg" },
      { uploadRoot, publicUploadsRoot: path.join(uploadRoot, "public"), origin: "https://bni.example.test", fetcher },
    )).resolves.toEqual({
      profile: { memberPhotoUrl: "/uploads/chapter-1/member-1/photo-v1.jpg" },
      warnings: [],
    });
  });
});
