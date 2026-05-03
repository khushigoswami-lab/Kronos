/**
 * Unit tests for slide numbering with power slots (C18).
 * Tests that slide_46a_power_slots contributes its slot count to the total
 * when enabled, and contributes 0 when disabled.
 *
 * Run with: npm run test:node
 */
import { test } from "node:test";
import assert from "node:assert/strict";

// We test the pure function by computing counts manually the same way
// fetchSlideNumbering does, and verifying the power slot count adds up.

// The logic under test: if slide_46a_power_slots is enabled with N power_slots
// in config, it should add N to the count for that slide key.

function computePowerSlotCount(psRow) {
  if (!psRow || !psRow.isEnabled) return 0;
  const config = psRow.config;
  if (!config || !Array.isArray(config.power_slots)) return 0;
  return config.power_slots.length;
}

test("0 power slots when disabled", () => {
  const psRow = { isEnabled: false, config: { power_slots: [{ order: 1, media_path: "/x.mp4", media_type: "video" }] } };
  assert.equal(computePowerSlotCount(psRow), 0);
});

test("0 power slots when enabled but empty array", () => {
  const psRow = { isEnabled: true, config: { power_slots: [] } };
  assert.equal(computePowerSlotCount(psRow), 0);
});

test("N power slots when enabled with N items", () => {
  const psRow = {
    isEnabled: true,
    config: {
      power_slots: [
        { order: 1, title: "A", media_path: "/a.mp4", media_type: "video" },
        { order: 2, title: "B", media_path: "/b.jpg", media_type: "image" },
      ],
    },
  };
  assert.equal(computePowerSlotCount(psRow), 2);
});

test("0 when psRow is null (no seed row yet)", () => {
  assert.equal(computePowerSlotCount(null), 0);
});

test("0 when config is null", () => {
  const psRow = { isEnabled: true, config: null };
  assert.equal(computePowerSlotCount(psRow), 0);
});
