import { describe, expect, it } from "vitest";
import { parseHtmlSponsorReport } from "../html-parser";
const report = '<!-- SPONSOR REPORT --><table id="parameter_table"><tr><td>From:</td><td>01/01/2000</td><td>To:</td><td>15/10/2026</td></tr></table><table id="__bookmark_1"><tr><th>Sponsor Name</th><th>Total Members Sponsored</th></tr><tr id="__TOC_1"><td>Fake Sponsor</td><td>1</td></tr><tr><td></td><td></td><td></td><td>Fake Recipient</td><td>Fake Region</td><td>Fake Chapter</td><td>01/10/2026</td></tr></table>';
describe('FIX3 static Sponsor visibility authority', () => {
  it.each(['0','.0','0.0','-0','+0','0e-12','0.00%','-10%'])(
    'rejects numeric zero/clamped opacity %s on an ancestor', opacity => {
      expect(parseHtmlSponsorReport(`<main style="opacity:${opacity}">${report}</main>`).success).toBe(false);
    });
  it.each(['opacity:inherit','opacity:var(--value)','opacity:calc(0)','display:var(--value)','visibility:revert','all:initial','opac\\69ty:0','opacity/**/:0','opacity:0;opacity:1'])(
    'fails closed for unresolved inline context %s despite submitted safe markers', style => {
      const parsed = parseHtmlSponsorReport(`<div data-s21-visible="true" data-s21-safe="true" style="${style}">${report}</div>`);
      expect(parsed).toMatchObject({success:false});
      expect(parsed.authority).toBeUndefined();
    });
  it.each(['opacity:.5','opacity:50%','opacity:1e0','opacity:1 !important','--opacity:0; opacity:1','text-align:center','display:contents; visibility:visible'])(
    'accepts unambiguous visible declarations %s', style => {
      const parsed = parseHtmlSponsorReport(`<div style="${style}">${report}</div>`);
      expect(parsed.success).toBe(true);
      expect(parsed.authority?.groups).toEqual([{sponsorName:'Fake Sponsor',total:1,complete:true}]);
    });
  it('never mistakes an unrelated property name/value for a visibility declaration', () => {
    expect(parseHtmlSponsorReport(`<div style="--opacity:0; --visibility:hidden; --display:none">${report}</div>`).success).toBe(true);
  });
});
