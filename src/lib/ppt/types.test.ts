// Unit tests for the photo / upload path resolvers.
//
// Why this exists: in production the app container writes uploads to
// /app/uploads (UPLOAD_DIR) but the PPT service mounts the same volume
// at /app/uploads. The legacy member-photos volume lives under
// /app/public/uploads/members. The resolvers need to map URL prefixes to
// the correct on-disk location.
//
//   /uploads/...        → process.cwd() + /uploads/...   (no public/)
//   /member-photos/...  → process.cwd() + /public/member-photos/...

import { describe, it, expect } from "vitest";
import path from "path";
import { resolvePhotoPath, resolveUploadPath } from "./types";

describe("resolvePhotoPath", () => {
  it("strips the public/ segment for /uploads/ URLs", () => {
    const result = resolvePhotoPath("/uploads/c/m/photo-v1.jpg");
    expect(result).toBe(path.join(process.cwd(), "/uploads/c/m/photo-v1.jpg"));
    expect(result).not.toContain(`${path.sep}public${path.sep}`);
  });

  it("keeps the public/ segment for /member-photos/ URLs (legacy mount)", () => {
    const result = resolvePhotoPath("/member-photos/foo.jpg");
    expect(result).toBe(
      path.join(process.cwd(), "public", "/member-photos/foo.jpg"),
    );
  });

  it("returns the raw value for non-public URLs (e.g. http://...)", () => {
    expect(resolvePhotoPath("https://cdn.example.com/x.jpg")).toBe(
      "https://cdn.example.com/x.jpg",
    );
  });

  it("returns empty string for null / undefined / empty", () => {
    expect(resolvePhotoPath(null)).toBe("");
    expect(resolvePhotoPath(undefined)).toBe("");
    expect(resolvePhotoPath("")).toBe("");
  });

  it.each([
    "/uploads/../../etc/passwd",
    "/uploads/chapter/../secret.jpg",
    "/uploads/chapter\\secret.jpg",
  ])("rejects a non-canonical upload URL: %s", (unsafeUrl) => {
    expect(() => resolvePhotoPath(unsafeUrl)).toThrow("Invalid PPT asset path");
  });
});

describe("resolveUploadPath", () => {
  it("strips the public/ segment for /uploads/ URLs", () => {
    const result = resolveUploadPath("/uploads/c/m/video-v1.mp4");
    expect(result).toBe(path.join(process.cwd(), "/uploads/c/m/video-v1.mp4"));
    expect(result).not.toContain(`${path.sep}public${path.sep}`);
  });

  it("returns the raw value for non-/uploads/ URLs", () => {
    expect(resolveUploadPath("https://cdn.example.com/v.mp4")).toBe(
      "https://cdn.example.com/v.mp4",
    );
  });

  it("returns empty string for null / undefined / empty", () => {
    expect(resolveUploadPath(null)).toBe("");
    expect(resolveUploadPath(undefined)).toBe("");
    expect(resolveUploadPath("")).toBe("");
  });

  it("rejects upload traversal", () => {
    expect(() => resolveUploadPath("/uploads/../secret.mp4")).toThrow(
      "Invalid PPT asset path",
    );
  });
});
