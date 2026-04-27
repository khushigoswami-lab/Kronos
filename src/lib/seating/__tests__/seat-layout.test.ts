import { describe, it, expect } from "vitest";
import { buildColumnOrder, seatToGridPosition, computeEffectiveLayout } from "../seat-layout";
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

    it("middleLeft has 3 seats starting at 17 (odd, continuing from outerLeft last=15)", () => {
      // outerLeft last = 15, next odd = 17
      expect(cols.middleLeft).toEqual([17, 19, 21]);
    });

    it("middleRight has 3 seats starting at 16 (even, continuing from outerRight last=14)", () => {
      // outerRight last = 14, next even = 16
      expect(cols.middleRight).toEqual([16, 18, 20]);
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

    it("middleLeft has 10 seats starting at 111 (odd, continuing from outerLeft last=109)", () => {
      expect(cols.middleLeft).toHaveLength(10);
      expect(cols.middleLeft[0]).toBe(111);
      // last: 111 + 2*9 = 129
      expect(cols.middleLeft[9]).toBe(129);
    });

    it("middleRight has 10 seats starting at 110 (even, continuing from outerRight last=108)", () => {
      expect(cols.middleRight).toHaveLength(10);
      expect(cols.middleRight[0]).toBe(110);
      // last: 110 + 2*9 = 128
      expect(cols.middleRight[9]).toBe(128);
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
    it("seat 21 → middleLeft, row 0 (nearest head, highest odd in middle)", () => {
      // middleLeft = [17, 19, 21]; highest=21 is nearest head → row 0
      expect(seatToGridPosition(21, SMALL_WITH_MIDDLE)).toEqual({ column: "middleLeft", row: 0 });
    });

    it("seat 17 → middleLeft, row 2 (farthest from head)", () => {
      expect(seatToGridPosition(17, SMALL_WITH_MIDDLE)).toEqual({ column: "middleLeft", row: 2 });
    });

    it("seat 20 → middleRight, row 0 (nearest head, highest even in middle)", () => {
      // middleRight = [16, 18, 20]; highest=20 is nearest head → row 0
      expect(seatToGridPosition(20, SMALL_WITH_MIDDLE)).toEqual({ column: "middleRight", row: 0 });
    });

    it("seat 16 → middleRight, row 2 (farthest from head)", () => {
      expect(seatToGridPosition(16, SMALL_WITH_MIDDLE)).toEqual({ column: "middleRight", row: 2 });
    });

    it("outer seats are still correctly resolved when middle ring exists", () => {
      // outerLeft = [11, 13, 15]; seat 15 still nearest head
      expect(seatToGridPosition(15, SMALL_WITH_MIDDLE)).toEqual({ column: "outerLeft", row: 0 });
      expect(seatToGridPosition(11, SMALL_WITH_MIDDLE)).toEqual({ column: "outerLeft", row: 2 });
    });
  });

  describe("PROD layout with middle ring", () => {
    it("seat 129 → middleLeft, row 0 (nearest head, highest odd)", () => {
      expect(seatToGridPosition(129, PROD_WITH_MIDDLE)).toEqual({ column: "middleLeft", row: 0 });
    });

    it("seat 111 → middleLeft, row 9 (farthest from head)", () => {
      expect(seatToGridPosition(111, PROD_WITH_MIDDLE)).toEqual({ column: "middleLeft", row: 9 });
    });

    it("seat 128 → middleRight, row 0 (nearest head, highest even)", () => {
      expect(seatToGridPosition(128, PROD_WITH_MIDDLE)).toEqual({ column: "middleRight", row: 0 });
    });

    it("seat 110 → middleRight, row 9 (farthest from head)", () => {
      expect(seatToGridPosition(110, PROD_WITH_MIDDLE)).toEqual({ column: "middleRight", row: 9 });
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
  it("85 active + 10 buffer + 0 visitors = 95 seats: trims outer, no middle", () => {
    // needed=95, ltSeats=3, sideNeeded=46
    // inner=min(46,26)=26, outerNeeded=20, outer=min(20,27)=20, middle=0
    const eff = computeEffectiveLayout(MAX_LAYOUT, 85, 0);
    expect(eff.ltSeats).toBe(3);
    expect(eff.innerPerSide).toBe(26);
    expect(eff.outerPerSide).toBe(20);
    expect(eff.middlePerSide).toBe(0);
  });

  it("total is exactly ltSeats + inner*2 + outer*2 for the 85-member case", () => {
    const eff = computeEffectiveLayout(MAX_LAYOUT, 85, 0);
    const total = eff.ltSeats + eff.innerPerSide * 2 + eff.outerPerSide * 2 + eff.middlePerSide * 2;
    expect(total).toBeGreaterThanOrEqual(95);
    // Should be the smallest multiple that covers 95 — may round up by ≤1 seat per side
    expect(total).toBeLessThanOrEqual(97);
  });

  it("visitors add to the needed count: 85 active + 5 visitors = 100 total", () => {
    // needed=100, sideNeeded=ceil((100-3)/2)=49
    // inner=26, outerNeeded=23, outer=min(23,27)=23, middle=0
    const eff = computeEffectiveLayout(MAX_LAYOUT, 85, 5);
    expect(eff.innerPerSide).toBe(26);
    expect(eff.outerPerSide).toBe(23);
    expect(eff.middlePerSide).toBe(0);
  });

  it("fills middle ring when inner+outer capacity is exhausted", () => {
    // 200 active + 10 buffer = 210 needed, sideNeeded=ceil(207/2)=104
    // inner=26, outer=27, middle=min(104-53, 10)=10 → total=3+26*2+27*2+10*2=129
    const eff = computeEffectiveLayout(MAX_LAYOUT, 200, 0);
    expect(eff.innerPerSide).toBe(26);
    expect(eff.outerPerSide).toBe(27);
    expect(eff.middlePerSide).toBe(10); // capped at max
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
