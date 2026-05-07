// Unit tests for planSlideAssetCopy(srcConfig, chapterId, srcSlideDir, dstSlideDir)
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
//
// Round 10 / M30: the directory segment used by the planner is the
// SlideDefinition.id (UUID), not the slideKey — see the
// "matches paths keyed by SlideDefinition.id (UUID)" regression test below.
// Fixtures use UUID-shaped strings so this test never lies again about a
// match that depends on the dir-segment shape.

import { test } from "node:test";
import assert from "node:assert/strict";

import { planSlideAssetCopy } from "../../src/lib/slide-content-assets.mjs";

const CHAPTER = "612ceca3-d861-473f-981e-45e24f249c9b";
const SRC_ID = "00000000-0000-4000-8000-000000000001";
const DST_ID = "00000000-0000-4000-8000-000000000002";

test("planSlideAssetCopy returns empty plan when config has no asset paths", () => {
  const out = planSlideAssetCopy(
    { title: "Hello" },
    CHAPTER,
    SRC_ID,
    DST_ID
  );
  assert.deepEqual(out.copies, []);
  assert.deepEqual(out.pathMapping, {});
});

test("planSlideAssetCopy plans a copy for a single matching asset path", () => {
  const config = {
    photo: `/uploads/slide-content/${CHAPTER}/${SRC_ID}/abc.jpg`,
  };
  const out = planSlideAssetCopy(config, CHAPTER, SRC_ID, DST_ID);
  assert.equal(out.copies.length, 1);

  const copy = out.copies[0];
  assert.equal(copy.from, `/uploads/slide-content/${CHAPTER}/${SRC_ID}/abc.jpg`);
  // The new path must live in the destination slide's directory
  assert.match(
    copy.to,
    new RegExp(`^/uploads/slide-content/${CHAPTER}/${DST_ID}/[^/]+\\.jpg$`)
  );
  // pathMapping echoes the same from→to
  assert.equal(out.pathMapping[copy.from], copy.to);
});

test("planSlideAssetCopy preserves the original file extension", () => {
  const config = {
    a: `/uploads/slide-content/${CHAPTER}/${SRC_ID}/x.png`,
    b: `/uploads/slide-content/${CHAPTER}/${SRC_ID}/y.mp4`,
    c: `/uploads/slide-content/${CHAPTER}/${SRC_ID}/z.webp`,
  };
  const out = planSlideAssetCopy(config, CHAPTER, SRC_ID, DST_ID);
  assert.equal(out.copies.length, 3);
  const exts = out.copies
    .map((c) => c.to.match(/\.([^.]+)$/)?.[1])
    .sort();
  assert.deepEqual(exts, ["mp4", "png", "webp"]);
});

test("planSlideAssetCopy ignores asset paths outside the source slide's directory", () => {
  const OTHER_ID = "00000000-0000-4000-8000-000000000099";
  const config = {
    own: `/uploads/slide-content/${CHAPTER}/${SRC_ID}/mine.jpg`,
    foreign: `/uploads/slide-content/${CHAPTER}/${OTHER_ID}/theirs.jpg`,
  };
  const out = planSlideAssetCopy(config, CHAPTER, SRC_ID, DST_ID);
  // Only `own` should appear in the copy plan.
  assert.equal(out.copies.length, 1);
  assert.equal(
    out.copies[0].from,
    `/uploads/slide-content/${CHAPTER}/${SRC_ID}/mine.jpg`
  );
  // pathMapping must NOT contain a remap for `theirs.jpg`.
  assert.equal(
    out.pathMapping[`/uploads/slide-content/${CHAPTER}/${OTHER_ID}/theirs.jpg`],
    undefined
  );
});

test("planSlideAssetCopy walks nested config", () => {
  const config = {
    media: {
      logo: `/uploads/slide-content/${CHAPTER}/${SRC_ID}/logo.png`,
      gallery: [
        `/uploads/slide-content/${CHAPTER}/${SRC_ID}/a.jpg`,
        { src: `/uploads/slide-content/${CHAPTER}/${SRC_ID}/b.jpg` },
      ],
    },
  };
  const out = planSlideAssetCopy(config, CHAPTER, SRC_ID, DST_ID);
  assert.equal(out.copies.length, 3);
});

test("planSlideAssetCopy handles a foreign chapter id (skips it)", () => {
  const config = {
    sus: `/uploads/slide-content/some-other-chapter/${SRC_ID}/x.jpg`,
  };
  const out = planSlideAssetCopy(config, CHAPTER, SRC_ID, DST_ID);
  assert.deepEqual(out.copies, []);
  assert.deepEqual(out.pathMapping, {});
});

test("planSlideAssetCopy de-duplicates repeated paths", () => {
  // The same source path can be referenced multiple times in a config
  // (e.g. once for thumbnail and once for full media). We only need to
  // copy the file ONCE; the mapping covers all references.
  const path = `/uploads/slide-content/${CHAPTER}/${SRC_ID}/shared.jpg`;
  const config = { a: path, b: path };
  const out = planSlideAssetCopy(config, CHAPTER, SRC_ID, DST_ID);
  assert.equal(out.copies.length, 1);
  assert.equal(Object.keys(out.pathMapping).length, 1);
});

// Round 10 / M30 regression test.
//
// Background: uploads write to /uploads/slide-content/<chapterId>/<slide.id>/
// (see src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts
// — `slideId` there is the SlideDefinition primary-key UUID, not slideKey).
// The clone API previously called planSlideAssetCopy with `src.slideKey` as
// the dir segment, which never matched stored paths → silent no-op (copies
// = []) → cloned config kept references to the source's UUID dir. When the
// source was later edited or deleted, the clone went blank.
//
// This test pins the contract: the dir-segment args MUST be the SlideDefinition
// id (UUID), and the planner MUST produce a non-empty copy plan when that's
// the case. Any future refactor that wires slideKey back in will fail here.
test("planSlideAssetCopy matches paths keyed by SlideDefinition.id (UUID), not slideKey", () => {
  const config = {
    image: `/uploads/slide-content/${CHAPTER}/${SRC_ID}/photo.png`,
  };
  const plan = planSlideAssetCopy(config, CHAPTER, SRC_ID, DST_ID);
  assert.equal(plan.copies.length, 1);
  assert.equal(
    plan.copies[0].from,
    `/uploads/slide-content/${CHAPTER}/${SRC_ID}/photo.png`
  );
  assert.match(
    plan.copies[0].to,
    new RegExp(`^/uploads/slide-content/${CHAPTER}/${DST_ID}/[^/]+\\.png$`)
  );
  // And the buggy alternative — passing slideKey-shaped strings as dir segs
  // when the stored path uses UUIDs — would NOT match.
  const bugPlan = planSlideAssetCopy(config, CHAPTER, "src_slide_key", "dst_slide_key");
  assert.deepEqual(bugPlan.copies, []);
});
