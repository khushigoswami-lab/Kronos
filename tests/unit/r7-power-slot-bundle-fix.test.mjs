/**
 * Round 7 M26 — C41 Power Slot bundle asset embed fix.
 *
 * Round 6 M21 wired isInterleaveOnlySlide() into THREE deck-build routes.
 * That skip is correct ONLY for the standalone-render route (`/api/ppt`); for
 * the bundle and auto-generate paths it flips isEnabled=false on
 * slide_46a_power_slots, which prevents the asset-resolution walker from
 * traversing config.power_slots[] — so the 5 media files never get embedded.
 *
 * M26 narrows the scope: REMOVE isInterleaveOnlySlide from
 *  - src/app/api/ppt/generate-bundle/route.ts
 *  - src/app/api/ppt/auto-generate/route.ts
 * KEEP it intact in
 *  - src/app/api/ppt/route.ts (standalone-render)
 *
 * These tests are static-analysis tests against the route files: they assert
 * the import shape and the skipFromDeck OR-expression semantics. They are
 * cheap and stable — the actual deck-build logic is exercised by the
 * downstream prod verification described in the plan.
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

// ── Bundle path ─────────────────────────────────────────────────────────────
test("generate-bundle does NOT import isInterleaveOnlySlide", () => {
  const src = read(BUNDLE_ROUTE);
  // Import block from @/lib/ppt/slide-asset-check must not include the
  // isInterleaveOnlySlide name.
  const importBlock = src.match(/from\s+["']@\/lib\/ppt\/slide-asset-check["']/);
  assert.ok(importBlock, "expected an import from @/lib/ppt/slide-asset-check");
  assert.ok(
    !/isInterleaveOnlySlide/.test(src),
    "generate-bundle/route.ts must not reference isInterleaveOnlySlide (M26)"
  );
});

test("generate-bundle skipFromDeck is single-helper (no || isInterleaveOnlySlide)", () => {
  const src = read(BUNDLE_ROUTE);
  // Find the skipFromDeck assignment and assert it does NOT OR with
  // isInterleaveOnlySlide. We scan the literal text.
  assert.ok(/const\s+skipFromDeck\s*=/.test(src), "expected `const skipFromDeck =` in bundle route");
  // The OR-expression with isInterleaveOnlySlide must be absent.
  assert.ok(
    !/skipFromDeck[\s\S]*?\|\|\s*isInterleaveOnlySlide/.test(src),
    "generate-bundle skipFromDeck must not OR with isInterleaveOnlySlide (M26)"
  );
});

// ── Auto-generate path ──────────────────────────────────────────────────────
test("auto-generate does NOT import isInterleaveOnlySlide", () => {
  const src = read(AUTO_GEN_ROUTE);
  assert.ok(
    !/isInterleaveOnlySlide/.test(src),
    "auto-generate/route.ts must not reference isInterleaveOnlySlide (M26)"
  );
});

test("auto-generate skipFromDeck is single-helper (no || isInterleaveOnlySlide)", () => {
  const src = read(AUTO_GEN_ROUTE);
  assert.ok(/const\s+skipFromDeck\s*=/.test(src), "expected `const skipFromDeck =` in auto-generate route");
  assert.ok(
    !/skipFromDeck[\s\S]*?\|\|\s*isInterleaveOnlySlide/.test(src),
    "auto-generate skipFromDeck must not OR with isInterleaveOnlySlide (M26)"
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
