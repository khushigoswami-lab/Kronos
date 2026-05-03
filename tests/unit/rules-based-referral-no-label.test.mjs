// C3 (2026-05-03) — slide_58_referral_last_month must NOT print
// "(N Active Members)" underneath the number. The label is removed from
// the rules-based generator entirely.
//
// buildRulesBasedSlides() is async + Prisma-coupled, so a unit-level
// "call the function and read the output" test would need a full DB
// mock. We use a source-grep regression test instead — same pattern
// as next-config-body-cap.test.mjs.
//
// Run with: npm run test:node

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const generatorPath = join(__dirname, "..", "..", "src", "lib", "ppt", "generators", "rules-based.ts");
const source = readFileSync(generatorPath, "utf8");

test("slide_58_referral_last_month payload has no Active Members label (C3)", () => {
  // Find the slide_58 block — it's a ~6-line literal with title/value/(label?)
  const idx = source.indexOf('slides["slide_58_referral_last_month"]');
  assert.ok(idx >= 0, "slide_58_referral_last_month block must exist in rules-based.ts");
  // Take a 400-char window starting at the slide block to bound the search.
  const block = source.slice(idx, idx + 400);
  assert.ok(
    !/Active Members/i.test(block),
    `slide_58 block must not reference 'Active Members'. Block:\n${block}`,
  );
  assert.ok(
    !/^\s*label:/m.test(block),
    `slide_58 block must not set a label property. Block:\n${block}`,
  );
});
