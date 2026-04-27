import type { SeatingLayout, GridColumn, GridPosition } from "@/types/seating";

/**
 * Builds the ordered seat-number arrays for each column.
 *
 * BNI seat-numbering convention (from reference layout, audience's perspective):
 *   Seats 1..ltSeats        → head table (1=President centre, 2=VP left, 3=ST right)
 *   Inner-LEFT              → odd  numbers from 5, ascending (5, 7, 9…)  row 0 = near head
 *   Inner-RIGHT             → even numbers from 4, ascending (4, 6, 8…)  row 0 = near head
 *   Middle-LEFT (optional)  → odd  numbers continuing after inner-left (57… when inner=26)
 *                             stored ascending [low→high]; HIGH number is nearest head.
 *   Middle-RIGHT (optional) → even numbers continuing after inner-right (56…)
 *   Outer-LEFT              → odd  numbers continuing after middle-left (or inner-left when no middle)
 *                             stored ascending [low→high]; HIGH number is nearest head.
 *   Outer-RIGHT             → even numbers continuing after middle-right (or inner-right)
 *
 * Ring fill order from centre outward: inner → middle → outer.
 * When middlePerSide=0, behaviour is identical to the two-ring (inner+outer) convention.
 * "row 0" is always the seat NEAREST the head table in each column.
 */
export function buildColumnOrder(layout: SeatingLayout): {
  middleLeft: number[];
  outerLeft: number[];
  innerLeft: number[];
  head: number[];
  innerRight: number[];
  outerRight: number[];
  middleRight: number[];
} {
  const { ltSeats, innerPerSide, outerPerSide, middlePerSide } = layout;

  // Head table: 1, 2, … ltSeats
  const head: number[] = Array.from({ length: ltSeats }, (_, i) => i + 1);

  // Inner columns start after head seats.
  // Given ltSeats=3: innerLeft (LEFT/odd) starts at 5, innerRight (RIGHT/even) starts at 4.
  const innerLeftStart = ltSeats + 2;  // 5 when ltSeats=3  — LEFT: 5, 7, 9…  (odd)
  const innerRightStart = ltSeats + 1; // 4 when ltSeats=3  — RIGHT: 4, 6, 8… (even)

  // innerLeft: 5, 7, 9, … — ascending, row 0 = nearest head = lowest number
  const innerLeft: number[] = Array.from(
    { length: innerPerSide },
    (_, i) => innerLeftStart + i * 2,
  );

  // innerRight: 4, 6, 8, … — ascending, row 0 = nearest head = lowest number
  const innerRight: number[] = Array.from(
    { length: innerPerSide },
    (_, i) => innerRightStart + i * 2,
  );

  const innerLeftLast = innerLeftStart + 2 * (innerPerSide - 1);
  const innerRightLast = innerRightStart + 2 * (innerPerSide - 1);

  // Middle columns: the second ring from centre, numbered immediately after inner.
  // When middlePerSide=0 these are empty and outer starts right after inner (same as two-ring layout).
  const middleLeftStart = innerLeftLast + 2;
  const middleRightStart = innerRightLast + 2;

  const middleLeft: number[] = middlePerSide > 0
    ? Array.from({ length: middlePerSide }, (_, i) => middleLeftStart + i * 2)
    : [];

  const middleRight: number[] = middlePerSide > 0
    ? Array.from({ length: middlePerSide }, (_, i) => middleRightStart + i * 2)
    : [];

  // Outer columns: farthest from centre, numbered after middle.
  // Falls back to innerLeft/RightLast when middlePerSide=0 (no middle ring).
  const middleLeftLast = middlePerSide > 0 ? middleLeftStart + 2 * (middlePerSide - 1) : innerLeftLast;
  const middleRightLast = middlePerSide > 0 ? middleRightStart + 2 * (middlePerSide - 1) : innerRightLast;

  const outerLeftStart = middleLeftLast + 2;
  const outerRightStart = middleRightLast + 2;

  // Outer arrays stored ascending [low … high]; HIGH is nearest head.
  const outerLeft: number[] = Array.from(
    { length: outerPerSide },
    (_, i) => outerLeftStart + i * 2,
  );

  const outerRight: number[] = Array.from(
    { length: outerPerSide },
    (_, i) => outerRightStart + i * 2,
  );

  return { middleLeft, outerLeft, innerLeft, head, innerRight, outerRight, middleRight };
}

/**
 * Maps a seat number to its grid position.
 *
 * row 0 = nearest the head table in that column.
 * For outer/middle columns the highest seat number is row 0.
 */
export function seatToGridPosition(
  seatNumber: number,
  layout: SeatingLayout,
): GridPosition {
  const cols = buildColumnOrder(layout);

  // Head
  const headIdx = cols.head.indexOf(seatNumber);
  if (headIdx !== -1) {
    return { column: "head", row: headIdx };
  }

  // Inner-left: ascending, low = row 0 (near head)
  const ilIdx = cols.innerLeft.indexOf(seatNumber);
  if (ilIdx !== -1) {
    return { column: "innerLeft", row: ilIdx };
  }

  // Inner-right: ascending, low = row 0 (near head)
  const irIdx = cols.innerRight.indexOf(seatNumber);
  if (irIdx !== -1) {
    return { column: "innerRight", row: irIdx };
  }

  // Outer-left: stored ascending, but HIGH number is near head → reverse index
  const olIdx = cols.outerLeft.indexOf(seatNumber);
  if (olIdx !== -1) {
    const row = cols.outerLeft.length - 1 - olIdx;
    return { column: "outerLeft", row };
  }

  // Outer-right: same reversal logic
  const orIdx = cols.outerRight.indexOf(seatNumber);
  if (orIdx !== -1) {
    const row = cols.outerRight.length - 1 - orIdx;
    return { column: "outerRight", row };
  }

  // Middle-left: same reversal logic as outer
  const mlIdx = cols.middleLeft.indexOf(seatNumber);
  if (mlIdx !== -1) {
    const row = cols.middleLeft.length - 1 - mlIdx;
    return { column: "middleLeft", row };
  }

  // Middle-right: same reversal logic
  const mrIdx = cols.middleRight.indexOf(seatNumber);
  if (mrIdx !== -1) {
    const row = cols.middleRight.length - 1 - mrIdx;
    return { column: "middleRight", row };
  }

  // Seat not found in layout — return sentinel
  return { column: "head" as GridColumn, row: -1 };
}

export const SEAT_BUFFER = 10;

/**
 * Computes how many seats per side to display, given active member count and visitors.
 * Outer ring boundaries stay fixed — only the COUNT of visible seats changes.
 * Pass the result as `displaySideCount` to SeatingChart.
 */
export function computeDisplaySideCount(
  layout: SeatingLayout,
  activeMemberCount: number,
  visitorCount: number,
): number {
  const totalNeeded = activeMemberCount + SEAT_BUFFER + visitorCount;
  return Math.ceil((totalNeeded - layout.ltSeats) / 2);
}
