import { test } from "node:test";
import assert from "node:assert/strict";

import { resolveMaxSlidePages } from "../../src/lib/ppt/resolve-max-slide-pages.mjs";

test("role maxSlidePages wins over chapter default", () => {
  assert.equal(
    resolveMaxSlidePages({
      templateKey: "champions_auto",
      roleMaxSlidePages: 4,
      chapterChampionsMaxSlidePages: 2,
    }),
    4
  );
});

test("champions_auto uses chapter default when role unset", () => {
  assert.equal(
    resolveMaxSlidePages({
      templateKey: "champions_auto",
      roleMaxSlidePages: null,
      chapterChampionsMaxSlidePages: 3,
    }),
    3
  );
});

test("champions_auto falls back to 2 when both unset", () => {
  assert.equal(
    resolveMaxSlidePages({
      templateKey: "champions_auto",
      roleMaxSlidePages: null,
    }),
    2
  );
});

test("multi_person stays unlimited when role unset", () => {
  assert.equal(
    resolveMaxSlidePages({
      templateKey: "multi_person",
      roleMaxSlidePages: null,
      chapterChampionsMaxSlidePages: 2,
    }),
    null
  );
});
