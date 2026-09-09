import { describe, it, expect } from "vitest";
import { buildColumnOrder, seatToGridPosition, computeEffectiveLayout, computeArmWrap, arePhysicallyAdjacent } from "../seat-layout";
import type { SeatingLayout } from "@/types/seating";

// Small 3x3 layout for predictable math
const SMALL: SeatingLayout = {
  ltSeats: 3,
  innerPerSide: 3,
  outerPerSide: 3,
  middlePerSide: 0,
};

// Production-scale layout matching real Kronos data (inner=26, outer=27)
const PROD: SeatingLayout = {
  ltSeats: 3,
  innerPerSide: 26,
  outerPerSide: 27,
  middlePerSide: 0,
};

// Small layout with a 3-seat middle ring
const SMALL_WITH_MIDDLE: SeatingLayout = {
  ltSeats: 3,
  innerPerSide: 3,
  outerPerSide: 3,
  middlePerSide: 3,
};

// Prod-scale layout with middle ring (10 per side)
const PROD_WITH_MIDDLE: SeatingLayout = {
  ltSeats: 3,
  innerPerSide: 26,
  outerPerSide: 27,
  middlePerSide: 10,
};

describe("buildColumnOrder", () => {
  describe("SMALL layout (inner=3, outer=3)", () => {
    const cols = buildColumnOrder(SMALL);

    it("head = [1, 2, 3]", () => {
      expect(cols.head).toEqual([1, 2, 3]);
    });

    it("innerLeft = [5, 7, 9] — odd, ascending away from head, seat 5 nearest (LEFT side)", () => {
      expect(cols.innerLeft).toEqual([5, 7, 9]);
    });

    it("innerRight = [4, 6, 8] — even, ascending away from head, seat 4 nearest (RIGHT side)", () => {
      expect(cols.innerRight).toEqual([4, 6, 8]);
    });

    it("outerLeft continues from inner odd numbers — starts at 11", () => {
      // innerLeft last = 9 (odd), next odd = 11
      // outer has 3 seats: 11, 13, 15 (highest=15 is nearest head)
      expect(cols.outerLeft).toEqual([11, 13, 15]);
    });

    it("outerRight continues from inner even numbers — starts at 10", () => {
      // innerRight last = 8 (even), next even = 10
      // outer has 3 seats: 10, 12, 14 (highest=14 is nearest head)
      expect(cols.outerRight).toEqual([10, 12, 14]);
    });

    it("total seat count matches layout: 3 + 3*2 + 3*2 = 15", () => {
      const total =
        cols.head.length +
        cols.innerLeft.length +
        cols.innerRight.length +
        cols.outerLeft.length +
        cols.outerRight.length;
      expect(total).toBe(15);
    });
  });

  describe("PROD layout (inner=26, outer=27)", () => {
    const cols = buildColumnOrder(PROD);

    it("innerLeft has 26 seats starting at 5 (odd)", () => {
      expect(cols.innerLeft).toHaveLength(26);
      expect(cols.innerLeft[0]).toBe(5);
      // last seat: 5 + 2*(26-1) = 5 + 50 = 55
      expect(cols.innerLeft[25]).toBe(55);
    });

    it("innerRight has 26 seats starting at 4 (even)", () => {
      expect(cols.innerRight).toHaveLength(26);
      expect(cols.innerRight[0]).toBe(4);
      // last seat: 4 + 2*(26-1) = 4 + 50 = 54
      expect(cols.innerRight[25]).toBe(54);
    });

    it("outerLeft has 27 seats starting at 57 (odd, continuing from 55)", () => {
      expect(cols.outerLeft).toHaveLength(27);
      // inner-left last = 55, outer starts at 57
      expect(cols.outerLeft[0]).toBe(57);
      // last: 57 + 2*(27-1) = 57 + 52 = 109
      expect(cols.outerLeft[26]).toBe(109);
    });

    it("outerRight has 27 seats starting at 56 (even, continuing from 54)", () => {
      expect(cols.outerRight).toHaveLength(27);
      expect(cols.outerRight[0]).toBe(56);
      // last: 56 + 2*(27-1) = 56 + 52 = 108
      expect(cols.outerRight[26]).toBe(108);
    });

    it("no duplicate seat numbers across all columns", () => {
      const all = [
        ...cols.head,
        ...cols.innerLeft,
        ...cols.innerRight,
        ...cols.outerLeft,
        ...cols.outerRight,
      ];
      const unique = new Set(all);
      expect(unique.size).toBe(all.length);
    });
  });

  describe("SMALL layout with middle ring (inner=3, outer=3, middle=3)", () => {
    const cols = buildColumnOrder(SMALL_WITH_MIDDLE);

    it("middleLeft has 3 seats starting at 11 (odd, between innerLeft=9 and outerLeft)", () => {
      // innerLeft last = 9, next odd = 11
      expect(cols.middleLeft).toEqual([11, 13, 15]);
    });

    it("middleRight has 3 seats starting at 10 (even, between innerRight=8 and outerRight)", () => {
      // innerRight last = 8, next even = 10
      expect(cols.middleRight).toEqual([10, 12, 14]);
    });

    it("outerLeft now starts at 17 (after middle ring) instead of 11", () => {
      // middleLeft last = 15, next odd = 17
      expect(cols.outerLeft).toEqual([17, 19, 21]);
    });

    it("outerRight now starts at 16 (after middle ring) instead of 10", () => {
      // middleRight last = 14, next even = 16
      expect(cols.outerRight).toEqual([16, 18, 20]);
    });

    it("total seat count = 3 + 3*2 + 3*2 + 3*2 = 21", () => {
      const total =
        cols.head.length +
        cols.innerLeft.length +
        cols.innerRight.length +
        cols.outerLeft.length +
        cols.outerRight.length +
        cols.middleLeft.length +
        cols.middleRight.length;
      expect(total).toBe(21);
    });

    it("no duplicate seat numbers across all 7 columns", () => {
      const all = [
        ...cols.head, ...cols.innerLeft, ...cols.innerRight,
        ...cols.outerLeft, ...cols.outerRight,
        ...cols.middleLeft, ...cols.middleRight,
      ];
      expect(new Set(all).size).toBe(all.length);
    });
  });

  describe("PROD layout with middle ring (inner=26, outer=27, middle=10)", () => {
    const cols = buildColumnOrder(PROD_WITH_MIDDLE);

    it("middleLeft has 10 seats starting at 57 (odd, between innerLeft=55 and outerLeft)", () => {
      expect(cols.middleLeft).toHaveLength(10);
      expect(cols.middleLeft[0]).toBe(57);
      // last: 57 + 2*9 = 75
      expect(cols.middleLeft[9]).toBe(75);
    });

    it("middleRight has 10 seats starting at 56 (even, between innerRight=54 and outerRight)", () => {
      expect(cols.middleRight).toHaveLength(10);
      expect(cols.middleRight[0]).toBe(56);
      // last: 56 + 2*9 = 74
      expect(cols.middleRight[9]).toBe(74);
    });

    it("outerLeft has 27 seats starting at 77 (continues after middleLeft last=75)", () => {
      expect(cols.outerLeft).toHaveLength(27);
      expect(cols.outerLeft[0]).toBe(77);
      // last: 77 + 2*26 = 129
      expect(cols.outerLeft[26]).toBe(129);
    });

    it("outerRight has 27 seats starting at 76 (continues after middleRight last=74)", () => {
      expect(cols.outerRight).toHaveLength(27);
      expect(cols.outerRight[0]).toBe(76);
      // last: 76 + 2*26 = 128
      expect(cols.outerRight[26]).toBe(128);
    });
  });

  describe("middlePerSide=0 produces empty middle arrays", () => {
    it("SMALL layout has empty middleLeft and middleRight", () => {
      const cols = buildColumnOrder(SMALL);
      expect(cols.middleLeft).toEqual([]);
      expect(cols.middleRight).toEqual([]);
    });
  });
});

