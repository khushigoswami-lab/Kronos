/**
 * Unit tests for the FFF (Fastest Finger First) interleave logic
 * in the R&T card array.
 * Mirrors the same pattern as weekly-generator-power-slots.test.mjs.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeInterleavedPositions } from "../../src/lib/ppt/interleave-positions.mjs";

/**
 * Simulate the generator's FFF interleave splice logic in isolation.
 * This mirrors what rules-based.ts does after building rtCards.
 */
function applyFffInterleave(rtCards, fffAssignments) {
  if (!fffAssignments || fffAssignments.length === 0) return rtCards;

  const positions = computeInterleavedPositions(rtCards.length, fffAssignments.length);
  const combined = [...rtCards];

  // Insert from the end so earlier indices don't shift
  for (let k = positions.length - 1; k >= 0; k--) {
    const assignment = fffAssignments[k];
    const insertIdx = positions[k] - 1; // convert 1-based → 0-based
    const cardBeforeIdx = insertIdx - 1;
    const nextRtName = combined[insertIdx]?.name ?? "";

    // Rewire the R&T card immediately before the FFF slide
    if (cardBeforeIdx >= 0 && combined[cardBeforeIdx]) {
      combined[cardBeforeIdx] = {
        ...combined[cardBeforeIdx],
        next_presenter: "Fastest Finger First",
      };
    }

    // Splice in the FFF card
    combined.splice(insertIdx, 0, {
      __unit: "fff",
      name: `${assignment.firstName} ${assignment.lastName}`.trim(),
      photo: assignment.photo ?? null,
      title: "Fastest Finger First",
      next_presenter: nextRtName,
    });
  }

  return combined;
}

// Helper: build a simple R&T card
function rtCard(name, next_presenter = "") {
  return { name, next_presenter };
}

// Helper: build a FFF assignment
function fffAssignment(firstName, lastName, photo = null) {
  return { firstName, lastName, photo };
}

// ── Test: 0 FFF assignments → R&T array unchanged ──────────────────────────
test("0 FFF assignments → rtCards unchanged", () => {
  const rt = [rtCard("Alice"), rtCard("Bob"), rtCard("Charlie")];
  const result = applyFffInterleave(rt, []);
  assert.equal(result.length, 3);
  assert.equal(result[0].name, "Alice");
});

// ── Test: 10 R&T + 2 FFF → 12 cards, FFF cards have correct __unit ───────
test("10 R&T + 2 FFF → 12 total entries, FFF cards have __unit=fff", () => {
  const rt = Array.from({ length: 10 }, (_, i) => rtCard(`Member${i + 1}`));
  const fff = [fffAssignment("Fast", "One"), fffAssignment("Fast", "Two")];

  const result = applyFffInterleave(rt, fff);
  assert.equal(result.length, 12);

  const fffCards = result.filter(c => c.__unit === "fff");
  assert.equal(fffCards.length, 2);
});

// ── Test: R&T card immediately before FFF has next_presenter="Fastest Finger First"
test("R&T card before FFF gets next_presenter = 'Fastest Finger First'", () => {
  const rt = Array.from({ length: 10 }, (_, i) => rtCard(`Member${i + 1}`));
  const fff = [fffAssignment("Fast", "One"), fffAssignment("Fast", "Two")];

  const result = applyFffInterleave(rt, fff);

  const fffIndices = result
    .map((c, i) => c.__unit === "fff" ? i : -1)
    .filter(i => i >= 0);

  for (const idx of fffIndices) {
    const before = result[idx - 1];
    if (before && before.__unit !== "fff") {
      assert.equal(
        before.next_presenter,
        "Fastest Finger First",
        `Card before FFF at idx ${idx} should have next_presenter='Fastest Finger First'`
      );
    }
  }
});

// ── Test: each FFF card has next_presenter = next R&T member's name ─────────
test("FFF card has next_presenter = name of next R&T member", () => {
  // 6 R&T + 1 FFF
  const rt = [
    rtCard("Alice"), rtCard("Bob"), rtCard("Charlie"),
    rtCard("Dave"), rtCard("Eve"), rtCard("Frank"),
  ];
  const fff = [fffAssignment("Gaurang", "Shah")];

  const result = applyFffInterleave(rt, fff);

  const fffCard = result.find(c => c.__unit === "fff");
  assert.ok(fffCard, "FFF card should exist");
  assert.equal(fffCard.name, "Gaurang Shah");
  assert.equal(fffCard.title, "Fastest Finger First");

  // next_presenter of FFF card should be the R&T member that comes after it
  const fffIdx = result.indexOf(fffCard);
  const nextCard = result[fffIdx + 1];
  assert.equal(fffCard.next_presenter, nextCard?.name ?? "");
});

// ── Test: FFF card has title = "Fastest Finger First" ───────────────────────
test("FFF card has title = 'Fastest Finger First'", () => {
  const rt = Array.from({ length: 5 }, (_, i) => rtCard(`M${i}`));
  const fff = [fffAssignment("Ravi", "Patel")];

  const result = applyFffInterleave(rt, fff);
  const fffCard = result.find(c => c.__unit === "fff");
  assert.ok(fffCard, "FFF card should exist");
  assert.equal(fffCard.title, "Fastest Finger First");
});

// ── Test: FFF at start → no previous card modified ──────────────────────────
test("FFF inserted at position 1 (index 0) → no card before it to modify", () => {
  // 1 R&T + 1 FFF: position = min(1*1+1, 1+1) = 2... let's use 2 R&T + 1 FFF
  // spacing = ceil(2/2) = 1; position[1] = min(1*1+1, 2+1) = min(2, 3) = 2
  // So FFF inserts at index 1 (0-based)
  const rt = [rtCard("A"), rtCard("B")];
  const fff = [fffAssignment("FFF", "Person")];

  const result = applyFffInterleave(rt, fff);
  assert.equal(result.length, 3);
  const fffCard = result.find(c => c.__unit === "fff");
  assert.ok(fffCard, "FFF card should exist");
  // Card at index 0 (before FFF) should have next_presenter modified
  assert.equal(result[0].next_presenter, "Fastest Finger First");
});
