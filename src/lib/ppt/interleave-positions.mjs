/**
 * Compute 1-based final-sequence positions where interleaved items land.
 *
 * Formula:
 *   spacing = max(1, ceil(primaryCount / (insertCount + 1)))
 *   position[i] = min(i * spacing + i, primaryCount + i)  (1-indexed, i = 1..insertCount)
 *
 * @param {number} primaryCount  Number of primary (e.g. weekly) items.
 * @param {number} insertCount   Number of items to interleave.
 * @returns {number[]}           1-based positions in the combined array.
 */
export function computeInterleavedPositions(primaryCount, insertCount) {
  if (insertCount <= 0) return [];
  const spacing = Math.max(1, Math.ceil(primaryCount / (insertCount + 1)));
  const positions = [];
  for (let i = 1; i <= insertCount; i++) {
    positions.push(Math.min(i * spacing + i, primaryCount + i));
  }
  return positions;
}