describe("seatToGridPosition", () => {
  describe("SMALL layout", () => {
    it("seat 1 → head, row 0", () => {
      expect(seatToGridPosition(1, SMALL)).toEqual({ column: "head", row: 0 });
    });

    it("seat 2 → head, row 1", () => {
      expect(seatToGridPosition(2, SMALL)).toEqual({ column: "head", row: 1 });
    });

    it("seat 3 → head, row 2", () => {
      expect(seatToGridPosition(3, SMALL)).toEqual({ column: "head", row: 2 });
    });

    it("seat 5 → innerLeft, row 0 (nearest head, LEFT side)", () => {
      expect(seatToGridPosition(5, SMALL)).toEqual({ column: "innerLeft", row: 0 });
    });

    it("seat 9 → innerLeft, row 2 (farthest from head)", () => {
      expect(seatToGridPosition(9, SMALL)).toEqual({ column: "innerLeft", row: 2 });
    });

    it("seat 4 → innerRight, row 0 (nearest head, RIGHT side)", () => {
      expect(seatToGridPosition(4, SMALL)).toEqual({ column: "innerRight", row: 0 });
    });

    it("seat 8 → innerRight, row 2 (farthest from head)", () => {
      expect(seatToGridPosition(8, SMALL)).toEqual({ column: "innerRight", row: 2 });
    });

    it("outerLeft seat 15 → outerLeft, row 0 (nearest head, highest num)", () => {
      // outerLeft = [11, 13, 15]; highest (15) is nearest head → row 0
      expect(seatToGridPosition(15, SMALL)).toEqual({ column: "outerLeft", row: 0 });
    });

    it("outerLeft seat 11 → outerLeft, row 2 (farthest from head)", () => {
      expect(seatToGridPosition(11, SMALL)).toEqual({ column: "outerLeft", row: 2 });
    });

    it("outerRight seat 14 → outerRight, row 0 (nearest head, highest num)", () => {
      // outerRight = [10, 12, 14]; highest (14) is nearest head → row 0
      expect(seatToGridPosition(14, SMALL)).toEqual({ column: "outerRight", row: 0 });
    });

    it("outerRight seat 10 → outerRight, row 2 (farthest from head)", () => {
      expect(seatToGridPosition(10, SMALL)).toEqual({ column: "outerRight", row: 2 });
    });
  });

  describe("PROD layout", () => {
    it("seat 55 → innerLeft, row 25 (farthest from head)", () => {
      expect(seatToGridPosition(55, PROD)).toEqual({ column: "innerLeft", row: 25 });
    });

    it("seat 54 → innerRight, row 25 (farthest from head)", () => {
      expect(seatToGridPosition(54, PROD)).toEqual({ column: "innerRight", row: 25 });
    });

    it("seat 109 → outerLeft, row 0 (nearest head, highest odd)", () => {
      expect(seatToGridPosition(109, PROD)).toEqual({ column: "outerLeft", row: 0 });
    });

    it("seat 57 → outerLeft, row 26 (farthest from head)", () => {
      expect(seatToGridPosition(57, PROD)).toEqual({ column: "outerLeft", row: 26 });
    });

    it("seat 108 → outerRight, row 0 (nearest head, highest even)", () => {
      expect(seatToGridPosition(108, PROD)).toEqual({ column: "outerRight", row: 0 });
    });

    it("seat 56 → outerRight, row 26 (farthest from head)", () => {
      expect(seatToGridPosition(56, PROD)).toEqual({ column: "outerRight", row: 26 });
    });
  });

  describe("SMALL layout with middle ring", () => {
    // After fix: middleLeft=[11,13,15], outerLeft=[17,19,21],
    //           middleRight=[10,12,14], outerRight=[16,18,20]
    it("seat 15 → middleLeft, row 0 (nearest head, highest odd in middle)", () => {
      expect(seatToGridPosition(15, SMALL_WITH_MIDDLE)).toEqual({ column: "middleLeft", row: 0 });
    });

    it("seat 11 → middleLeft, row 2 (farthest from head in middle)", () => {
      expect(seatToGridPosition(11, SMALL_WITH_MIDDLE)).toEqual({ column: "middleLeft", row: 2 });
    });

    it("seat 14 → middleRight, row 0 (nearest head, highest even in middle)", () => {
      expect(seatToGridPosition(14, SMALL_WITH_MIDDLE)).toEqual({ column: "middleRight", row: 0 });
    });

    it("seat 10 → middleRight, row 2 (farthest from head in middle)", () => {
      expect(seatToGridPosition(10, SMALL_WITH_MIDDLE)).toEqual({ column: "middleRight", row: 2 });
    });

    it("outer seats now start after middle: seat 21 → outerLeft row 0, seat 17 → row 2", () => {
      expect(seatToGridPosition(21, SMALL_WITH_MIDDLE)).toEqual({ column: "outerLeft", row: 0 });
      expect(seatToGridPosition(17, SMALL_WITH_MIDDLE)).toEqual({ column: "outerLeft", row: 2 });
    });
  });

  describe("PROD layout with middle ring", () => {
    // After fix: middleLeft starts at 57 (post inner=55), outerLeft starts at 77 (post middle=75)
    it("seat 75 → middleLeft, row 0 (nearest head, highest odd in middle)", () => {
      expect(seatToGridPosition(75, PROD_WITH_MIDDLE)).toEqual({ column: "middleLeft", row: 0 });
    });

    it("seat 57 → middleLeft, row 9 (farthest from head in middle)", () => {
      expect(seatToGridPosition(57, PROD_WITH_MIDDLE)).toEqual({ column: "middleLeft", row: 9 });
    });

    it("seat 74 → middleRight, row 0 (nearest head, highest even in middle)", () => {
      expect(seatToGridPosition(74, PROD_WITH_MIDDLE)).toEqual({ column: "middleRight", row: 0 });
    });

    it("seat 56 → middleRight, row 9 (farthest from head in middle)", () => {
      expect(seatToGridPosition(56, PROD_WITH_MIDDLE)).toEqual({ column: "middleRight", row: 9 });
    });

    it("outer ring now numbered after middle: seat 129 → outerLeft row 0", () => {
      expect(seatToGridPosition(129, PROD_WITH_MIDDLE)).toEqual({ column: "outerLeft", row: 0 });
    });

    it("outer ring farthest: seat 77 → outerLeft row 26 (27-row outer)", () => {
      expect(seatToGridPosition(77, PROD_WITH_MIDDLE)).toEqual({ column: "outerLeft", row: 26 });
    });
  });
});

