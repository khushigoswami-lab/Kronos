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

/**
 * Given the number of seats in an arm and the available row budget (max rows
 * that fit at scale=1 in the visible height), returns the sub-column layout.
 *
 * When seatsPerArm ≤ rowBudget no wrapping occurs — single column.
 * When wrapping is needed, the arm spills rightward into adjacent sub-columns,
 * converting a tall portrait U into a wide low horseshoe that fills 16:9.
 * Seat-number topology is unchanged; this is purely visual layout geometry.
 */
export function computeArmWrap(
  seatsPerArm: number,
  rowBudget: number,
): { rowsPerCol: number; numCols: number } {
  if (rowBudget <= 0 || seatsPerArm <= rowBudget) {
    return { rowsPerCol: seatsPerArm, numCols: 1 };
  }
  const numCols = Math.ceil(seatsPerArm / rowBudget);
  const rowsPerCol = Math.ceil(seatsPerArm / numCols);
  return { rowsPerCol, numCols };
}

/**
 * Determines if two seats are physically adjacent in the room according to the BNI seating geometry.
 *
 * Rules:
 * 1. Along the same column/arm: adjacent if row difference is 1.
 * 2. Head table: VP (2) is adjacent to President (1); President (1) is adjacent to ST (3).
 *    (VP and ST are not adjacent, President sits between them).
 * 3. Head table to arms:
 *    - VP (seat 2) connects to innerLeft row 0.
 *    - ST (seat 3) connects to innerRight row 0.
 * 4. Parallel columns on the same side (inner <-> middle <-> outer):
 *    Adjacent if their columns are side-by-side on the same wing and Math.abs(rowA - rowB) <= 1.
 * 5. Across the central room aisle: Left wing seats and Right wing seats are NEVER adjacent.
 */
export function arePhysicallyAdjacent(
  seatA: number,
  seatB: number,
  layout: SeatingLayout,
): boolean {
  if (seatA === seatB) return false;

  const posA = seatToGridPosition(seatA, layout);
  const posB = seatToGridPosition(seatB, layout);

  if (posA.row < 0 || posB.row < 0) {
    // If either seat is not in the layout, fallback to simple difference if numbers are small
    return Math.abs(seatA - seatB) === 1;
  }

  // Case 1: Both at the head table
  if (posA.column === "head" && posB.column === "head") {
    // Standard 3-seat BNI head table: 2 (VP) | 1 (President) | 3 (ST)
    if (layout.ltSeats === 3) {
      return (
        (seatA === 1 && (seatB === 2 || seatB === 3)) ||
        (seatB === 1 && (seatA === 2 || seatA === 3))
      );
    }
    return Math.abs(posA.row - posB.row) === 1;
  }

  // Case 2: One at head table, one in an arm
  if (posA.column === "head" || posB.column === "head") {
    const headSeat = posA.column === "head" ? seatA : seatB;
    const armPos = posA.column === "head" ? posB : posA;

    // VP (seat 2) sits next to innerLeft row 0 (nearest head)
    if (headSeat === 2 && armPos.column === "innerLeft" && armPos.row === 0) {
      return true;
    }
    // ST (seat 3) sits next to innerRight row 0 (nearest head)
    if (headSeat === 3 && armPos.column === "innerRight" && armPos.row === 0) {
      return true;
    }
    return false;
  }

  // Case 3: Across the central aisle (Left vs Right) -> NEVER adjacent
  const isLeftA = posA.column === "innerLeft" || posA.column === "middleLeft" || posA.column === "outerLeft";
  const isLeftB = posB.column === "innerLeft" || posB.column === "middleLeft" || posB.column === "outerLeft";
  if (isLeftA !== isLeftB) {
    return false;
  }

  // Case 4: Same column
  if (posA.column === posB.column) {
    return Math.abs(posA.row - posB.row) === 1;
  }

  // Case 5: Adjacent parallel columns on the same side
  const hasMiddle = layout.middlePerSide > 0;
  let colsAdjacent = false;

  if (isLeftA && isLeftB) {
    if (hasMiddle) {
      colsAdjacent =
        (posA.column === "innerLeft" && posB.column === "middleLeft") ||
        (posA.column === "middleLeft" && (posB.column === "innerLeft" || posB.column === "outerLeft")) ||
        (posA.column === "outerLeft" && posB.column === "middleLeft");
    } else {
      colsAdjacent =
        (posA.column === "innerLeft" && posB.column === "outerLeft") ||
        (posA.column === "outerLeft" && posB.column === "innerLeft");
    }
  } else {
    // Both on right side
    if (hasMiddle) {
      colsAdjacent =
        (posA.column === "innerRight" && posB.column === "middleRight") ||
        (posA.column === "middleRight" && (posB.column === "innerRight" || posB.column === "outerRight")) ||
        (posA.column === "outerRight" && posB.column === "middleRight");
    } else {
      colsAdjacent =
        (posA.column === "innerRight" && posB.column === "outerRight") ||
        (posA.column === "outerRight" && posB.column === "innerRight");
    }
  }

  if (colsAdjacent) {
    return Math.abs(posA.row - posB.row) <= 1;
  }

  return false;
}

