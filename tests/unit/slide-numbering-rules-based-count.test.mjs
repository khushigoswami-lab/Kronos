// tests/unit/slide-numbering-rules-based-count.test.mjs
//
// RULES_BASED slides must allocate slide positions correctly.
// All RULES_BASED entries use count > 0 ? 1 : 0 — the per-slide rawCount is a
// data quantity (number of green members, referrals, champion winners, etc.),
// NOT a count of rendered slides.
//
// History:
//   - C9 (2026-05-03) introduced an `isMultiSlide` special case for
//     slide_37_champions because the old champions slide rendered one
//     row per category. R11 M35 (2026-05-07) replaced that with the
//     champions_auto Python template which renders ALL champion winners
//     on a SINGLE grid slide (0..6 members on one slide). slide-numbering
//     was missed in that change-set, leaving Node-side numbering inflated
//     by (rawCount - 1) for chapters with multiple champion categories
//     populated. End-symptom: /slide-manager's "last slide #" drifted
//     above the actual deck position.
//   - 2026-05-08 fix: drop the champions special case so RULES_BASED uses
//     the uniform > 0 ? 1 : 0 mapping (matches the champions_auto renderer).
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

test("RULES_BASED branch must NOT special-case slide_37_champions for multi-slide count", () => {
  // After R11 M35, champions_auto renders 0..6 members on ONE slide. A code
  // path that selects rawCount (winner count) for champions will inflate
  // /slide-manager's last-slide number above the real deck position.
  assert.equal(
    /isMultiSlide\s*=\s*def\.slideKey\s*===\s*["']slide_37_champions["']/.test(src),
    false,
    "slide-numbering.ts must NOT special-case slide_37_champions — champions_auto template renders all winners on a single slide.",
  );
});

test("RULES_BASED branch uses > 0 ? 1 : 0 uniformly", () => {
  assert.ok(
    /rawCount\s*>\s*0\s*\?\s*1\s*:\s*0/.test(src),
    "RULES_BASED must retain > 0 ? 1 : 0 — rawCount is a data quantity, not a slide count.",
  );
});
