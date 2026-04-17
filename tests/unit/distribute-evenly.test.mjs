// Unit tests for distributeEvenly() — the even-distribution algorithm
// used to split an overflowing member list across multiple slides.
//
// Run with: node --test tests/unit/distribute-evenly.test.mjs
// (The implementation ships as a .mjs sibling to the .ts file so
// node:test can import it without a TypeScript runtime.)

import { test } from "node:test";
import assert from "node:assert/strict";

import { distributeEvenly } from "../../src/lib/ppt/generators/distribute-evenly.mjs";

test("returns a single-element array when total fits in one slide", () => {
  assert.deepEqual(distributeEvenly(5, 8), [5]);
});

test("exact-fit boundary: total equals max => one slide", () => {
  assert.deepEqual(distributeEvenly(8, 8), [8]);
});

test("clean split: 10 across max 5 => [5, 5]", () => {
  assert.deepEqual(distributeEvenly(10, 5), [5, 5]);
});

test("uneven split: 17 across max 8 => [6, 6, 5] (not [8, 8, 1])", () => {
  assert.deepEqual(distributeEvenly(17, 8), [6, 6, 5]);
});

test("larger uneven split: 29 across max 8 => [8, 7, 7, 7] (not [8, 8, 8, 5])", () => {
  assert.deepEqual(distributeEvenly(29, 8), [8, 7, 7, 7]);
});

test("just-over boundary: 9 across max 8 => [5, 4]", () => {
  assert.deepEqual(distributeEvenly(9, 8), [5, 4]);
});

test("zero members: total 0 returns [0] (single empty slide placeholder)", () => {
  assert.deepEqual(distributeEvenly(0, 8), [0]);
});

test("invariant: every chunk is <= max", () => {
  for (const total of [1, 7, 8, 9, 17, 29, 50, 100]) {
    for (const max of [3, 5, 8, 10]) {
      const result = distributeEvenly(total, max);
      for (const chunk of result) {
        assert.ok(chunk <= max, `chunk ${chunk} exceeds max ${max} for total=${total}`);
      }
    }
  }
});

test("invariant: chunk sizes sum to total (for total > 0)", () => {
  for (const total of [1, 7, 8, 9, 17, 29, 50, 100]) {
    for (const max of [3, 5, 8, 10]) {
      const result = distributeEvenly(total, max);
      const sum = result.reduce((a, b) => a + b, 0);
      assert.equal(sum, total, `sum ${sum} != total ${total} (max=${max})`);
    }
  }
});

test("invariant: chunks differ by at most 1 (evenly distributed)", () => {
  for (const total of [1, 7, 8, 9, 17, 29, 50, 100]) {
    for (const max of [3, 5, 8, 10]) {
      const result = distributeEvenly(total, max);
      const min = Math.min(...result);
      const maxChunk = Math.max(...result);
      assert.ok(
        maxChunk - min <= 1,
        `chunks not evenly distributed: ${JSON.stringify(result)} (total=${total}, max=${max})`
      );
    }
  }
});