// Max capacity layout matching Kronos production defaults
const MAX_LAYOUT: SeatingLayout = {
  ltSeats: 3,
  innerPerSide: 26,
  outerPerSide: 27,
  middlePerSide: 10,
};

describe("computeEffectiveLayout", () => {
  it("85 active + 10 buffer + 0 visitors = 95 seats: fills inner+middle, partial outer", () => {
    // needed=95, ltSeats=3, sideNeeded=46
    // inner=min(46,26)=26 → remaining 20
    // middle=min(20,10)=10 → remaining 10
    // outer=min(10,27)=10
    const eff = computeEffectiveLayout(MAX_LAYOUT, 85, 0);
    expect(eff.ltSeats).toBe(3);
    expect(eff.innerPerSide).toBe(26);
    expect(eff.middlePerSide).toBe(10);
    expect(eff.outerPerSide).toBe(10);
  });

  it("total is at least the needed count for the 85-member case", () => {
    const eff = computeEffectiveLayout(MAX_LAYOUT, 85, 0);
    const total = eff.ltSeats + eff.innerPerSide * 2 + eff.outerPerSide * 2 + eff.middlePerSide * 2;
    expect(total).toBeGreaterThanOrEqual(95);
    // Smallest multiple covering 95 — may round up by ≤1 seat per side
    expect(total).toBeLessThanOrEqual(97);
  });

  it("visitors add to the needed count: 85 active + 5 visitors = 100 total", () => {
    // needed=100, sideNeeded=ceil((100-3)/2)=49
    // inner=26 → remaining 23, middle=min(23,10)=10 → remaining 13, outer=min(13,27)=13
    const eff = computeEffectiveLayout(MAX_LAYOUT, 85, 5);
    expect(eff.innerPerSide).toBe(26);
    expect(eff.middlePerSide).toBe(10);
    expect(eff.outerPerSide).toBe(13);
  });

  it("fills outer ring last when inner+middle capacity is exhausted", () => {
    // 200 active + 10 buffer = 210 needed, sideNeeded=ceil(207/2)=104
    // inner=26 → remaining 78, middle=min(78,10)=10 → remaining 68, outer=min(68,27)=27
    const eff = computeEffectiveLayout(MAX_LAYOUT, 200, 0);
    expect(eff.innerPerSide).toBe(26);
    expect(eff.middlePerSide).toBe(10);
    expect(eff.outerPerSide).toBe(27); // capped at max
  });

  it("caps each ring at its stored max — never exceeds capacity", () => {
    const eff = computeEffectiveLayout(MAX_LAYOUT, 500, 20);
    expect(eff.innerPerSide).toBeLessThanOrEqual(MAX_LAYOUT.innerPerSide);
    expect(eff.outerPerSide).toBeLessThanOrEqual(MAX_LAYOUT.outerPerSide);
    expect(eff.middlePerSide).toBeLessThanOrEqual(MAX_LAYOUT.middlePerSide);
  });

  it("zero members + zero visitors yields minimum meaningful layout (1 seat per ring side)", () => {
    // needed=10 (0+10+0), sideNeeded=ceil(7/2)=4
    // inner=min(4,26)=4, outer=0, middle=0
    const eff = computeEffectiveLayout(MAX_LAYOUT, 0, 0);
    expect(eff.innerPerSide).toBeGreaterThanOrEqual(1);
    expect(eff.outerPerSide).toBe(0);
    expect(eff.middlePerSide).toBe(0);
  });

  it("does not modify ltSeats", () => {
    const eff = computeEffectiveLayout(MAX_LAYOUT, 50, 3);
    expect(eff.ltSeats).toBe(MAX_LAYOUT.ltSeats);
  });
});

