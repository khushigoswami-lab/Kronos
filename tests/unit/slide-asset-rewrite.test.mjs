// Unit tests for rewriteAssetPaths(value, mapping) — pure helper that takes
// any JSON-shaped slide config and returns a deep clone with every asset
// path under /uploads/slide-content/ replaced according to a path-prefix map.
//
// Used by the clone API to physically detach a clone's asset references
// from the source's slide directory, so that deleting/editing the source
// does not orphan files the clone relies on.

import { test } from "node:test";
import assert from "node:assert/strict";

import { rewriteAssetPaths } from "../../src/lib/slide-content-assets.mjs";

test("rewriteAssetPaths returns null/undefined unchanged", () => {
  assert.equal(rewriteAssetPaths(null, {}), null);
  assert.equal(rewriteAssetPaths(undefined, {}), undefined);
});

test("rewriteAssetPaths returns the same primitive when no mapping matches", () => {
  assert.equal(rewriteAssetPaths(42, {}), 42);
  assert.equal(rewriteAssetPaths("hello", {}), "hello");
  assert.equal(rewriteAssetPaths(true, {}), true);
});

test("rewriteAssetPaths replaces a top-level string under the prefix", () => {
  const mapping = {
    "/uploads/slide-content/c1/srcSlide/photo.jpg": "/uploads/slide-content/c1/dstSlide/photo-new.jpg",
  };
  const out = rewriteAssetPaths(
    "/uploads/slide-content/c1/srcSlide/photo.jpg",
    mapping
  );
  assert.equal(out, "/uploads/slide-content/c1/dstSlide/photo-new.jpg");
});

test("rewriteAssetPaths leaves non-asset strings alone", () => {
  const out = rewriteAssetPaths("Welcome!", {
    "/uploads/slide-content/c1/srcSlide/photo.jpg": "/uploads/slide-content/c1/dstSlide/photo.jpg",
  });
  assert.equal(out, "Welcome!");
});

test("rewriteAssetPaths walks nested objects", () => {
  const config = {
    title: "Welcome",
    media: {
      logo: "/uploads/slide-content/c1/srcSlide/logo.png",
      hero: "/uploads/slide-content/c1/srcSlide/hero.jpg",
    },
    video_path: "/uploads/slide-content/c1/srcSlide/intro.mp4",
  };
  const mapping = {
    "/uploads/slide-content/c1/srcSlide/logo.png": "/uploads/slide-content/c1/dstSlide/logo.png",
    "/uploads/slide-content/c1/srcSlide/hero.jpg": "/uploads/slide-content/c1/dstSlide/hero.jpg",
    "/uploads/slide-content/c1/srcSlide/intro.mp4": "/uploads/slide-content/c1/dstSlide/intro.mp4",
  };
  const out = rewriteAssetPaths(config, mapping);
  assert.deepEqual(out, {
    title: "Welcome",
    media: {
      logo: "/uploads/slide-content/c1/dstSlide/logo.png",
      hero: "/uploads/slide-content/c1/dstSlide/hero.jpg",
    },
    video_path: "/uploads/slide-content/c1/dstSlide/intro.mp4",
  });
});

test("rewriteAssetPaths walks arrays", () => {
  const config = {
    gallery: [
      "/uploads/slide-content/c1/srcSlide/a.jpg",
      "/uploads/slide-content/c1/srcSlide/b.jpg",
      { src: "/uploads/slide-content/c1/srcSlide/c.jpg" },
    ],
  };
  const mapping = {
    "/uploads/slide-content/c1/srcSlide/a.jpg": "/uploads/slide-content/c1/dstSlide/a.jpg",
    "/uploads/slide-content/c1/srcSlide/b.jpg": "/uploads/slide-content/c1/dstSlide/b.jpg",
    "/uploads/slide-content/c1/srcSlide/c.jpg": "/uploads/slide-content/c1/dstSlide/c.jpg",
  };
  const out = rewriteAssetPaths(config, mapping);
  assert.deepEqual(out, {
    gallery: [
      "/uploads/slide-content/c1/dstSlide/a.jpg",
      "/uploads/slide-content/c1/dstSlide/b.jpg",
      { src: "/uploads/slide-content/c1/dstSlide/c.jpg" },
    ],
  });
});

test("rewriteAssetPaths does NOT mutate the input", () => {
  const config = {
    media: { logo: "/uploads/slide-content/c1/srcSlide/logo.png" },
  };
  const mapping = {
    "/uploads/slide-content/c1/srcSlide/logo.png":
      "/uploads/slide-content/c1/dstSlide/logo.png",
  };
  rewriteAssetPaths(config, mapping);
  // Source untouched
  assert.equal(
    config.media.logo,
    "/uploads/slide-content/c1/srcSlide/logo.png"
  );
});

test("rewriteAssetPaths leaves asset paths with no mapping entry unchanged", () => {
  const config = {
    a: "/uploads/slide-content/c1/srcSlide/a.jpg",
    b: "/uploads/slide-content/c1/srcSlide/b.jpg",
  };
  const mapping = {
    "/uploads/slide-content/c1/srcSlide/a.jpg": "/uploads/slide-content/c1/dstSlide/a.jpg",
    // intentionally no entry for b.jpg
  };
  const out = rewriteAssetPaths(config, mapping);
  assert.deepEqual(out, {
    a: "/uploads/slide-content/c1/dstSlide/a.jpg",
    b: "/uploads/slide-content/c1/srcSlide/b.jpg",
  });
});
