// tests/unit/slide-numbering-rules-based-count.test.mjs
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

test("RULES_BASED count uses actual N, not '> 0 ? 1 : 0'", () => {
  assert.ok(
    !/rulesEntry\([^)]+\)\.count\s*>\s*0\s*\?\s*1\s*:\s*0/.test(src),
    "RULES_BASED counting must use the actual count, not '> 0 ? 1 : 0'",
  );
});
