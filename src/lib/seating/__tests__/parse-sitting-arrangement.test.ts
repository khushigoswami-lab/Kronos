import { describe, it, expect } from "vitest";
import {
  looksLikeSittingArrangement,
  parseSittingArrangementGrid,
  parseSittingArrangementGridResult,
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
    expect(bySeat[106]).toBeUndefined();
    expect(bySeat[107]).toBeUndefined();
    expect(bySeat[1]).toBe("Gaurang Shah");
    expect(bySeat[2]).toBe("Stavan Pandya");
    expect(bySeat[3]).toBe("KINNARI SONI");
    // Empty outer seats without an adjacent name are not assigned
    expect(bySeat[91]).toBeUndefined();
    expect(bySeat[90]).toBeUndefined();
    expect(bySeat[109]).toBeUndefined();
    expect(bySeat[108]).toBeUndefined();
  });

  it("retains both duplicate seat rows and their original cell coordinates", () => {
    const pairs = parseSittingArrangementGrid([
      ["Alice Smith", 4],
      ["Bob Jones", 4],
    ]);
    expect(pairs).toHaveLength(2);
    expect(pairs.map((pair) => [pair.memberName, pair.rowIndex, pair.source])).toEqual([
      ["Alice Smith", 1, { seatCell: "B1", nameCell: "A1" }],
      ["Bob Jones", 2, { seatCell: "B2", nameCell: "A2" }],
    ]);
  });

  it("excludes vacancy and visitor labels without shifting actual member seat numbers", () => {
    const pairs = parseSittingArrangementGrid([
      [1, " Visitor ", 2, "Vacant   Category", 3, "Alice Smith"],
      [4, "", 5, "Bob Jones", 6, ""],
    ]);
    expect(pairs.map((pair) => [pair.seat, pair.memberName])).toEqual([
      [3, "Alice Smith"], [5, "Bob Jones"],
    ]);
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

  it.each(["2x", "", "2.5"])("reports a named chart cell whose seat is %j", (badSeat) => {
    const out = parseSittingArrangementGridResult([
      ["Alice Smith", 1, "Bob Jones", badSeat],
      ["Cara Gamma", 3, "Dave Delta", 4],
    ]);
    expect(out.rows.map((row) => row.memberName)).toEqual(["Alice Smith", "Cara Gamma", "Dave Delta"]);
    expect(out.issues).toHaveLength(1);
    expect(out.issues[0]).toMatchObject({ row: 1, source: { seatCell: "D1", nameCell: "C1" } });
    expect(out.issues[0].message).toMatch(/Bob Jones.*C1/);
  });

  it("reports an unpaired member name in a recognized chart and ignores headings and nonmember legends", () => {
    const out = parseSittingArrangementGridResult([
      ["LT19 KRONOS SITTING ARRANGEMENT"],
      ["Alice Smith", 1, "Bob Jones", 2],
      ["Cara Gamma", 3, "Dave Delta", 4, "", "Unpaired Person"],
      ["Legend", "VISITOR", "Vacant Category"],
    ]);
    expect(out.rows).toHaveLength(4);
    expect(out.issues).toHaveLength(1);
    expect(out.issues[0].message).toMatch(/Unpaired Person.*F3/);
  });

  it("reports malformed and missing head-table seats without losing other head members", () => {
    const malformed = parseSittingArrangementGridResult([[1, "2x", 3], ["Alice Smith", "Bob Jones", "Cara Gamma"]]);
    expect(malformed.rows.map((row) => row.memberName)).toEqual(["Alice Smith", "Cara Gamma"]);
    expect(malformed.issues).toHaveLength(1);
    expect(malformed.issues[0]).toMatchObject({ source: { seatCell: "B1", nameCell: "B2" } });
    const missing = parseSittingArrangementGridResult([[1, "", 3], ["Alice Smith", "Bob Jones", "Cara Gamma"]]);
    expect(missing.issues).toHaveLength(1);
    expect(missing.issues[0]).toMatchObject({ source: { seatCell: "B1", nameCell: "B2" } });
  });

  it.each([
    [["Alice Smith", 1], ["Bob Jones", ""]],
    [["Bob Jones", ""], ["Alice Smith", 1]],
  ])("reports a whole name row with a missing seat using the observed name/seat columns", (...grid) => {
    const out = parseSittingArrangementGridResult(grid);
    expect(out.rows.map((row) => row.memberName)).toEqual(["Alice Smith"]);
    expect(out.issues).toHaveLength(1);
    expect(out.issues[0].message).toMatch(/Bob Jones/);
  });
});
