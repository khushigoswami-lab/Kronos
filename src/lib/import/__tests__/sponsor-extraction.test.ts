import { describe, expect, it } from 'vitest';
import { parseHtmlSponsorReport } from '../html-parser';

describe('sponsor report extraction integrity', () => {
  it.each([
    '<!-- SPONSOR REPORT --><table id="parameter_table"><tr><td>Chapter:</td><td>Fixture</td></tr></table>',
    '<!-- SPONSOR REPORT --><table id="__bookmark_1"><tr><th>Sponsor Name</th><th>Total Members</th></tr></table>',
    '<!-- SPONSOR REPORT --><table id="__bookmark_1"><tr><td>No records found</td></tr></table>',
  ])('rejects empty or unrecognized report content rather than returning success', (html) => {
    const parsed = parseHtmlSponsorReport(html);
    expect(parsed.success).toBe(false);
    expect(parsed.error).toMatch(/sponsor.*(rows|records|groups)/i);
  });
  it('retains the supported sponsor hierarchy and exact lifetime count', () => {
    const parsed = parseHtmlSponsorReport('<div>SPONSOR REPORT</div><table id="__bookmark_1"><tr><th>Sponsor Name</th><th>Count</th></tr><tr id="__TOC_1"><td>Fixture Sponsor</td><td>7</td></tr><tr><td></td><td></td><td></td><td>Fixture Member</td><td>Region</td><td>Chapter</td><td>01/10/2026</td></tr></table>');
    expect(parsed.success).toBe(true);
    expect(parsed.data?.aggregatedByMember).toEqual([{ sponsorName: 'Fixture Sponsor', totalSponsored: 7, sponsorshipsInPeriod: 7 }]);
    expect(parsed.data?.records).toHaveLength(1);
  });
});
