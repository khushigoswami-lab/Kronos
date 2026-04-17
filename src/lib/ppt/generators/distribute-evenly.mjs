/**
 * Distribute `total` items across as few slides as possible (each holding
 * at most `max` items) such that the resulting chunk sizes are as even as
 * possible — differing by at most one.
 *
 * Examples:
 *   distributeEvenly(5, 8)  -> [5]
 *   distributeEvenly(10, 5) -> [5, 5]
 *   distributeEvenly(17, 8) -> [6, 6, 5]   (not [8, 8, 1])
 *   distributeEvenly(29, 8) -> [8, 7, 7, 7]
 *   distributeEvenly(9, 8)  -> [5, 4]
 *   distributeEvenly(0, 8)  -> [0]         (edge case: one empty slide)
 *
 * Invariants:
 *   - every chunk <= max
 *   - sum(chunks) === total
 *   - max(chunks) - min(chunks) <= 1
 *
 * This is authored as a plain `.mjs` module so node:test can consume it
 * directly without a TypeScript runtime. The sibling `distribute-evenly.ts`
 * re-exports the same binding for the TS codebase.
 *
 * @param {number} total
 * @param {number} max
 * @returns {number[]}
 */
export function distributeEvenly(total, max) {
  if (total <= max) return [total];
  const numSlides = Math.ceil(total / max);
  const base = Math.floor(total / numSlides);
  const remainder = total % numSlides;
  // First `remainder` slides get base+1, the rest get base.
  return Array.from({ length: numSlides }, (_, i) => (i < remainder ? base + 1 : base));
}
