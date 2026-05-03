/**
 * Unit tests for the power slot interleave logic in rules-based.ts.
 * Tests the pure interleave splice logic using computeInterleavedPositions.
 *
 * Run with: npm run test:node
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeInterleavedPositions } from "../../src/lib/ppt/interleave-positions.mjs";

/**
 * Simulate the generator's interleave splice logic in isolation.
 * This mirrors what rules-based.ts does after building weeklyCards.
 */
function applyPowerSlotInterleave(weeklyCards, powerSlots) {
  if (!powerSlots || powerSlots.length === 0) return weeklyCards;

  const sorted = [...powerSlots].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const positions = computeInterleavedPositions(weeklyCards.length, sorted.length);
  const combined = [...weeklyCards];

  // Insert from end so earlier indices don't shift
  for (let k = positions.length - 1; k >= 0; k--) {
    const ps = sorted[k];
    const insertIdx = positions[k] - 1; // 0-based
    const cardBeforeIdx = insertIdx - 1;
    const nextWeeklyName = combined[insertIdx]?.name ?? "";
    const psTitle = (ps.title && ps.title.trim()) ? ps.title : `Power Slot ${k + 1}`;

    if (cardBeforeIdx >= 0 && combined[cardBeforeIdx]) {
      combined[cardBeforeIdx] = {
        ...combined[cardBeforeIdx],
        next_presenter: psTitle,
      };
    }

    combined.splice(insertIdx, 0, {
      __unit: "power_slot",
      title: psTitle,
      media_path: ps.media_path,
      media_type: ps.media_type,
      next_presenter: nextWeeklyName,
    });
  }

  return combined;
}

// ── Test: 0 power slots → cards unchanged ──────────────────────────────────
test("0 power slots → weekly cards unchanged", () => {
  const weekly = [
    { name: "Alice", next_presenter: "Bob" },
    { name: "Bob", next_presenter: "Charlie" },
    { name: "Charlie", next_presenter: "" },
  ];
  const result = applyPowerSlotInterleave(weekly, []);
  assert.equal(result.length, 3);
  assert.equal(result[0].name, "Alice");
});

// ── Test: 3 weekly + 1 power slot ──────────────────────────────────────────
// spacing = ceil(3/2) = 2
// position[1] = min(1*2+1, 3+1) = min(3, 4) = 3
// So power slot at index 2 (0-based) = position 3 in 1-based
// Card before (index 1 = "Bob") gets next_presenter = "X"
// Power slot at index 2, next_presenter = name of card at index 2 before insertion = "Charlie"
test("3 weekly + 1 power slot titled X", () => {
  const weekly = [
    { name: "Alice", next_presenter: "Bob" },
    { name: "Bob", next_presenter: "Charlie" },
    { name: "Charlie", next_presenter: "" },
  ];
  const powerSlots = [
    { order: 1, title: "X", media_path: "/uploads/x.mp4", media_type: "video" },
  ];
  const result = applyPowerSlotInterleave(weekly, powerSlots);

  // Total length = 3 + 1 = 4
  assert.equal(result.length, 4);

  // Card at index 1 (Bob) should have next_presenter = "X"
  assert.equal(result[1].next_presenter, "X");

  // Power slot at index 2
  assert.equal(result[2].__unit, "power_slot");
  assert.equal(result[2].title, "X");

  // Power slot's next_presenter = name of original weekly card at that position = "Charlie"
  assert.equal(result[2].next_presenter, "Charlie");
});

// ── Test: 4 weekly + 2 power slots ─────────────────────────────────────────
// spacing = ceil(4/3) = 2
// positions: i=1: min(2+1,5)=3; i=2: min(4+2,6)=6 but 6>5, so min(6,6)=6
// positions = [3, 6] (1-based)
// After inserting first PS at idx=2 (0-based): combined has 5 items, next PS at idx=5
test("4 weekly + 2 power slots: both appear", () => {
  const weekly = [
    { name: "A", next_presenter: "B" },
    { name: "B", next_presenter: "C" },
    { name: "C", next_presenter: "D" },
    { name: "D", next_presenter: "" },
  ];
  const powerSlots = [
    { order: 1, title: "PS1", media_path: "/uploads/ps1.jpg", media_type: "image" },
    { order: 2, title: "PS2", media_path: "/uploads/ps2.pptx", media_type: "pptx" },
  ];
  const result = applyPowerSlotInterleave(weekly, powerSlots);
  assert.equal(result.length, 6);

  // Find power slot cards
  const psCards = result.filter((c) => c.__unit === "power_slot");
  assert.equal(psCards.length, 2);
  assert.equal(psCards[0].title, "PS1");
  assert.equal(psCards[1].title, "PS2");
});

// ── Test: power slot with empty title falls back to "Power Slot N" ─────────
test("empty title falls back to Power Slot N", () => {
  const weekly = [
    { name: "Alice", next_presenter: "Bob" },
    { name: "Bob", next_presenter: "" },
  ];
  const powerSlots = [
    { order: 1, title: "", media_path: "/uploads/x.mp4", media_type: "video" },
  ];
  const result = applyPowerSlotInterleave(weekly, powerSlots);
  const psCard = result.find((c) => c.__unit === "power_slot");
  assert.ok(psCard, "power slot card should exist");
  assert.match(psCard.title, /Power Slot \d+/);
});
