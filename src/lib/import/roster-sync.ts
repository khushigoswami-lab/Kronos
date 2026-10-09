/**
 * Roster synchronization logic and safety guards.
 */

/**
 * Decides whether to skip member deactivation during a roster sync.
 *
 * GUARD (G50): If the report matches fewer than 50% of the current active
 * members in a chapter with more than 5 active members, the report is likely
 * incomplete, empty, or corrupt (e.g., BNI Connect returned "No Matching Records Found").
 * In this case, skip deactivating unmatched members to prevent mass data loss.
 *
 * @param currentActiveCount Number of currently active members in the chapter
 * @param matchedActiveCount Number of active members matched in the incoming report
 * @returns true if deactivation should be skipped, false if deactivation may proceed
 */
export function shouldSkipDeactivation(
  currentActiveCount: number,
  matchedActiveCount: number
): boolean {
  return currentActiveCount > 5 && matchedActiveCount < currentActiveCount * 0.5;
}
