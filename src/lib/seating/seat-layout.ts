import type { SeatingLayout, GridColumn, GridPosition } from "@/types/seating";

/**
 * Builds the ordered seat-number arrays for each column.
 *
 * BNI seat-numbering convention (from reference layout, audience's perspective):
 * Seats are numbered by PROXIMITY to the head table — low numbers are nearest,
 * high numbers are farthest. So the ring order in seat-number space is:
 *   head → inner → middle → outer
 *
 *   Seats 1..ltSeats        → head table (1=President centre, 2=VP left, 3=ST right)
 *   Inner-LEFT              → odd  numbers from 5, ascending (5, 7, 9…)  row 0 = near head
 *   Inner-RIGHT             → even numbers from 4, ascending (4, 6, 8…)  row 0 = near head
 *   Middle-LEFT (optional)  → odd  numbers continuing after inner-left
 *   Middle-RIGHT (optional) → even numbers continuing after inner-right
 *   Outer-LEFT              → odd  numbers continuing after middle-left (or after
 *                             inner-left if no middle ring). stored ascending [low→high];
 *                             HIGH number is nearest head.
 *   Outer-RIGHT             → even numbers continuing after middle-right
 *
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

  // Middle columns continue from where inner left off (empty when middlePerSide=0).
  const innerLeftLast = innerLeftStart + 2 * (innerPerSide - 1);
  const innerRightLast = innerRightStart + 2 * (innerPerSide - 1);

  const middleLeftStart = innerLeftLast + 2;   // next odd after innerLeft
  const middleRightStart = innerRightLast + 2; // next even after innerRight

  const middleLeft: number[] = middlePerSide > 0
    ? Array.from({ length: middlePerSide }, (_, i) => middleLeftStart + i * 2)
    : [];

  const middleRight: number[] = middlePerSide > 0
    ? Array.from({ length: middlePerSide }, (_, i) => middleRightStart + i * 2)
    : [];

  // Outer columns continue from where middle left off (or inner if no middle ring).
  const lastBeforeOuterLeft = middlePerSide > 0
    ? middleLeftStart + 2 * (middlePerSide - 1)
    : innerLeftLast;
  const lastBeforeOuterRight = middlePerSide > 0
    ? middleRightStart + 2 * (middlePerSide - 1)
    : innerRightLast;

  const outerLeftStart = lastBeforeOuterLeft + 2;   // next odd
  const outerRightStart = lastBeforeOuterRight + 2; // next even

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

/**
 * Derives ring sizes from a simple member count + column count.
 *
 * columnCount must be 2, 4, or 6 (always even — left/right pairs).
 * colsPerSide maps to: 2→1 ring, 4→2 rings (inner+outer), 6→3 rings.
 * Total regular seats produced ≈ memberCount (within 1 per side due to ceiling).
 */
export function deriveRingLayout(
  memberCount: number,
  columnCount: number,
  ltSeats: number = 3,
): SeatingLayout {
  const colsPerSide = Math.max(1, Math.min(3, Math.round(columnCount / 2)));
  const seatsPerSide = Math.ceil(memberCount / 2);

  let innerPerSide: number, middlePerSide: number, outerPerSide: number;

  if (colsPerSide === 1) {
    innerPerSide = seatsPerSide;
    middlePerSide = 0;
    outerPerSide = 0;
  } else if (colsPerSide === 2) {
    innerPerSide = Math.ceil(seatsPerSide / 2);
    middlePerSide = 0;
    outerPerSide = seatsPerSide - innerPerSide;
  } else {
    innerPerSide = Math.ceil(seatsPerSide / 3);
    const rest = seatsPerSide - innerPerSide;
    middlePerSide = Math.ceil(rest / 2);
    outerPerSide = rest - middlePerSide;
  }

  return { ltSeats, innerPerSide, middlePerSide, outerPerSide };
}

const SEAT_BUFFER = 10;

/**
 * Computes the effective SeatingLayout to display, trimming rings from outermost
 * inward so the chart shows only as many seats as needed.
 *
 * totalNeeded = activeMemberCount + SEAT_BUFFER + visitorCount
 * Rings are filled inner → middle → outer (matching physical proximity to head).
 * Each ring is capped at its value in maxLayout.
 */
export function computeEffectiveLayout(
  maxLayout: SeatingLayout,
  activeMemberCount: number,
  visitorCount: number,
): SeatingLayout {
  const totalNeeded = activeMemberCount + SEAT_BUFFER + visitorCount;
  const sideNeeded = Math.ceil((totalNeeded - maxLayout.ltSeats) / 2);

  const innerPerSide = Math.min(sideNeeded, maxLayout.innerPerSide);
  const remainingAfterInner = Math.max(0, sideNeeded - innerPerSide);
  const middlePerSide = Math.min(remainingAfterInner, maxLayout.middlePerSide);
  const remainingAfterMiddle = Math.max(0, remainingAfterInner - middlePerSide);
  const outerPerSide = Math.min(remainingAfterMiddle, maxLayout.outerPerSide);

  return { ltSeats: maxLayout.ltSeats, innerPerSide, outerPerSide, middlePerSide };
}
