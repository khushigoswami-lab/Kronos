/**
 * Round 7 M26 — C41 Power Slot bundle asset embed fix (load-bearing invariant).
 *
 * Round 6 M21 wired isInterleaveOnlySlide() into THREE deck-build routes'
 * skipFromDeck OR-expression. That skip flips isEnabled=false on
 * slide_46a_power_slots, which prevents the asset-resolution walker from
 * traversing config.power_slots[] — so the 5 media files never get embedded.
 *
 * M26 narrowed the scope by REMOVING isInterleaveOnlySlide from the
 * skipFromDeck expression in:
 *  - src/app/api/ppt/generate-bundle/route.ts
 *  - src/app/api/ppt/auto-generate/route.ts
 * (KEEP it intact in src/app/api/ppt/route.ts — standalone-render path.)
 *
 * Round 7 M27 then re-introduced the import + a POST-walk suppression step
 * (after `resolveAssetPathsDeep`) so blank Power Slot + FFF standalone slides
 * stop emitting in the deck. The M26 invariant tests below were updated to
 * focus ONLY on the skipFromDeck OR-expression; the import-shape tests were
 * relaxed because the helper is now legitimately used post-walk.
 *
 * Run with:  npm run test:unit  (vitest run)  or  node --test tests/unit/**\/*.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");

function read(rel) {
  return readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

const BUNDLE_ROUTE = "src/app/api/ppt/generate-bundle/route.ts";
const AUTO_GEN_ROUTE = "src/app/api/ppt/auto-generate/route.ts";
const STANDALONE_ROUTE = "src/app/api/ppt/route.ts";

// Helper: extract the skipFromDeck assignment expression body (between `=` and
// the terminating semicolon). Lets us test the M26 invariant without false
// positives from the M27 post-walk usage of isInterleaveOnlySlide elsewhere
// in the same file.
function skipFromDeckExpression(src) {
  const m = src.match(/const\s+skipFromDeck\s*=\s*([\s\S]*?);/);
  return m ? m[1] : null;
}

// ── Bundle path ─────────────────────────────────────────────────────────────
test("generate-bundle skipFromDeck does NOT OR with isInterleaveOnlySlide (M26 invariant)", () => {
  const src = read(BUNDLE_ROUTE);
  const importBlock = src.match(/from\s+["']@\/lib\/ppt\/slide-asset-check["']/);
  assert.ok(importBlock, "expected an import from @/lib/ppt/slide-asset-check");
  const expr = skipFromDeckExpression(src);
  assert.ok(expr !== null, "expected `const skipFromDeck = ...;` in bundle route");
  assert.ok(
    !/isInterleaveOnlySlide/.test(expr),
    "generate-bundle skipFromDeck (enabled-dict computation) must not include isInterleaveOnlySlide — that breaks asset embedding (M26 narrowed M21 to fix C41)"
  );
});

// ── Auto-generate path ──────────────────────────────────────────────────────
test("auto-generate skipFromDeck does NOT OR with isInterleaveOnlySlide (M26 invariant)", () => {
  const src = read(AUTO_GEN_ROUTE);
  const expr = skipFromDeckExpression(src);
  assert.ok(expr !== null, "expected `const skipFromDeck = ...;` in auto-generate route");
  assert.ok(
    !/isInterleaveOnlySlide/.test(expr),
    "auto-generate skipFromDeck (enabled-dict computation) must not include isInterleaveOnlySlide — that breaks asset embedding (M26 narrowed M21 to fix C41)"
  );
});

// ── Standalone-render path (M21 invariant — KEEP) ────────────────────────────
test("standalone /api/ppt route STILL imports isInterleaveOnlySlide (M21 invariant)", () => {
  const src = read(STANDALONE_ROUTE);
  assert.ok(
    /isInterleaveOnlySlide/.test(src),
    "standalone /api/ppt/route.ts must still reference isInterleaveOnlySlide (M21 invariant — keeps suppressing blank standalone slides)"
  );
});

test("standalone /api/ppt route skipFromDeck still ORs with isInterleaveOnlySlide", () => {
  const src = read(STANDALONE_ROUTE);
  assert.ok(
    /skipFromDeck[\s\S]*?\|\|\s*isInterleaveOnlySlide/.test(src),
    "standalone route skipFromDeck must continue to OR with isInterleaveOnlySlide (M21)"
  );
});

// ── Regression: slideHasMissingRequiredAsset still wired in all three ───────
test("slideHasMissingRequiredAsset remains wired in all three routes", () => {
  for (const rel of [BUNDLE_ROUTE, AUTO_GEN_ROUTE, STANDALONE_ROUTE]) {
    const src = read(rel);
    assert.ok(
      /slideHasMissingRequiredAsset\s*\(/.test(src),
      `${rel} must still call slideHasMissingRequiredAsset(...) — M26 only narrows isInterleaveOnlySlide`
    );
    assert.ok(
      /from\s+["']@\/lib\/ppt\/slide-asset-check["']/.test(src),
      `${rel} must still import from @/lib/ppt/slide-asset-check`
    );
  }
});
