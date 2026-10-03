import { describe, expect, it } from "vitest";
import {
  collectPrivateLayoutAssetIds,
  resolvePrivateLayoutAssetUrlsDeep,
} from "../private-layout-assets";

const chapterA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const chapterB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const assetId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

describe("private PPT layout payload paths", () => {
  it("collects only chapter-owned private route IDs and resolves them to the renderer-private filesystem path", () => {
    const payload = { slides: { weekly: { video_path: `/api/chapters/${chapterA}/ppt-assets/${assetId}` } } };
    expect(collectPrivateLayoutAssetIds(payload, chapterA)).toEqual([assetId]);
    expect(resolvePrivateLayoutAssetUrlsDeep(payload, chapterA, [{ id: assetId, chapterId: chapterA, filename: "digest.mp4" }])).toEqual({
      slides: { weekly: { video_path: expect.stringMatching(/private-layouts[\\/]aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa[\\/]digest\.mp4$/) } },
    });
  });

  it("rejects a foreign route or an unknown asset instead of passing a private URL to the renderer", () => {
    expect(() => collectPrivateLayoutAssetIds(`/api/chapters/${chapterB}/ppt-assets/${assetId}`, chapterA)).toThrow(/outside its chapter/i);
    expect(() => resolvePrivateLayoutAssetUrlsDeep(`/api/chapters/${chapterA}/ppt-assets/${assetId}`, chapterA, [])).toThrow(/unknown/i);
  });
});
