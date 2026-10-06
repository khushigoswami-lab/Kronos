// Slide-position column rendering for /slide-manager rows.
//
// 2026-05-09 incident: a real screenshot showed disabled "Sponsor Break" rows
// with their toggles at a different X position than the enabled rows above.
// Root cause: the slide-position IIFE in page.tsx returned `null` when range
// was undefined AND the slide was disabled, collapsing the flex slot and
// shifting every column to its right. The fix was to extract the decision
// into a pure helper that ALWAYS returns a renderable label (real position
// or em-dash placeholder), so the caller can render a fixed-width slot
// regardless of slide state.
//
// Run with: npm run test:node

import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveSlideRangeDisplay } from "../../src/app/(dashboard)/[chapterSlug]/slide-manager/resolveSlideRangeDisplay.ts";

const EM_DASH = "—";

// --- Real position labels ---

test("renders 'Slide N' when range covers a single slide", () => {
  const r = resolveSlideRangeDisplay({ start: 38, end: 38 }, true);
  assert.equal(r.label, "Slide 38");
  assert.equal(r.isPlaceholder, false);
  assert.match(r.tooltip, /Position in generated PPT/);
});

test("renders 'Slides N-M' (en-dash) when range spans multiple slides", () => {
  const r = resolveSlideRangeDisplay({ start: 39, end: 40 }, true);
  assert.equal(r.label, "Slides 39–40");
  assert.equal(r.isPlaceholder, false);
});

test("renders the real label even when slide is disabled (legacy data)", () => {
  // Defensive: if the cache somehow contains a position for a disabled slide,
  // we still surface it rather than blanking it out — the alternative would
  // hide useful debugging info from admins.
  const r = resolveSlideRangeDisplay({ start: 41, end: 41 }, false);
  assert.equal(r.label, "Slide 41");
  assert.equal(r.isPlaceholder, false);
});

// --- Placeholder cases (the alignment bug surface) ---

test("DISABLED slide with no range: returns em-dash placeholder, NEVER null/empty", () => {
  // This is the specific bug: previously the IIFE returned null when both
  // !range and !isEnabled, collapsing the flex slot and shifting toggles.
  const r = resolveSlideRangeDisplay(undefined, false);
  assert.equal(r.label, EM_DASH);
  assert.equal(r.isPlaceholder, true);
  assert.match(r.tooltip, /Disabled/i);
});

test("ENABLED slide with no range: returns em-dash placeholder (newly added, not yet computed)", () => {
  const r = resolveSlideRangeDisplay(undefined, true);
  assert.equal(r.label, EM_DASH);
  assert.equal(r.isPlaceholder, true);
  assert.equal(
    r.tooltip,
    "Not in the last generated deck yet. It gets a number the next time you generate the deck.",
  );
});

test("ENABLED slide with range start === 0: em-dash placeholder (empty data)", () => {
  const r = resolveSlideRangeDisplay({ start: 0, end: 0 }, true);
  assert.equal(r.label, EM_DASH);
  assert.equal(r.isPlaceholder, true);
  assert.match(r.tooltip, /empty data/i);
});

test("DISABLED slide with range start === 0: em-dash placeholder (still must render)", () => {
  const r = resolveSlideRangeDisplay({ start: 0, end: 0 }, false);
  assert.equal(r.label, EM_DASH);
  assert.equal(r.isPlaceholder, true);
});

// --- Width invariant: every result yields a non-empty label ---

test("every input combination yields a non-empty label so the slot reserves width", () => {
  const cases = [
    [undefined, true],
    [undefined, false],
    [{ start: 0, end: 0 }, true],
    [{ start: 0, end: 0 }, false],
    [{ start: 7, end: 7 }, true],
    [{ start: 22, end: 24 }, true],
  ];
  for (const [range, enabled] of cases) {
    const r = resolveSlideRangeDisplay(range, enabled);
    assert.ok(typeof r.label === "string" && r.label.length > 0, `empty label for ${JSON.stringify({ range, enabled })}`);
    assert.ok(typeof r.tooltip === "string" && r.tooltip.length > 0, `empty tooltip for ${JSON.stringify({ range, enabled })}`);
  }
});
