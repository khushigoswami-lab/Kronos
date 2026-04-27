import { useEffect, useRef } from "react";

/**
 * Run `effect` after `value` (any deep-equal-by-reference dep) has been stable
 * for `delayMs`. Cancels any pending fire when `value` changes again — this is
 * the "debounce" semantic the ProfileForm autosave needs (don't PUT the draft
 * mid-keystroke; only PUT once the user has paused).
 *
 * Why a custom hook (and not, say, lodash.debounce):
 *   - We already avoid net-new deps for tiny utilities.
 *   - We want the React-controlled lifecycle: cleanup on unmount, no leaked
 *     timeout, and effect identity changes don't accidentally re-fire.
 *
 * The effect callback can return a cleanup function — same contract as
 * useEffect — for things like aborting in-flight fetches.
 */
export function useDebouncedEffect<T>(
  value: T,
  delayMs: number,
  effect: (value: T) => void | (() => void),
): void {
  // Latest effect callback held in a ref so changing it across renders doesn't
  // invalidate the timer. We sync the ref inside an effect (NOT during render)
  // so React's lint rule and strict-mode invariants are happy.
  const effectRef = useRef(effect);
  useEffect(() => {
    effectRef.current = effect;
  }, [effect]);

  useEffect(() => {
    let cleanup: void | (() => void);
    const handle = setTimeout(() => {
      cleanup = effectRef.current(value);
    }, delayMs);
    return () => {
      clearTimeout(handle);
      if (typeof cleanup === "function") cleanup();
    };
  }, [value, delayMs]);
}
