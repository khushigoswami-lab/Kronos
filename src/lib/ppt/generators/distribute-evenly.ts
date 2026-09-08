/**
 * TypeScript re-export of the even-distribution algorithm.
 *
 * The implementation lives in `distribute-evenly.mjs` so node:test can
 * consume it without a TypeScript runtime. This file adds a typed wrapper
 * for the rest of the TS codebase.
 */
import {
  distributeEvenly as _distributeEvenly,
  distributeEvenlyCapped as _distributeEvenlyCapped,
} from "./distribute-evenly.mjs";

/**
 * Distribute `total` items across as few slides as possible (each holding
 * at most `max` items) such that chunk sizes differ by at most one.
 *
 * @see distribute-evenly.mjs for the implementation and examples.
 */
export function distributeEvenly(total: number, max: number): number[] {
  return _distributeEvenly(total, max);
}

/**
 * Like distributeEvenly, but never emits more than `maxPages` chunks.
 *
 * @see distribute-evenly.mjs
 */
export function distributeEvenlyCapped(
  total: number,
  max: number,
  maxPages: number
): number[] {
  return _distributeEvenlyCapped(total, max, maxPages);
}
