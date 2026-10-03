// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import * as sponsorParser from '@/lib/import/html-parser';
vi.mock('@/lib/bni-fetch-alerts', () => ({ checkFetchTransitionAndAlert: vi.fn() }));
vi.mock('@/lib/scoring/calculator', async (original) => ({ ...await original<typeof import('@/lib/scoring/calculator')>(), recalculateAllScores: vi.fn() }));
const url = process.env.BNI_SPONSOR_INTEGRITY_PG_URL;
if (url) {
  const parsed = new URL(url);
  if (parsed.hostname !== '127.0.0.1' || parsed.port !== '54568' || parsed.pathname !== '/bni_platform_guard_review' || process.env.DATABASE_URL !== url) throw new Error('Owned sponsor fixture URL required');
}
const pg = url ? describe : describe.skip;
pg('sponsor import preserves existing facts on empty extraction (real PostgreSQL)', () => {
  let POST: typeof import('../route').POST;
  beforeAll(async () => {
    process.env.WORKER_API_KEY = 'synthetic-sponsor-integrity-key';
    ({ POST } = await import('../route'));
  });
  afterAll(async () => { await prisma.$disconnect(); });
  it.each(['parameter-only', 'empty-parser', 'supported'] as const)('preserves import integrity for %s', async (mode) => {
    const nonce = randomUUID();
    const actor = await prisma.user.create({ data: { email: nonce+'@example.test', passwordHash: 'synthetic-only', firstName: 'Fixture', lastName: 'Actor', role: 'SUPER_ADMIN' } });
    const chapter = await prisma.chapter.create({ data: { name: 'Sponsor fixture '+nonce, slug: 'sponsor-fixture-'+nonce } });
    const member = await prisma.member.create({ data: { chapterId: chapter.id, firstName: 'Fixture', lastName: 'Sponsor', email: nonce+'-member@example.test', company: 'Fixture', category: 'Fixture', joinDate: new Date('2020-01-01'), status: 'ACTIVE' } });
    const job = await prisma.bniFetchJob.create({ data: { chapterId: chapter.id, reportTypes: ['SPONSOR'], reportMonth: '2026-10', status: 'PROCESSING', lockedAt: new Date(), lockedBy: 'sponsor-integrity-fixture', triggeredBy: actor.id, triggerType: 'MANUAL' } });
    const ids: string[] = [];
    for (const month of ['2026-09', '2026-10']) {
      const row = await prisma.rawActivityData.create({ data: { chapterId: chapter.id, memberId: member.id, reportMonth: month, reportType: 'MONTHLY', sponsorships: 7, attendanceRate: 100, attendanceCount: 4, totalMeetings: 4, referralsGiven: 4, referralsReceived: 2, oneToOnes: 3, weeksInPeriod: 4, ceus: 1, visitorsInvited: 1, tyfcbValue: 100, source: 'MANUAL', importedBy: actor.id, rawRowData: { lifetimeSponsorships: 12, palmsBase: { referralsGiven: 4 }, slipsDraft: { oneToOnes: 3 } } } }); ids.push(row.id);
    }
    const before = await prisma.rawActivityData.findMany({ where: { id: { in: ids } }, orderBy: { id: 'asc' } });
    let htmlContent = '<!-- SPONSOR REPORT --><table id="parameter_table"><tr><td>Chapter:</td><td>'+chapter.name+'</td></tr></table>';
    if (mode === 'supported') htmlContent += '<table id="__bookmark_1"><tr id="__TOC_1"><td>Fixture Sponsor</td><td>7</td></tr><tr><td></td><td></td><td></td><td>Fixture Recipient</td><td>Region</td><td>Chapter</td><td>01/10/2026</td></tr></table>';
    const parserSpy = mode === 'empty-parser' ? vi.spyOn(sponsorParser, 'parseHtmlSponsorReport').mockReturnValue({ success: true, warnings: [], data: { type: 'SPONSOR', metadata: { chapterName: chapter.name, dateFrom: '', dateTo: '', headerRow: 0 }, records: [], aggregatedByMember: [], totalRows: 0 } }) : null;
    const response = await POST(new NextRequest('http://localhost/api/internal/bni-fetch/submit', { method: 'POST', headers: { 'x-api-key': 'synthetic-sponsor-integrity-key', 'content-type': 'application/json' }, body: JSON.stringify({ jobId: job.id, reportType: 'SPONSOR', htmlContent, reportMonth: '2026-10', workerId: 'sponsor-integrity-fixture' }) }));
    parserSpy?.mockRestore();
    expect((await response.json()).success).toBe(mode === 'supported');
    if (mode === 'supported') {
      const current = await prisma.rawActivityData.findFirstOrThrow({ where: { chapterId: chapter.id, reportMonth: '2026-10' } });
      expect(current.sponsorships).toBe(1);
      expect(current.rawRowData).toEqual({ lifetimeSponsorships: 7, palmsBase: { referralsGiven: 4 }, slipsDraft: { oneToOnes: 3 } });
      return;
    }
    expect(await prisma.rawActivityData.findMany({ where: { id: { in: ids } }, orderBy: { id: 'asc' } })).toEqual(before);
    const receipt = await prisma.bniFetchHistory.findFirstOrThrow({ where: { jobId: job.id } });
    expect(receipt.success).toBe(false);
    expect(receipt.recordsImported).toBe(0);
  });
});
