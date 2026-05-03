// Unit tests for buildEnabledDict() — the pure helper that turns the
// SlideDefinition catalog (every row, enabled or not) into the `enabled`
// dict the Python ppt-service expects.
//
// Why this matters (Task C10): before this, the auto-generate route shipped
// `body.enabled || {}`, an empty dict by default. Python's
// `enabled.get(slide_id, True)` then defaulted EVERY missing key to true,
// so disabled slides leaked through. The fix is twofold:
//   1. Node populates the dict for EVERY SlideDefinition row (false for
//      disabled, true for enabled), so missing keys never imply default.
//   2. Python flips the default to false (and falls back to legacy
//      "render all" only when the dict is wholly empty/None).
//
// Run with: node --test tests/unit/build-enabled-dict.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";

import { buildEnabledDict } from "../../src/lib/ppt/build-enabled-dict.mjs";

test("empty input yields empty dict", () => {
  assert.deepEqual(buildEnabledDict([], {}), {});
});

test("single enabled slide → { id: true }", () => {
  const defs = [{ slideKey: "slide_01_welcome", isEnabled: true }];
  assert.deepEqual(buildEnabledDict(defs, {}), { slide_01_welcome: true });
});

test("single disabled slide → { id: false } (NOT missing)", () => {
  // The bug was that missing keys defaulted to true on the Python side,
  // so the dict MUST contain `false` explicitly for disabled slides.
  const defs = [{ slideKey: "slide_99_retired", isEnabled: false }];
  assert.deepEqual(buildEnabledDict(defs, {}), { slide_99_retired: false });
});

test("mixed enabled/disabled: every slide appears with its boolean", () => {
  const defs = [
    { slideKey: "slide_01_welcome", isEnabled: true },
    { slideKey: "slide_02_agenda", isEnabled: false },
    { slideKey: "slide_03_intro", isEnabled: true },
  ];
  assert.deepEqual(buildEnabledDict(defs, {}), {
    slide_01_welcome: true,
    slide_02_agenda: false,
    slide_03_intro: true,
  });
});

test("catalog wins over body override for KNOWN slide IDs (re-activation bug fix)", () => {
  // Regression for the C10 re-activation bug: SlideDefinition.isEnabled is
  // the canonical source of truth, set via /slide-manager. The body override
  // is read from stale meeting_data.json which can carry an OLD `false` for
  // a slide that the user has since re-enabled in /slide-manager. If body
  // wins, re-activation silently fails. Catalog must win.
  const defs = [
    { slideKey: "slide_01_welcome", isEnabled: true },  // user just re-enabled
    { slideKey: "slide_02_agenda", isEnabled: false },  // user just disabled
  ];
  const override = {
    slide_01_welcome: false, // STALE: from older meeting_data.json
    slide_02_agenda: true,   // STALE: from older meeting_data.json
  };
  assert.deepEqual(buildEnabledDict(defs, override), {
    slide_01_welcome: true,  // catalog wins → re-activation takes effect
    slide_02_agenda: false,  // catalog wins → de-activation takes effect
  });
});

test("body override for an unknown slideKey is preserved (custom slides not yet in catalog)", () => {
  // Body override only takes effect for slide IDs NOT present in the catalog
  // (defensive escape hatch for custom / unknown slides that bypass the
  // SlideDefinition table). Known IDs are owned by the catalog.
  const defs = [{ slideKey: "slide_01_welcome", isEnabled: true }];
  const override = { custom_slide_x: true };
  assert.deepEqual(buildEnabledDict(defs, override), {
    slide_01_welcome: true,
    custom_slide_x: true,
  });
});

test("non-object override is treated as empty (defensive)", () => {
  const defs = [{ slideKey: "slide_01_welcome", isEnabled: false }];
  // Various malformed inputs the Node body parser might hand us.
  for (const bad of [null, undefined, "string", 42, [], true]) {
    assert.deepEqual(buildEnabledDict(defs, bad), {
      slide_01_welcome: false,
    });
  }
});

// C18: slide_46a_power_slots appears in the enabled dict when isEnabled=true
test("slide_46a_power_slots enabled → appears in dict as true", () => {
  const defs = [
    { slideKey: "slide_46_weekly_presentation", isEnabled: true },
    { slideKey: "slide_46a_power_slots", isEnabled: true },
    { slideKey: "slide_47_did_we_skip", isEnabled: true },
  ];
  const result = buildEnabledDict(defs, {});
  assert.equal(result["slide_46a_power_slots"], true);
});

// C18: slide_46a_power_slots disabled → appears in dict as false (not missing)
test("slide_46a_power_slots disabled → appears in dict as false", () => {
  const defs = [
    { slideKey: "slide_46_weekly_presentation", isEnabled: true },
    { slideKey: "slide_46a_power_slots", isEnabled: false },
  ];
  const result = buildEnabledDict(defs, {});
  assert.equal(result["slide_46a_power_slots"], false);
});
