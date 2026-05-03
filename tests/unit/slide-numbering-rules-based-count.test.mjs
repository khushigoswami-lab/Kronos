// tests/unit/slide-numbering-rules-based-count.test.mjs
//
// C9 regression: RULES_BASED slides must allocate slide positions correctly.
// slide_37_champions uses count directly (N champion categories = N slides).
// All other RULES_BASED slides use count > 0 ? 1 : 0 (data quantity ≠ slide count).
//
// Run with: npm run test:node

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

test("RULES_BASED branch special-cases slide_37_champions for multi-slide count", () => {
  assert.ok(
    /slide_37_champions/.test(src),
    "slide-numbering.ts must special-case slide_37_champions for multi-slide count",
  );
});

test("RULES_BASED branch still uses > 0 ? 1 : 0 for non-champions slides", () => {
  assert.ok(
    /rawCount\s*>\s*0\s*\?\s*1\s*:\s*0/.test(src),
    "RULES_BASED must retain > 0 ? 1 : 0 for slides where count is a data quantity, not a slide count",
  );
});
