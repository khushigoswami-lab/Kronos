import { describe, expect, it } from "vitest";
import { parseHtmlSponsorReport } from "../html-parser";
import { nativeDetailsCases, nativeDetailsReport, hiddenNativeFields } from "./fixtures/s2-1/native-details-cases";

describe("FIX4 static native details authority", () => {
  it.each(nativeDetailsCases)("$name has visible=$visible", ({ wrap, visible }) => {
    const parsed = parseHtmlSponsorReport(wrap(nativeDetailsReport));
    expect(parsed.success).toBe(visible);
    if (visible) expect(parsed.authority?.groups).toEqual([{ sponsorName:"Fake Sponsor", total:1, complete:true }]);
    else expect(parsed.authority).toBeUndefined();
  });
  it.each(hiddenNativeFields)("rejects partially collapsed $name", ({ source }) => {
    expect(parseHtmlSponsorReport(source)).toMatchObject({success:false});
  });
  it("keeps a hidden competing structural table ambiguous", () => {
    const table = nativeDetailsReport.slice(nativeDetailsReport.indexOf('<table id="__bookmark_1">'));
    expect(parseHtmlSponsorReport(nativeDetailsReport + `<details>${table}</details>`).success).toBe(false);
  });
});
