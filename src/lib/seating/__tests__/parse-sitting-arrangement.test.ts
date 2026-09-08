import { describe, it, expect } from "vitest";
import {
  looksLikeSittingArrangement,
  parseSittingArrangementGrid,
} from "../parse-sitting-arrangement";

describe("parseSittingArrangementGrid", () => {
  it("extracts Name|Seat and Seat|Name pairs from a U-shape chart", () => {
    const grid = [
      ["", "", "", "", "", "LT19- KRONOS SITTING ARRANGEMENT September 2026"],
      ["", "VIVEK SARIN", "57", "CA Saharsh Gandhi", "55", "", "54", "Smit shah", "56", "Pradeep Punjabi"],
      ["", "JINAL SHAH.", "59", "Hiren Panchal", "53", "", "52", "Lalitkumar Panchal", "58", "Manish Desai"],
      ["", "", "91", "DARSHAN PANCHAL", "21", "", "20", "Vyomesh Shah", "90"],
      ["", "", "109", "Abhishek Mandhania", "5", "", "4", "Anuj Anjaria", "108"],
      ["", "", "107", "VISITOR", "", "", "", "VISITOR", "106"],
      [],
      ["", "", "", "2", "", "1", "", "3"],
      ["", "", "", "Stavan Pandya", "", "Gaurang Shah", "", "KINNARI SONI"],
    ];

    const pairs = parseSittingArrangementGrid(grid);
    const bySeat = Object.fromEntries(pairs.map((p) => [p.seat, p.memberName]));

    expect(bySeat[57]).toBe("VIVEK SARIN");
    expect(bySeat[55]).toBe("CA Saharsh Gandhi");
    expect(bySeat[54]).toBe("Smit shah");
    expect(bySeat[56]).toBe("Pradeep Punjabi");
    expect(bySeat[21]).toBe("DARSHAN PANCHAL");
    expect(bySeat[20]).toBe("Vyomesh Shah");
    expect(bySeat[4]).toBe("Anuj Anjaria");
    expect(bySeat[5]).toBe("Abhishek Mandhania");
    expect(bySeat[106]).toBe("VISITOR");
    expect(bySeat[107]).toBe("VISITOR");
    expect(bySeat[1]).toBe("Gaurang Shah");
    expect(bySeat[2]).toBe("Stavan Pandya");
    expect(bySeat[3]).toBe("KINNARI SONI");
    // Empty outer seats without an adjacent name are not assigned
    expect(bySeat[91]).toBeUndefined();
    expect(bySeat[90]).toBeUndefined();
    expect(bySeat[109]).toBeUndefined();
    expect(bySeat[108]).toBeUndefined();
  });

  it("looksLikeSittingArrangement is true for chart grids and false for tiny sheets", () => {
    expect(
      looksLikeSittingArrangement([
        ["title"],
        ["Alice", "1", "Bob", "2"],
        ["3", "Carol", "4", "Dan"],
      ])
    ).toBe(true);
    expect(looksLikeSittingArrangement([["seat", "member_name"], ["1", "A"]])).toBe(
      false
    );
  });
});
