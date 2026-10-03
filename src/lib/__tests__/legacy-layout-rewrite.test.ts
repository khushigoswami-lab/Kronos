import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";

describe("legacy layout URL rewrite", () => {
  it("routes only the historical chapter/filename layout URL through the scoped public asset handler before static files", async () => {
    const rewrites = await nextConfig.rewrites?.();

    expect(rewrites).toEqual(expect.objectContaining({
      beforeFiles: expect.arrayContaining([
        {
          source: "/uploads/layouts/:chapterId/:filename",
          destination: "/api/public/layout-assets/:chapterId/:filename",
        },
      ]),
    }));
  });
});
