import { describe, it, expect } from "vitest";
import { buildColumnOrder, seatToGridPosition } from "../seat-layout";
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

describe("buildColumnOrder", () => {
  describe("SMALL layout (inner=3, outer=3)", () => {
    const cols = buildColumnOrder(SMALL);

    it("head = [1, 2, 3]", () => {
      expect(cols.head).toEqual([1, 2, 3]);
    });

    it("innerLeft = [5, 7, 9] — odd, ascending away from head", () => {
      // seat 5 = nearest head (row 0), seat 9 = farthest (row 2)
      expect(cols.innerLeft).toEqual([5, 7, 9]);
    });

    it("innerRight = [4, 6, 8] — even, ascending away from head", () => {
      expect(cols.innerRight).toEqual([4, 6, 8]);
    });

    it("outerLeft continues from inner odd numbers — starts at 4+2*3+1=11", () => {
      // inner odd last = 9, next odd = 11
      // outer has 3 seats: 11, 13, 15
      // displayed REVERSED so high numbers near head:
      // rendered order: [11, 13, 15] stored ascending (far→head = 15 is near head)
      expect(cols.outerLeft).toEqual([11, 13, 15]);
    });

    it("outerRight continues from inner even numbers — starts at 4+2*3=10", () => {
      // inner even last = 8, next even = 10
      // outer has 3 seats: 10, 12, 14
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
      // inner last odd = 55, outer starts at 57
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

    it("seat 5 → innerLeft, row 0 (nearest head)", () => {
      expect(seatToGridPosition(5, SMALL)).toEqual({ column: "innerLeft", row: 0 });
    });

    it("seat 9 → innerLeft, row 2 (farthest from head)", () => {
      expect(seatToGridPosition(9, SMALL)).toEqual({ column: "innerLeft", row: 2 });
    });

    it("seat 4 → innerRight, row 0 (nearest head)", () => {
      expect(seatToGridPosition(4, SMALL)).toEqual({ column: "innerRight", row: 0 });
    });

    it("seat 8 → innerRight, row 2 (farthest from head)", () => {
      expect(seatToGridPosition(8, SMALL)).toEqual({ column: "innerRight", row: 2 });
    });

    it("outerLeft seat 15 → outerLeft, row 0 (nearest head, highest num)", () => {
      // outerLeft = [11, 13, 15], rendered far→near = index 0 is far (11), index 2 is near (15)
      // BUT row 0 = near head = the element rendered first in the visual column.
      // The DISPLAY order for outer columns is REVERSED: highest num near head.
      // So row 0 = the seat NEAREST HEAD = the seat with the HIGHEST number.
      // outerLeft[2] = 15 → row 0
      expect(seatToGridPosition(15, SMALL)).toEqual({ column: "outerLeft", row: 0 });
    });

    it("outerLeft seat 11 → outerLeft, row 2 (farthest from head)", () => {
      expect(seatToGridPosition(11, SMALL)).toEqual({ column: "outerLeft", row: 2 });
    });

    it("outerRight seat 14 → outerRight, row 0 (nearest head, highest num)", () => {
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

    it("seat 109 → outerLeft, row 0 (nearest head)", () => {
      expect(seatToGridPosition(109, PROD)).toEqual({ column: "outerLeft", row: 0 });
    });

    it("seat 57 → outerLeft, row 26 (farthest from head)", () => {
      expect(seatToGridPosition(57, PROD)).toEqual({ column: "outerLeft", row: 26 });
    });

    it("seat 108 → outerRight, row 0 (nearest head)", () => {
      expect(seatToGridPosition(108, PROD)).toEqual({ column: "outerRight", row: 0 });
    });

    it("seat 56 → outerRight, row 26 (farthest from head)", () => {
      expect(seatToGridPosition(56, PROD)).toEqual({ column: "outerRight", row: 26 });
    });
  });
});