describe("computeArmWrap", () => {
  it("no wrap when seatsPerArm ≤ rowBudget — single column, all seats", () => {
    expect(computeArmWrap(10, 10)).toEqual({ rowsPerCol: 10, numCols: 1 });
    expect(computeArmWrap(5, 10)).toEqual({ rowsPerCol: 5, numCols: 1 });
    expect(computeArmWrap(1, 10)).toEqual({ rowsPerCol: 1, numCols: 1 });
  });

  it("no wrap when seatsPerArm = 0 — returns single column with 0 rows", () => {
    expect(computeArmWrap(0, 10)).toEqual({ rowsPerCol: 0, numCols: 1 });
  });

  it("wraps to 2 columns when arm is exactly 2x the budget", () => {
    // 20 seats, budget 10 → 2 cols of 10
    expect(computeArmWrap(20, 10)).toEqual({ rowsPerCol: 10, numCols: 2 });
  });

  it("wraps to 2 columns when arm slightly exceeds budget", () => {
    // 27 seats, budget 20 → ceil(27/20)=2 cols, ceil(27/2)=14 rows each
    expect(computeArmWrap(27, 20)).toEqual({ rowsPerCol: 14, numCols: 2 });
  });

  it("wraps to 3 columns for a very tall arm", () => {
    // 30 seats, budget 12 → ceil(30/12)=3 cols, ceil(30/3)=10 rows each
    expect(computeArmWrap(30, 12)).toEqual({ rowsPerCol: 10, numCols: 3 });
  });

  it("rowsPerCol × numCols is always ≥ seatsPerArm (no seats lost)", () => {
    for (const [seats, budget] of [[27, 14], [26, 20], [50, 15], [7, 3]]) {
      const { rowsPerCol, numCols } = computeArmWrap(seats, budget);
      expect(rowsPerCol * numCols).toBeGreaterThanOrEqual(seats);
    }
  });

  it("rowsPerCol is always ≤ rowBudget when wrapping occurs", () => {
    const { rowsPerCol } = computeArmWrap(27, 14);
    expect(rowsPerCol).toBeLessThanOrEqual(14);
  });

  it("edge case: rowBudget=0 → single column (guard against division by zero)", () => {
    expect(computeArmWrap(10, 0)).toEqual({ rowsPerCol: 10, numCols: 1 });
  });

  it("Kronos outer arm (27 seats) with generous budget (40 rows) → no wrap", () => {
    expect(computeArmWrap(27, 40)).toEqual({ rowsPerCol: 27, numCols: 1 });
  });

  it("Kronos outer arm (27 seats) with tight budget (10 rows) → 3 cols of 9", () => {
    // ceil(27/10)=3 cols, ceil(27/3)=9 rows
    expect(computeArmWrap(27, 10)).toEqual({ rowsPerCol: 9, numCols: 3 });
  });
});

