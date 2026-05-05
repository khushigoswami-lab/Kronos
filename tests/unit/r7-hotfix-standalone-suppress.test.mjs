/**
 * Round 7 M27 — re-suppress standalone Power Slot + FFF AFTER asset walk.
 *
 * Background:
 *   - Round 6 M21 (commit 44f8033) wired isInterleaveOnlySlide() into all 3
 *     deck-build routes' enabled-dict computation. That correctly suppressed
 *     standalone rendering of slide_46a_power_slots and
 *     slide_60a_fastest_finger_first.
 *   - Round 7 M26 (commit 9fd298e) found that having isInterleaveOnlySlide in
 *     the enabled-dict for the bundle + auto-generate paths broke media
 *     embedding for the 5 power-slot media files (C41). M26 narrowed M21 by
 *     dropping isInterleaveOnlySlide from those two routes' skipFromDeck.
 *     But that re-surfaced the C34/C36 blank-standalone bug (verified on
 *     prod after deploy).
 *
 *   - This MR (M27) re-suppresses the standalone render WITHOUT undoing M26's
 *     embed fix. Mechanism: a POST-walk step that, after
 *     `resolveAssetPathsDeep` has finished traversing slide configs and
 *     embedding asset bytes, mutates `payload.enabled[slideKey] = false` for
 *     any slide where `isInterleaveOnlySlide(slideKey, templateKey)` is true.
 *     The walker has already done its job by then; flipping enabled afterward
 *     only affects Python's deck-emit decision in should_render_slide().
 *
 * Static-analysis style — these tests grep the route source files. The route
 * handlers carry a lot of context (Prisma calls, Next.js, etc.) that's hard
 * to invoke as pure functions. Same pattern M21 + M26 used.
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

// ── M27 RED tests: post-walk suppression must be wired ─────────────────────

test("auto-generate imports isInterleaveOnlySlide (M27)", () => {
  const src = read(AUTO_GEN_ROUTE);
  assert.match(
    src,
    /isInterleaveOnlySlide/,
    "auto-generate/route.ts must import isInterleaveOnlySlide for the post-walk suppression step",
  );
});

test("auto-generate skipFromDeck does NOT OR with isInterleaveOnlySlide (M26 invariant)", () => {
  const src = read(AUTO_GEN_ROUTE);
  assert.match(
    src,
    /const\s+skipFromDeck\s*=/,
    "expected `const skipFromDeck =` in auto-generate route",
  );
  // Capture the skipFromDeck assignment expression and confirm it's just the
  // missing-asset call, no OR with isInterleaveOnlySlide. This preserves M26.
  const skipMatch = src.match(/const\s+skipFromDeck\s*=\s*([\s\S]*?);/);
  assert.ok(skipMatch, "skipFromDeck assignment must end with semicolon");
  assert.ok(
    !/isInterleaveOnlySlide/.test(skipMatch[1]),
    "skipFromDeck expression must NOT include isInterleaveOnlySlide (M26 — keeps walker embedding power_slot media)",
  );
});

test("auto-generate has post-walk suppression after resolveAssetPathsDeep (M27)", () => {
  const src = read(AUTO_GEN_ROUTE);
  // Two structural requirements:
  //   1. resolveAssetPathsDeep is called and its result captured.
  //   2. AFTER that line, an iteration over slide defs flips enabled[slideKey]
  //      to false when isInterleaveOnlySlide(slideKey, templateKey) is true.
  const resolveIdx = src.indexOf("resolveAssetPathsDeep(");
  assert.ok(resolveIdx >= 0, "auto-generate must still call resolveAssetPathsDeep");
  const after = src.slice(resolveIdx);
  assert.match(
    after,
    /isInterleaveOnlySlide\s*\(/,
    "auto-generate must call isInterleaveOnlySlide AFTER resolveAssetPathsDeep (post-walk suppression)",
  );
});

test("generate-bundle imports isInterleaveOnlySlide (M27)", () => {
  const src = read(BUNDLE_ROUTE);
  assert.match(
    src,
    /isInterleaveOnlySlide/,
    "generate-bundle/route.ts must import isInterleaveOnlySlide for the post-walk suppression step",
  );
});

test("generate-bundle skipFromDeck does NOT OR with isInterleaveOnlySlide (M26 invariant)", () => {
  const src = read(BUNDLE_ROUTE);
  // skipFromDeck is computed in the enabled-dict enrichment block. Make sure
  // it stays single-helper.
  const skipMatch = src.match(/const\s+skipFromDeck\s*=\s*([\s\S]*?);/);
  assert.ok(skipMatch, "expected `const skipFromDeck = ...;` in bundle route");
  assert.ok(
    !/isInterleaveOnlySlide/.test(skipMatch[1]),
    "skipFromDeck expression must NOT include isInterleaveOnlySlide (M26 — keeps walker embedding power_slot media)",
  );
});

test("generate-bundle has post-walk suppression after resolveAssetPathsDeep (M27)", () => {
  const src = read(BUNDLE_ROUTE);
  const resolveIdx = src.indexOf("resolveAssetPathsDeep(");
  assert.ok(resolveIdx >= 0, "generate-bundle must still call resolveAssetPathsDeep");
  const after = src.slice(resolveIdx);
  assert.match(
    after,
    /isInterleaveOnlySlide\s*\(/,
    "generate-bundle must call isInterleaveOnlySlide AFTER resolveAssetPathsDeep (post-walk suppression)",
  );
});

// ── Regression invariants ──────────────────────────────────────────────────

test("auto-generate still calls slideHasMissingRequiredAsset (unchanged)", () => {
  const src = read(AUTO_GEN_ROUTE);
  assert.match(src, /slideHasMissingRequiredAsset\s*\(/);
});

test("generate-bundle still calls slideHasMissingRequiredAsset (unchanged)", () => {
  const src = read(BUNDLE_ROUTE);
  assert.match(src, /slideHasMissingRequiredAsset\s*\(/);
});

test("auto-generate still calls resolveAssetPathsDeep before sending to Python", () => {
  const src = read(AUTO_GEN_ROUTE);
  // resolveAssetPathsDeep must run BEFORE the /generate-full POST so absolute
  // paths land in the payload.
  const walkIdx = src.indexOf("resolveAssetPathsDeep(");
  const fetchIdx = src.indexOf("/generate-full");
  assert.ok(walkIdx >= 0 && fetchIdx >= 0);
  assert.ok(
    walkIdx < fetchIdx,
    "resolveAssetPathsDeep must run BEFORE the /generate-full POST",
  );
});

test("generate-bundle still calls resolveAssetPathsDeep before sending to Python", () => {
  const src = read(BUNDLE_ROUTE);
  const walkIdx = src.indexOf("resolveAssetPathsDeep(");
  const fetchIdx = src.indexOf("/generate-full");
  assert.ok(walkIdx >= 0 && fetchIdx >= 0);
  assert.ok(
    walkIdx < fetchIdx,
    "resolveAssetPathsDeep must run BEFORE the /generate-full POST",
  );
});
