// tests/unit/weekly-no-next-presenter-on-last.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(
  join(__dirname, "..", "..", "src", "lib", "ppt", "generators", "rules-based.ts"),
  "utf-8",
);

test("rules-based.ts does not wrap next presenter to weeklyMemberNames[0]", () => {
  assert.ok(
    !/weeklyMemberNames\[i\s*\+\s*1\]\s*\|\|\s*weeklyMemberNames\[0\]/.test(src),
    "next presenter must not wrap to weeklyMemberNames[0] for the last slide",
  );
});
