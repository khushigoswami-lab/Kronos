import { describe, expect, it } from "vitest";
import {
  isPlausibleReportChapterName,
  validateChapterName,
} from "../validator";
import { extractChapterNameFromLabeledRows } from "../report-types";
import { extractChapterNameFromHtml } from "../html-parser";

describe("isPlausibleReportChapterName", () => {
  it("rejects empty, punctuation-only, and label leftovers", () => {
    expect(isPlausibleReportChapterName("")).toBe(false);
    expect(isPlausibleReportChapterName(":")).toBe(false);
    expect(isPlausibleReportChapterName(" - ")).toBe(false);
    expect(isPlausibleReportChapterName("Chapter")).toBe(false);
    expect(isPlausibleReportChapterName("Chapter:")).toBe(false);
  });

  it("accepts real chapter labels", () => {
    expect(isPlausibleReportChapterName("Poseidon")).toBe(true);
    expect(isPlausibleReportChapterName("BNI Ganicus")).toBe(true);
  });
});

describe("validateChapterName", () => {
  it("fails when report chapter is missing or junk", () => {
    expect(validateChapterName("", "Poseidon").isValid).toBe(false);
    expect(validateChapterName(":", "Poseidon").isValid).toBe(false);
  });

  it("fails when report chapter does not match requested chapter", () => {
    const result = validateChapterName("Ganicus", "Poseidon");
    expect(result.isValid).toBe(false);
    expect(result.errors[0]?.message).toMatch(/does not match expected chapter/i);
  });

  it("passes when names match after normalizing optional BNI prefix", () => {
    expect(validateChapterName("BNI Poseidon", "Poseidon").isValid).toBe(true);
    expect(validateChapterName("poseidon", "Poseidon").isValid).toBe(true);
  });
});

describe("extractChapterNameFromLabeledRows", () => {
  it("reads chapter from Chapter: label row even when colon is a separate cell", () => {
    const rows = [
      ["Running User", "Run At", "Country", "Region", "Chapter"],
      ["User", "2026-01-01", "India", "Region X", "Wrong"],
      ["Parameters"],
      ["Chapter", ":", "TargetChapter"],
    ];
    expect(extractChapterNameFromLabeledRows(rows)).toBe("TargetChapter");
  });

  it("reads chapter when value is many columns after Chapter: label", () => {
    const rows = [
      ["Parameters"],
      ["Chapter:", "", "", "", "", "", "", "", "", "", "Poseidon"],
      ["From:", "", "", "", "", "", "", "", "", "", "01/03/2026"],
    ];
    expect(extractChapterNameFromLabeledRows(rows)).toBe("Poseidon");
  });
});

describe("extractChapterNameFromHtml", () => {
  it("extracts chapter from parameter table cells, not a bare colon", () => {
    const html = `
      <table>
        <tr><td>Chapter:</td><td>Oceanus</td></tr>
        <tr><td>From:</td><td>01/01/2026</td></tr>
      </table>
    `;
    expect(extractChapterNameFromHtml(html)).toBe("Oceanus");
  });

  it("does not treat title 'Chapter ► …' as the chapter name", () => {
    const html = `<div>Chapter ► Summary PALMS Report</div><table><tr><td>Chapter:</td><td>RealName</td></tr></table>`;
    expect(extractChapterNameFromHtml(html)).toBe("RealName");
  });

  it("reads chapter across sparse filler cells (BNI colspan layout)", () => {
    const html = `
      <table id="parameter_table">
        <tr>
          <td colspan="10">Chapter:</td>
          <td></td><td></td><td></td>
          <td colspan="10">Poseidon</td>
        </tr>
      </table>
    `;
    expect(extractChapterNameFromHtml(html)).toBe("Poseidon");
  });

  it("falls back to worker-verified chapter stamp when Parameters omit the name", () => {
    const html = `
      <!-- BNI_CONNECT_ACTIVE_CHAPTER=Poseidon -->
      <table><tr><td>Chapter:</td><td></td></tr></table>
    `;
    expect(extractChapterNameFromHtml(html)).toBe("Poseidon");
  });
});
