/**
 * Tests for computeInterleavedPositions().
 * Formula: spacing = max(1, ceil(primaryCount / (insertCount + 1)))
 * Position i: min(i * spacing + i, primaryCount + i)
 *
 * Run with: npm run test:node (node --test tests/unit/**\/*.test.mjs)
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeInterleavedPositions } from "../../src/lib/ppt/interleave-positions.mjs";

// spacing = ceil(85/3) = 29
// i=1: min(29+1, 86) = 30; i=2: min(58+2, 87) = 60
test("(85, 2) → [30, 60]", () =>
  assert.deepEqual(computeInterleavedPositions(85, 2), [30, 60]));

test("(85, 0) → []", () =>
  assert.deepEqual(computeInterleavedPositions(85, 0), []));

// spacing = max(1, ceil(0/3)) = 1
// i=1: min(1+1, 0+1) = min(2,1) = 1; i=2: min(2+2, 0+2) = min(4,2) = 2
test("(0, 2) → [1, 2]", () =>
  assert.deepEqual(computeInterleavedPositions(0, 2), [1, 2]));

// spacing = max(1, ceil(5/6)) = max(1,1) = 1
// i=1: min(2,6)=2; i=2: min(4,7)=4; i=3: min(6,8)=6; i=4: min(8,9)=8; i=5: min(10,10)=10
test("(5, 5) → [2,4,6,8,10]", () =>
  assert.deepEqual(computeInterleavedPositions(5, 5), [2, 4, 6, 8, 10]));

// spacing = max(1, ceil(10/2)) = 5
// i=1: min(5+1, 11) = 6
test("(10, 1) → [6]", () =>
  assert.deepEqual(computeInterleavedPositions(10, 1), [6]));

// spacing = max(1, ceil(3/4)) = 1
// i=1: min(2,4)=2; i=2: min(4,5)=4; i=3: min(6,6)=6
test("(3, 3) → [2,4,6]", () =>
  assert.deepEqual(computeInterleavedPositions(3, 3), [2, 4, 6]));
