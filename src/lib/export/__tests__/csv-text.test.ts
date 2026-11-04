import { describe, expect, it } from "vitest";
import { CSV_BOM, csvCell, guardCsvFormula, toCsv } from "../csv-text";

describe("D3-CSV quotes delimiters", () => {
  it.each([
    ["plain", "plain"],
    ["", ""],
    ["a,b", '"a,b"'],
    ['say "hi"', '"say ""hi"""'],
    ["two\nlines", '"two\nlines"'],
    ["two\r\nlines", '"two\r\nlines"'],
    ["lone\rreturn", '"lone\rreturn"'],
    ["semi;colon", "semi;colon"],
    [" padded ", " padded "],
    ["Name (Co-Host); Other", "Name (Co-Host); Other"],
  ])("csvCell(%j) is %j", (input, expected) => {
    expect(csvCell(input)).toBe(expected);
  });

  it("joins cells with commas and ends every row, including the last, with CRLF", () => {
    expect(toCsv([["a", "b,c"], ["d", 'e"f']], { bom: false })).toBe('a,"b,c"\r\nd,"e""f"\r\n');
    expect(toCsv([], { bom: false })).toBe("");
  });
});

describe("D3-CSV guards formulas", () => {
  it.each([
    "=1+1",
    "+91 98765",
    "-5",
    "@SUM(A1)",
    "\t=1+1",
    "\r=1+1",
    " =1+1",
    "  +1",
    "\n=1+1",
    "\u{00A0}=1+1",
    "\u{FEFF}@x",
    "=HYPERLINK(\"http://evil.example\",\"x\")",
    "=cmd|' /C calc'!A0",
  ])("prefixes an apostrophe: %j", (input) => {
    expect(guardCsvFormula(input)).toBe(`'${input}`);
  });

  it.each([
    "Asha =Rao",
    "Name - Title",
    "a+b",
    "x@y",
    "'=already quoted",
    "\u{200B}=zero width",
    "\u{FF1D}full width",
    "",
    "   ",
    "0",
  ])("leaves a safe cell alone: %j", (input) => {
    expect(guardCsvFormula(input)).toBe(input);
  });

  it("guards first and quotes second, so a hostile cell with a comma stays one safe cell", () => {
    expect(csvCell('=A1,"x"')).toBe('"\'=A1,""x"""');
    expect(csvCell("\r=1+1")).toBe('"\'\r=1+1"');
  });
});

describe("D3-CSV preserves Unicode, BOM and CRLF", () => {
  it("starts with the UTF-8 BOM by default and keeps non-Latin text intact", () => {
    const csv = toCsv([["નામ", "Zoë García", "李雷"]]);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(csv).toBe(`${CSV_BOM}નામ,Zoë García,李雷\r\n`);
    const bytes = new TextEncoder().encode(csv);
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes)).toBe(csv);
  });

  it("omits the BOM only when asked", () => {
    expect(toCsv([["a"]], { bom: false })).toBe("a\r\n");
    expect(toCsv([["a"]], { bom: true })).toBe(`${CSV_BOM}a\r\n`);
  });

  it("uses CRLF between rows and never a bare LF outside a quoted cell", () => {
    const csv = toCsv([["h1", "h2"], ["a", "b"], ["c", "d"]], { bom: false });
    expect(csv).toBe("h1,h2\r\na,b\r\nc,d\r\n");
    expect(csv.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });
});
