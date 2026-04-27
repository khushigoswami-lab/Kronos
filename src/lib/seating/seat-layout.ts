import type { SeatingLayout, GridColumn, GridPosition } from "@/types/seating";

/**
 * Builds the ordered seat-number arrays for each column.
 *
 * BNI seat-numbering convention:
 *   Seats 1..ltSeats        → head table
 *   Inner-left              → even numbers from 4, ascending (4, 6, 8…)  row 0 = near head
 *   Inner-right             → odd  numbers from 5, ascending (5, 7, 9…)  row 0 = near head
 *   Outer-left              → even numbers continuing after inner-left,
 *                             ascending (e.g. 56…), but DISPLAYED with the
 *                             HIGH number near the head — so the returned
 *                             array is still ascending [low→high] and the
 *                             consumer reverses it for visual rendering.
 *   Outer-right             → odd numbers continuing after inner-right,
 *                             same ascending / reversed-for-display rule.
 *
 * "row 0" is always the seat NEAREST the head table in each column.
 */
export function buildColumnOrder(layout: SeatingLayout): {
  outerLeft: number[];
  innerLeft: number[];
  head: number[];
  innerRight: number[];
  outerRight: number[];
} {
  const { ltSeats, innerPerSide, outerPerSide } = layout;

  // Head table: 1, 2, … ltSeats
  const head: number[] = Array.from({ length: ltSeats }, (_, i) => i + 1);

  // Inner columns start after head seats.
  // First inner-left = ltSeats + 1 (even), first inner-right = ltSeats + 2 (odd)
  // Given ltSeats=3: innerLeft starts at 4, innerRight starts at 5.
  const innerLeftStart = ltSeats + 1;  // 4 when ltSeats=3  — LEFT: 4, 6, 8…
  const innerRightStart = ltSeats + 2; // 5 when ltSeats=3  — RIGHT: 5, 7, 9…

  // innerLeft: 4, 6, 8, … — ascending, row 0 = nearest head = lowest number
  const innerLeft: number[] = Array.from(
    { length: innerPerSide },
    (_, i) => innerLeftStart + i * 2,
  );

  // innerRight: 5, 7, 9, … — ascending, row 0 = nearest head = lowest number
  const innerRight: number[] = Array.from(
    { length: innerPerSide },
    (_, i) => innerRightStart + i * 2,
  );

  // Outer columns continue from where inner left off.
  // innerLeft last seat = innerLeftStart + 2*(innerPerSide-1)
  // outerLeft starts at the next even after that.
  const innerLeftLast = innerLeftStart + 2 * (innerPerSide - 1);
  const outerLeftStart = innerLeftLast + 2; // next even

  // innerRight last seat = innerRightStart + 2*(innerPerSide-1)
  // outerRight starts at the next odd after that.
  const innerRightLast = innerRightStart + 2 * (innerPerSide - 1);
  const outerRightStart = innerRightLast + 2; // next odd

  // Outer arrays are stored ascending [low … high].
  // The LOWEST number is farthest from the head; the HIGHEST is nearest.
  // For rendering, the consumer should reverse them so high-number seats appear
  // at the top (near head). seatToGridPosition accounts for this reversal so
  // that row 0 always means "nearest head".
  const outerLeft: number[] = Array.from(
    { length: outerPerSide },
    (_, i) => outerLeftStart + i * 2,
  );

  const outerRight: number[] = Array.from(
    { length: outerPerSide },
    (_, i) => outerRightStart + i * 2,
  );

  return { outerLeft, innerLeft, head, innerRight, outerRight };
}

/**
 * Maps a seat number to its grid position.
 *
 * row 0 = nearest the head table in that column.
 * For outer columns this means the highest seat number is row 0.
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

  // Seat not found in layout — return sentinel
  return { column: "head" as GridColumn, row: -1 };
}
