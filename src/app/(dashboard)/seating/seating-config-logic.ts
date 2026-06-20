/**
 * Pure derivation functions for seating page config (MR-4).
 * Extracted from page.tsx so they can be unit-tested.
 */

import type { ResolvedAssignment, SeatingOrder } from "@/types/seating";

/**
 * Determine which assignments to display in the chart.
 *
 * - When viewingPublished is true AND both draft and published exist,
 *   return published assignments.
 * - Otherwise return the active order's assignments (draft ?? published ?? null).
 */
export function getDisplayAssignments(
  draft: SeatingOrder | null,
  published: SeatingOrder | null,
  viewingPublished: boolean,
): ResolvedAssignment[] {
  if (draft && viewingPublished && published) {
    return published.assignments;
  }
  const activeOrder = draft ?? published ?? null;
  return activeOrder?.assignments ?? [];
}

/**
 * Whether the seating chart is in editable mode.
 * Requires: isDraft=true, isDesktop=true, viewingPublished=false.
 */
export function isChartEditable(
  isDraft: boolean,
  isDesktop: boolean,
  viewingPublished: boolean,
): boolean {
  return isDraft && isDesktop && !viewingPublished;
}
