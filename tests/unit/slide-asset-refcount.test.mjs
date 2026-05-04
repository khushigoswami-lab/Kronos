// Unit tests for filterUnreferencedPaths(paths, otherConfigs) — pure helper
// that filters out asset paths still referenced by ANY of the given other
// SlideDefinition configs. Used as defense-in-depth in PUT/DELETE handlers
// so we never unlink a file a sibling slide (e.g. an old-style clone that
// still shares the source's asset directory) is using.

import { test } from "node:test";
import assert from "node:assert/strict";

import { filterUnreferencedPaths } from "../../src/lib/slide-content-assets.mjs";

test("filterUnreferencedPaths returns empty array for empty paths", () => {
  assert.deepEqual(filterUnreferencedPaths([], []), []);
});

test("filterUnreferencedPaths returns all paths when no other configs reference them", () => {
  const paths = [
    "/uploads/slide-content/c1/s1/a.jpg",
    "/uploads/slide-content/c1/s1/b.jpg",
  ];
  assert.deepEqual(
    filterUnreferencedPaths(paths, [
      { title: "Hello" },
      { gallery: [] },
    ]),
    paths
  );
});

test("filterUnreferencedPaths drops paths that another config still references", () => {
  const paths = [
    "/uploads/slide-content/c1/s1/a.jpg",
    "/uploads/slide-content/c1/s1/b.jpg",
  ];
  const otherConfigs = [
    { hero: "/uploads/slide-content/c1/s1/a.jpg" },
  ];
  assert.deepEqual(filterUnreferencedPaths(paths, otherConfigs), [
    "/uploads/slide-content/c1/s1/b.jpg",
  ]);
});

test("filterUnreferencedPaths drops a path even if reference is deeply nested", () => {
  const paths = ["/uploads/slide-content/c1/s1/photo.jpg"];
  const otherConfigs = [
    {
      slides: [
        { media: { logo: "/uploads/slide-content/c1/s1/photo.jpg" } },
      ],
    },
  ];
  assert.deepEqual(filterUnreferencedPaths(paths, otherConfigs), []);
});

test("filterUnreferencedPaths handles null/undefined entries in otherConfigs", () => {
  const paths = ["/uploads/slide-content/c1/s1/a.jpg"];
  assert.deepEqual(
    filterUnreferencedPaths(paths, [null, undefined, {}]),
    paths
  );
});

test("filterUnreferencedPaths counts reference even if the same path appears multiple times in otherConfigs", () => {
  // A clone that has the path twice still references it; we drop our unlink target.
  const paths = ["/uploads/slide-content/c1/s1/a.jpg"];
  const otherConfigs = [
    {
      a: "/uploads/slide-content/c1/s1/a.jpg",
      b: "/uploads/slide-content/c1/s1/a.jpg",
    },
  ];
  assert.deepEqual(filterUnreferencedPaths(paths, otherConfigs), []);
});
