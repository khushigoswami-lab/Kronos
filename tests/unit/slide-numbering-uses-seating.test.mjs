// tests/unit/slide-numbering-uses-seating.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(
  join(__dirname, "..", "..", "src", "lib", "ppt", "slide-numbering.ts"),
  "utf-8",
);

test("fetchSlideNumbering uses seating count for weekly slides, not activeMemberCount", () => {
  const branchMatch = src.match(/PER_ACTIVE_MEMBER_SLIDES\.has[\s\S]{0,200}counts\[def\.slideKey\]\s*=\s*(\w+);/);
  assert.ok(branchMatch, "PER_ACTIVE_MEMBER_SLIDES branch must exist");
  assert.notEqual(branchMatch[1], "activeMemberCount",
    `PER_ACTIVE_MEMBER_SLIDES branch must use seating-derived count, not activeMemberCount. Found: ${branchMatch[1]}`);
});
