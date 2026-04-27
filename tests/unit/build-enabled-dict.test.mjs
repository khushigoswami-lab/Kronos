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

test("body override wins for explicit user toggles", () => {
  // Manual /ppt-builder UI lets the user temporarily toggle slides for
  // a single generation run without persisting to SlideDefinition. Those
  // override values must win over the persisted isEnabled flag.
  const defs = [
    { slideKey: "slide_01_welcome", isEnabled: true },
    { slideKey: "slide_02_agenda", isEnabled: false },
  ];
  const override = {
    slide_01_welcome: false, // user temporarily disabled
    slide_02_agenda: true,   // user temporarily enabled
  };
  assert.deepEqual(buildEnabledDict(defs, override), {
    slide_01_welcome: false,
    slide_02_agenda: true,
  });
});

test("body override for an unknown slideKey is preserved (custom slides not yet in catalog)", () => {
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