describe("arePhysicallyAdjacent", () => {
  it("returns false if comparing the exact same seat to itself", () => {
    expect(arePhysicallyAdjacent(5, 5, SMALL)).toBe(false);
  });

  describe("Head table (President, VP, ST)", () => {
    it("VP (2) and President (1) are physically adjacent", () => {
      expect(arePhysicallyAdjacent(2, 1, SMALL)).toBe(true);
      expect(arePhysicallyAdjacent(1, 2, SMALL)).toBe(true);
    });

    it("President (1) and ST (3) are physically adjacent", () => {
      expect(arePhysicallyAdjacent(1, 3, SMALL)).toBe(true);
      expect(arePhysicallyAdjacent(3, 1, SMALL)).toBe(true);
    });

    it("VP (2) and ST (3) are separated by President (1) and NOT adjacent", () => {
      expect(arePhysicallyAdjacent(2, 3, SMALL)).toBe(false);
      expect(arePhysicallyAdjacent(3, 2, SMALL)).toBe(false);
    });
  });

  describe("Head table to arm transitions", () => {
    it("VP (2) is physically adjacent to nearest innerLeft row 0 (seat 5)", () => {
      expect(arePhysicallyAdjacent(2, 5, SMALL)).toBe(true);
      expect(arePhysicallyAdjacent(5, 2, SMALL)).toBe(true);
    });

    it("ST (3) is physically adjacent to nearest innerRight row 0 (seat 4)", () => {
      expect(arePhysicallyAdjacent(3, 4, SMALL)).toBe(true);
      expect(arePhysicallyAdjacent(4, 3, SMALL)).toBe(true);
    });

    it("President (1) is centered and not directly adjacent to arm seats", () => {
      expect(arePhysicallyAdjacent(1, 5, SMALL)).toBe(false);
      expect(arePhysicallyAdjacent(1, 4, SMALL)).toBe(false);
    });
  });

  describe("Same arm adjacency", () => {
    it("consecutive seats on the same arm are adjacent (5 and 7)", () => {
      expect(arePhysicallyAdjacent(5, 7, SMALL)).toBe(true);
      expect(arePhysicallyAdjacent(7, 5, SMALL)).toBe(true);
    });

    it("seats separated by 2 rows on the same arm are NOT adjacent (5 and 9)", () => {
      expect(arePhysicallyAdjacent(5, 9, SMALL)).toBe(false);
      expect(arePhysicallyAdjacent(9, 5, SMALL)).toBe(false);
    });
  });

  describe("Across-the-aisle non-adjacency (the linear |A-B|===1 fallacy)", () => {
    it("seat 4 and seat 5 have numeric diff 1 but are on opposite arms separated by center aisle", () => {
      expect(arePhysicallyAdjacent(4, 5, SMALL)).toBe(false);
      expect(arePhysicallyAdjacent(5, 4, SMALL)).toBe(false);
    });

    it("opposite arm seats are never adjacent", () => {
      expect(arePhysicallyAdjacent(6, 7, SMALL)).toBe(false);
      expect(arePhysicallyAdjacent(8, 9, SMALL)).toBe(false);
    });
  });

  describe("Parallel rings on the same side", () => {
    it("adjacent rows in parallel rings (innerLeft row 0 vs outerLeft row 0) are adjacent", () => {
      // In SMALL: innerLeft row 0 is 5, outerLeft row 0 (nearest head) is 15
      expect(arePhysicallyAdjacent(5, 15, SMALL)).toBe(true);
      expect(arePhysicallyAdjacent(15, 5, SMALL)).toBe(true);
    });

    it("far rows across parallel rings are not adjacent (innerLeft row 2 vs outerLeft row 0)", () => {
      // innerLeft row 2 is 9, outerLeft row 0 is 15
      expect(arePhysicallyAdjacent(9, 15, SMALL)).toBe(false);
    });
  });
});


