// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import * as sponsorParser from '@/lib/import/html-parser';
import { checkFetchTransitionAndAlert } from '@/lib/bni-fetch-alerts';
import { recalculateAllScores } from '@/lib/scoring/calculator';
vi.mock('@/lib/bni-fetch-alerts', () => ({ checkFetchTransitionAndAlert: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/lib/scoring/calculator', async (original) => ({ ...await original<typeof import('@/lib/scoring/calculator')>(), recalculateAllScores: vi.fn() }));
const url = process.env.BNI_SPONSOR_INTEGRITY_PG_URL;
if (url) {
  const parsed = new URL(url);
  if (parsed.hostname !== '127.0.0.1' || parsed.port !== '54568' || parsed.pathname !== '/bni_platform_guard_review' || process.env.DATABASE_URL !== url) throw new Error('Owned sponsor fixture URL required');
}
const pg = url ? describe : describe.skip;
pg('sponsor import preserves existing facts on empty extraction (real PostgreSQL)', () => {
  let POST: typeof import('../route').POST;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-15T12:00:00Z'));
    (checkFetchTransitionAndAlert as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
    (recalculateAllScores as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
  });
  afterEach(() => vi.useRealTimers());
  beforeAll(async () => {
    process.env.WORKER_API_KEY = 'synthetic-sponsor-integrity-key';
    ({ POST } = await import('../route'));
  });
  it.each(['parameter-only', 'empty-parser', 'supported'] as const)('preserves import integrity for %s', async (mode) => {
    const nonce = randomUUID();
    const actor = await prisma.user.create({ data: { email: nonce+'@example.test', passwordHash: 'synthetic-only', firstName: 'Fixture', lastName: 'Actor', role: 'SUPER_ADMIN' } });
    const chapter = await prisma.chapter.create({ data: { name: 'Sponsor fixture '+nonce, slug: 'sponsor-fixture-'+nonce } });
    createdActorIds.add(actor.id);
    createdChapterIds.add(chapter.id);
    const member = await prisma.member.create({ data: { chapterId: chapter.id, firstName: 'Fixture', lastName: 'Sponsor', email: nonce+'-member@example.test', company: 'Fixture', category: 'Fixture', joinDate: new Date('2020-01-01'), status: 'ACTIVE' } });
    const lockedAt = new Date();
    const job = await prisma.bniFetchJob.create({ data: { chapterId: chapter.id, reportTypes: ['SPONSOR'], reportMonth: '2026-10', status: 'PROCESSING', lockedAt, lockedBy: 'sponsor-integrity-fixture', attempts: 1, triggeredBy: actor.id, triggerType: 'MANUAL' } });
    const claim = Object.freeze({ id: job.id, lockedBy: 'sponsor-integrity-fixture', lockedAtMs: lockedAt.getTime(), attempts: 1 });
    const ids: string[] = [];
    for (const month of ['2026-09', '2026-10']) {
      const row = await prisma.rawActivityData.create({ data: { chapterId: chapter.id, memberId: member.id, reportMonth: month, reportType: 'MONTHLY', sponsorships: 7, attendanceRate: 100, attendanceCount: 4, totalMeetings: 4, referralsGiven: 4, referralsReceived: 2, oneToOnes: 3, weeksInPeriod: 4, ceus: 1, visitorsInvited: 1, tyfcbValue: 100, source: 'MANUAL', importedBy: actor.id, rawRowData: { lifetimeSponsorships: 12, palmsBase: { referralsGiven: 4 }, slipsDraft: { oneToOnes: 3 } } } }); ids.push(row.id);
    }
    const before = await prisma.rawActivityData.findMany({ where: { id: { in: ids } }, orderBy: { id: 'asc' } });
    let htmlContent = '<!-- SPONSOR REPORT --><table id="parameter_table"><tr><td>Chapter:</td><td>'+chapter.name+'</td></tr></table>';
    if (mode === 'supported') htmlContent = sponsorHtml(chapter.name, 7);
    const parserSpy = mode === 'empty-parser' ? vi.spyOn(sponsorParser, 'parseHtmlSponsorReport').mockReturnValue({ success: true, warnings: [], data: { type: 'SPONSOR', metadata: { chapterName: chapter.name, dateFrom: '', dateTo: '', headerRow: 0 }, records: [], aggregatedByMember: [], totalRows: 0 } }) : null;
    const response = await POST(new NextRequest('http://localhost/api/internal/bni-fetch/submit', { method: 'POST', headers: { 'x-api-key': 'synthetic-sponsor-integrity-key', 'content-type': 'application/json' }, body: JSON.stringify({ jobId: job.id, reportType: 'SPONSOR', htmlContent, reportMonth: '2026-10', workerId: 'sponsor-integrity-fixture', claim }) }));
    parserSpy?.mockRestore();
    expect((await response.json()).success).toBe(mode === 'supported');
    if (mode === 'supported') {
      const current = await prisma.rawActivityData.findFirstOrThrow({ where: { chapterId: chapter.id, reportMonth: '2026-10' } });
      expect(current.sponsorships).toBe(1);
      expect(current.rawRowData).toEqual({ lifetimeSponsorships: 12, palmsBase: { referralsGiven: 4 }, slipsDraft: { oneToOnes: 3 } });
      return;
    }
    expect(await prisma.rawActivityData.findMany({ where: { id: { in: ids } }, orderBy: { id: 'asc' } })).toEqual(before);
    const receipt = await prisma.bniFetchHistory.findFirstOrThrow({ where: { jobId: job.id } });
    expect(receipt.success).toBe(false);
    expect(receipt.recordsImported).toBe(0);
  });

  const createdChapterIds = new Set<string>();
  const createdActorIds = new Set<string>();

  afterAll(async () => {
    if (createdChapterIds.size > 0) {
      await prisma.chapter.deleteMany({ where: { id: { in: [...createdChapterIds] } } });
    }
    if (createdActorIds.size > 0) {
      await prisma.user.deleteMany({ where: { id: { in: [...createdActorIds] } } });
    }
    await prisma.$disconnect();
  });

  type SponsorFixture = {
    chapterId: string;
    chapterName: string;
    memberId: string;
    jobId: string;
    rowId: string;
    claim: Readonly<{ id: string; lockedBy: string; lockedAtMs: number; attempts: number }>;
  };

  async function createSponsorFixture(rawRowData: Prisma.RawActivityDataCreateInput['rawRowData']): Promise<SponsorFixture> {
    const nonce = randomUUID();
    const actor = await prisma.user.create({ data: {
      email: `${nonce}@example.test`, passwordHash: 'synthetic-only', firstName: 'Fixture', lastName: 'Actor', role: 'SUPER_ADMIN',
    } });
    const chapter = await prisma.chapter.create({ data: {
      name: `Sponsor fixture ${nonce}`, slug: `sponsor-fixture-${nonce}`,
    } });
    const member = await prisma.member.create({ data: {
      chapterId: chapter.id, firstName: 'Fixture', lastName: 'Sponsor', email: `${nonce}-member@example.test`,
      company: 'Fixture', category: 'Fixture', joinDate: new Date('2020-01-01'), status: 'ACTIVE',
    } });
    const lockedAt = new Date();
    const job = await prisma.bniFetchJob.create({ data: {
      chapterId: chapter.id, reportTypes: ['SPONSOR'], reportMonth: '2026-10', status: 'PROCESSING',
      lockedAt, lockedBy: 'sponsor-integrity-fixture', attempts: 1, triggeredBy: actor.id, triggerType: 'MANUAL',
    } });
    const row = await prisma.rawActivityData.create({ data: {
      chapterId: chapter.id, memberId: member.id, reportMonth: '2026-10', reportType: 'MONTHLY',
      sponsorships: 7, attendanceRate: 100, attendanceCount: 4, totalMeetings: 4, referralsGiven: 4,
      referralsReceived: 2, oneToOnes: 3, weeksInPeriod: 4, ceus: 1, visitorsInvited: 1, tyfcbValue: 100,
      source: 'MANUAL', importedBy: actor.id, rawRowData,
    } });
    createdChapterIds.add(chapter.id);
    createdActorIds.add(actor.id);
    const claim = Object.freeze({ id: job.id, lockedBy: 'sponsor-integrity-fixture', lockedAtMs: lockedAt.getTime(), attempts: 1 });
    return { chapterId: chapter.id, chapterName: chapter.name, memberId: member.id, jobId: job.id, rowId: row.id, claim };
  }

  function sponsorHtml(chapterName: string, totalSponsored = 4): string {
    // Cover the rolling window without granting full-lifetime downward correction.
    // Exactly one detail belongs to October; the others predate the rolling window.
    const details = Array.from({ length: totalSponsored }, (_, index) =>
      `<tr><td></td><td></td><td></td><td>Fixture Recipient ${index + 1}</td><td></td><td>Fixture Region</td><td>${chapterName}</td><td>${index === 0 ? '01/10/2026' : '01/01/2020'}</td></tr>`
    ).join('');
    return `<!-- SPONSOR REPORT --><table id="parameter_table"><tr><td>Chapter:</td><td>${chapterName}</td></tr>
      <tr><td>From:</td><td>01/01/2020</td></tr><tr><td>To:</td><td>15/10/2026</td></tr></table>
      <table id="__bookmark_1"><tr><th>Sponsor Name</th><th>Total Members Sponsored</th></tr>
      <tr id="__TOC_1"><td>Fixture Sponsor</td><td>${totalSponsored}</td></tr>${details}</table>`;
  }

  async function submitSponsorFixture(fixture: SponsorFixture, htmlContent = sponsorHtml(fixture.chapterName)) {
    const response = await POST(new NextRequest('http://localhost/api/internal/bni-fetch/submit', {
      method: 'POST',
      headers: { 'x-api-key': 'synthetic-sponsor-integrity-key', 'content-type': 'application/json' },
      body: JSON.stringify({
        jobId: fixture.jobId, reportType: 'SPONSOR', htmlContent, reportMonth: '2026-10', workerId: 'sponsor-integrity-fixture', claim: fixture.claim,
      }),
    }));
    return { status: response.status, body: await response.json() as Record<string, unknown> };
  }

  async function rawNullState(rowId: string) {
    const rows = await prisma.$queryRaw<Array<{ isSqlNull: boolean; isJsonNull: boolean | null }>>`
      SELECT "rawRowData" IS NULL AS "isSqlNull", "rawRowData" = 'null'::jsonb AS "isJsonNull"
      FROM "RawActivityData" WHERE "id" = ${rowId}
    `;
    return rows[0];
  }

  it('advances stored lifetime 3 to report lifetime 4 without dropping sibling raw JSON', async () => {
    const fixture = await createSponsorFixture({
      lifetimeSponsorships: 3, palmsBase: { referralsGiven: 4 }, integrationMarker: 'keep-me',
    });

    const submission = await submitSponsorFixture(fixture);
    expect(submission).toMatchObject({ status: 200, body: { success: true } });
    const current = await prisma.rawActivityData.findUniqueOrThrow({ where: { id: fixture.rowId } });
    expect(current.sponsorships).toBe(1);
    expect(current.rawRowData).toEqual({
      lifetimeSponsorships: 4, palmsBase: { referralsGiven: 4 }, integrationMarker: 'keep-me',
    });
  });

  it.each([
    ['SQL NULL', Prisma.DbNull, { isSqlNull: true, isJsonNull: null }],
    ['JSON null', Prisma.JsonNull, { isSqlNull: false, isJsonNull: true }],
  ] as const)('uses the AnyNull compare-and-set path for %s raw JSON', async (_label, rawRowData, expectedBefore) => {
    const fixture = await createSponsorFixture(rawRowData);
    expect(await rawNullState(fixture.rowId)).toEqual(expectedBefore);

    const submission = await submitSponsorFixture(fixture);
    expect(submission).toMatchObject({ status: 200, body: { success: true } });
    const current = await prisma.rawActivityData.findUniqueOrThrow({ where: { id: fixture.rowId } });
    expect(current.sponsorships).toBe(1);
    expect(current.rawRowData).toEqual({ lifetimeSponsorships: 4 });
    expect(await rawNullState(fixture.rowId)).toEqual({ isSqlNull: false, isJsonNull: false });
  });

  it.each([
    ['higher', { lifetimeSponsorships: 9, palmsBase: { referralsGiven: 4 }, integrationMarker: 'keep-me' }],
    ['invalid', { lifetimeSponsorships: 'unknown', palmsBase: { referralsGiven: 4 }, integrationMarker: 'keep-me' }],
    ['non-object', ['retain', 'the', 'whole', 'JSON', 'value']],
  ] as const)('preserves %s stored raw JSON while applying the direct report-month sponsorship count', async (_label, rawRowData) => {
    const fixture = await createSponsorFixture(rawRowData);

    const submission = await submitSponsorFixture(fixture);
    expect(submission).toMatchObject({ status: 200, body: { success: true } });
    const current = await prisma.rawActivityData.findUniqueOrThrow({ where: { id: fixture.rowId } });
    expect(current.sponsorships).toBe(1);
    expect(current.rawRowData).toEqual(rawRowData);
  });

  it.each([
    ['negative', -1],
    ['fractional', 4.5],
    ['NaN', Number.NaN],
    ['infinite', Number.POSITIVE_INFINITY],
    ['string', '4'],
  ])('rejects an incoming %s aggregate before raw or direct sponsorship data changes', async (_label, totalSponsored) => {
    const fixture = await createSponsorFixture({
      lifetimeSponsorships: 3, palmsBase: { referralsGiven: 4 }, integrationMarker: 'keep-me',
    });
    const parserSpy = vi.spyOn(sponsorParser, 'parseHtmlSponsorReport').mockReturnValue({
      success: true,
      warnings: [],
      data: {
        type: 'SPONSOR', metadata: { chapterName: fixture.chapterName, dateFrom: '', dateTo: '', headerRow: 0 },
        records: [{ sponsorName: 'Fixture Sponsor', applicationDate: '01/10/2026' }],
        aggregatedByMember: [{ sponsorName: 'Fixture Sponsor', totalSponsored }], totalRows: 1,
      },
    } as unknown as ReturnType<typeof sponsorParser.parseHtmlSponsorReport>);

    try {
      const submission = await submitSponsorFixture(fixture);
      expect(submission).toMatchObject({ status: 200, body: { success: false } });
    } finally {
      parserSpy.mockRestore();
    }

    const current = await prisma.rawActivityData.findUniqueOrThrow({ where: { id: fixture.rowId } });
    expect(current.sponsorships).toBe(7);
    expect(current.rawRowData).toEqual({
      lifetimeSponsorships: 3, palmsBase: { referralsGiven: 4 }, integrationMarker: 'keep-me',
    });
  });
});
