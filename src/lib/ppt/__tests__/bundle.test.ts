import { describe, test, expect } from "vitest";
import path from "path";
import { resolveAssetPathsDeep } from "../bundle";

// resolveAssetPathsDeep must apply the same prefix-branching as
// resolvePhotoPath / resolveAssetPaths so that MediaPreviewCard uploads
// (which live at /app/uploads/..., NOT /app/public/uploads/...) resolve
// to a path the ppt-service container can actually read.

describe("resolveAssetPathsDeep — prefix branching", () => {
  test("/uploads/... resolves WITHOUT the public/ segment", () => {
    const out = resolveAssetPathsDeep("/uploads/c1/m1/photo-v1.jpg");
    expect(out).toBe(path.join(process.cwd(), "/uploads/c1/m1/photo-v1.jpg"));
    expect(out as string).not.toContain(`${path.sep}public${path.sep}`);
  });

  test("/member-photos/... keeps the public/ segment (legacy)", () => {
    const out = resolveAssetPathsDeep("/member-photos/foo.jpg");
    expect(out).toBe(path.join(process.cwd(), "public", "/member-photos/foo.jpg"));
  });

  test("non-asset strings pass through unchanged", () => {
    expect(resolveAssetPathsDeep("https://cdn.example/x.png")).toBe(
      "https://cdn.example/x.png",
    );
    expect(resolveAssetPathsDeep("plain string")).toBe("plain string");
    expect(resolveAssetPathsDeep("")).toBe("");
  });

  test("recurses into objects and arrays", () => {
    const input = {
      photo: "/uploads/c/m/p.jpg",
      legacy: "/member-photos/x.png",
      keep: "https://cdn/x.png",
      nested: {
        videos: ["/uploads/c/m/v1.mp4", "/uploads/c/m/v2.mp4"],
      },
    };
    const out = resolveAssetPathsDeep(input) as typeof input;
    expect(out.photo).toBe(path.join(process.cwd(), "/uploads/c/m/p.jpg"));
    expect(out.legacy).toBe(path.join(process.cwd(), "public", "/member-photos/x.png"));
    expect(out.keep).toBe("https://cdn/x.png");
    expect(out.nested.videos[0]).toBe(path.join(process.cwd(), "/uploads/c/m/v1.mp4"));
    expect(out.nested.videos[1]).toBe(path.join(process.cwd(), "/uploads/c/m/v2.mp4"));
  });

  test("primitives (number, boolean, null, undefined) pass through", () => {
    expect(resolveAssetPathsDeep(42)).toBe(42);
    expect(resolveAssetPathsDeep(true)).toBe(true);
    expect(resolveAssetPathsDeep(null)).toBe(null);
    expect(resolveAssetPathsDeep(undefined)).toBe(undefined);
  });
});
