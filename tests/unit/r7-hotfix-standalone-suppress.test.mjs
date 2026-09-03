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

test("auto-generate suppresses interleave-only slides after asset resolution and before job submission (M27)", () => {
  const src = read(AUTO_GEN_ROUTE);
  const resolveIdx = src.indexOf("resolveAssetPathsDeep(");
  const suppressIdx = src.indexOf("applyInterleaveSuppression(", resolveIdx);
  const submitIdx = src.indexOf("submitPptJob(", suppressIdx);
  assert.ok(
    resolveIdx >= 0 && suppressIdx >= 0 && submitIdx >= 0,
    "auto-generate must resolve assets, apply interleave suppression, and submit a PPT job",
  );
  assert.ok(
    resolveIdx < suppressIdx && suppressIdx < submitIdx,
    "auto-generate must apply interleave suppression AFTER resolveAssetPathsDeep and BEFORE submitPptJob",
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

test("generate-bundle suppresses interleave-only slides after asset resolution and before job submission (M27)", () => {
  const src = read(BUNDLE_ROUTE);
  const resolveIdx = src.indexOf("resolveAssetPathsDeep(");
  const suppressIdx = src.indexOf("applyInterleaveSuppression(", resolveIdx);
  const submitIdx = src.indexOf("submitPptJob(", suppressIdx);
  assert.ok(
    resolveIdx >= 0 && suppressIdx >= 0 && submitIdx >= 0,
    "generate-bundle must resolve assets, apply interleave suppression, and submit a PPT job",
  );
  assert.ok(
    resolveIdx < suppressIdx && suppressIdx < submitIdx,
    "generate-bundle must apply interleave suppression AFTER resolveAssetPathsDeep and BEFORE submitPptJob",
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

test("auto-generate still calls resolveAssetPathsDeep before async job submission", () => {
  const src = read(AUTO_GEN_ROUTE);
  const walkIdx = src.indexOf("resolveAssetPathsDeep(");
  const submitIdx = src.indexOf("submitPptJob(", walkIdx);
  assert.ok(walkIdx >= 0 && submitIdx >= 0);
  assert.ok(
    walkIdx < submitIdx,
    "resolveAssetPathsDeep must run BEFORE submitPptJob",
  );
});

test("generate-bundle still calls resolveAssetPathsDeep before async job submission", () => {
  const src = read(BUNDLE_ROUTE);
  const walkIdx = src.indexOf("resolveAssetPathsDeep(");
  const submitIdx = src.indexOf("submitPptJob(", walkIdx);
  assert.ok(walkIdx >= 0 && submitIdx >= 0);
  assert.ok(
    walkIdx < submitIdx,
    "resolveAssetPathsDeep must run BEFORE submitPptJob",
  );
});
