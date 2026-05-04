// Unit tests for planSlideAssetCopy(srcConfig, chapterId, srcSlideKey, dstSlideKey)
// — pure helper that scans a slide config for asset paths under the source
// slide's directory and returns:
//   • copies[]:   { from, to } pairs ready for fs.copyFile
//   • pathMapping: { oldPath: newPath } map ready for rewriteAssetPaths()
//
// New filenames preserve the original extension and use a fresh UUID-shaped
// id (any unique string is fine — the test checks shape, not exact value).
//
// Asset paths that are NOT under the source slide's directory are left
// alone (e.g. a clone-of-a-clone whose config still points at a third
// slide's assets — we can't safely move someone else's files).

import { test } from "node:test";
import assert from "node:assert/strict";

import { planSlideAssetCopy } from "../../src/lib/slide-content-assets.mjs";

const CHAPTER = "612ceca3-d861-473f-981e-45e24f249c9b";

test("planSlideAssetCopy returns empty plan when config has no asset paths", () => {
  const out = planSlideAssetCopy(
    { title: "Hello" },
    CHAPTER,
    "src_slide",
    "dst_slide"
  );
  assert.deepEqual(out.copies, []);
  assert.deepEqual(out.pathMapping, {});
});

test("planSlideAssetCopy plans a copy for a single matching asset path", () => {
  const config = {
    photo: `/uploads/slide-content/${CHAPTER}/src_slide/abc.jpg`,
  };
  const out = planSlideAssetCopy(config, CHAPTER, "src_slide", "dst_slide");
  assert.equal(out.copies.length, 1);

  const copy = out.copies[0];
  assert.equal(copy.from, `/uploads/slide-content/${CHAPTER}/src_slide/abc.jpg`);
  // The new path must live in the destination slide's directory
  assert.match(
    copy.to,
    new RegExp(`^/uploads/slide-content/${CHAPTER}/dst_slide/[^/]+\\.jpg$`)
  );
  // pathMapping echoes the same from→to
  assert.equal(out.pathMapping[copy.from], copy.to);
});

test("planSlideAssetCopy preserves the original file extension", () => {
  const config = {
    a: `/uploads/slide-content/${CHAPTER}/src_slide/x.png`,
    b: `/uploads/slide-content/${CHAPTER}/src_slide/y.mp4`,
    c: `/uploads/slide-content/${CHAPTER}/src_slide/z.webp`,
  };
  const out = planSlideAssetCopy(config, CHAPTER, "src_slide", "dst_slide");
  assert.equal(out.copies.length, 3);
  const exts = out.copies
    .map((c) => c.to.match(/\.([^.]+)$/)?.[1])
    .sort();
  assert.deepEqual(exts, ["mp4", "png", "webp"]);
});

test("planSlideAssetCopy ignores asset paths outside the source slide's directory", () => {
  const config = {
    own: `/uploads/slide-content/${CHAPTER}/src_slide/mine.jpg`,
    foreign: `/uploads/slide-content/${CHAPTER}/other_slide/theirs.jpg`,
  };
  const out = planSlideAssetCopy(config, CHAPTER, "src_slide", "dst_slide");
  // Only `own` should appear in the copy plan.
  assert.equal(out.copies.length, 1);
  assert.equal(
    out.copies[0].from,
    `/uploads/slide-content/${CHAPTER}/src_slide/mine.jpg`
  );
  // pathMapping must NOT contain a remap for `theirs.jpg`.
  assert.equal(
    out.pathMapping[`/uploads/slide-content/${CHAPTER}/other_slide/theirs.jpg`],
    undefined
  );
});

test("planSlideAssetCopy walks nested config", () => {
  const config = {
    media: {
      logo: `/uploads/slide-content/${CHAPTER}/src_slide/logo.png`,
      gallery: [
        `/uploads/slide-content/${CHAPTER}/src_slide/a.jpg`,
        { src: `/uploads/slide-content/${CHAPTER}/src_slide/b.jpg` },
      ],
    },
  };
  const out = planSlideAssetCopy(config, CHAPTER, "src_slide", "dst_slide");
  assert.equal(out.copies.length, 3);
});

test("planSlideAssetCopy handles a foreign chapter id (skips it)", () => {
  const config = {
    sus: `/uploads/slide-content/some-other-chapter/src_slide/x.jpg`,
  };
  const out = planSlideAssetCopy(config, CHAPTER, "src_slide", "dst_slide");
  assert.deepEqual(out.copies, []);
  assert.deepEqual(out.pathMapping, {});
});

test("planSlideAssetCopy de-duplicates repeated paths", () => {
  // The same source path can be referenced multiple times in a config
  // (e.g. once for thumbnail and once for full media). We only need to
  // copy the file ONCE; the mapping covers all references.
  const path = `/uploads/slide-content/${CHAPTER}/src_slide/shared.jpg`;
  const config = { a: path, b: path };
  const out = planSlideAssetCopy(config, CHAPTER, "src_slide", "dst_slide");
  assert.equal(out.copies.length, 1);
  assert.equal(Object.keys(out.pathMapping).length, 1);
});
