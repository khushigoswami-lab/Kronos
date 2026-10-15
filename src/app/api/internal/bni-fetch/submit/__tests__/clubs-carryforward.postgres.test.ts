// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';

vi.mock('@/lib/bni-fetch-alerts', () => ({ checkFetchTransitionAndAlert: vi.fn() }));
vi.mock('@/lib/scoring/calculator', async (original) => ({
  ...((await original<typeof import('@/lib/scoring/calculator')>()) as object),
  recalculateAllScores: vi.fn().mockResolvedValue(undefined),
}));

const url = process.env.BNI_CLUBS_CARRYFORWARD_PG_URL;
if (url) {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Owned clubs carryforward fixture URL required');
  }
  if (
    parsed.hostname !== '127.0.0.1' ||
    parsed.port !== '54568' ||
    parsed.pathname !== '/bni_clubs_carryforward_review' ||
    process.env.DATABASE_URL !== url
  ) {
    throw new Error('Owned clubs carryforward fixture URL required');
  }
}
const pg = url ? describe : describe.skip;

const WORKER_ID = 'synthetic-clubs-carryforward-worker';
const API_KEY = 'synthetic-clubs-carryforward-key';

function makePalmsHtml(chapterName: string, memberName: string): string {
  return [
    '<!-- PALMS REPORT -->',
    '<table>',
    `<tr><td>Chapter:</td><td>${chapterName}</td></tr>`,
    '<tr><th>Member Name</th><th>P</th><th>A</th><th>RGI</th><th>RGO</th><th>RRI</th><th>RRO</th><th>V</th><th>1-2-1</th><th>TYFCB</th><th>CEU</th></tr>',
    `<tr><td>${memberName}</td><td>4</td><td>0</td><td>2</td><td>0</td><td>1</td><td>0</td><td>1</td><td>3</td><td>100</td><td>1</td></tr>`,
    '</table>',
  ].join('');
}

function makeSlipsHtml(chapterName: string, memberName: string, meetingDate: string): string {
  return [
    '<!-- SLIPS AUDIT REPORT -->',
    `<!-- Meeting Date: ${meetingDate} -->`,
    '<!-- Status: Draft -->',
    '<table>',
    `<tr><td>Chapter:</td><td>${chapterName}</td></tr>`,
    '<tr><th>Member Name</th><th>PALMS</th><th>RGI</th><th>RGO</th><th>RRI</th><th>RRO</th><th>V</th><th>1-2-1</th><th>TYFCB</th><th>CEU</th></tr>',
    `<tr><td>${memberName}</td><td>P</td><td>1</td><td>0</td><td>0</td><td>0</td><td>1</td><td>1</td><td>50</td><td>1</td></tr>`,
    '</table>',
  ].join('');
}

function makeSubmitRequest(body: {
  jobId: string;
  claim: Readonly<{ id: string; lockedBy: string; lockedAtMs: number; attempts: number }>;
  reportType: 'PALMS' | 'SLIPS_AUDIT' | 'SPONSOR';
  htmlContent: string;
  reportMonth: string;
}): NextRequest {
  return new NextRequest('http://localhost/api/internal/bni-fetch/submit', {
    method: 'POST',
    headers: {
      'x-api-key': API_KEY,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      ...body,
      workerId: WORKER_ID,
    }),
  });
}

async function createSyntheticEnvironment(prefix: string) {
  const nonce = randomUUID();
  const actor = await prisma.user.create({
    data: {
      email: `${prefix}-actor-${nonce}@example.test`,
      passwordHash: 'synthetic-only',
      firstName: 'Fixture',
      lastName: 'Actor',
      role: 'SUPER_ADMIN',
    },
  });
  const chapter = await prisma.chapter.create({
    data: {
      name: `${prefix} Chapter ${nonce}`,
      slug: `${prefix}-chap-${nonce}`,
    },
  });
  const member = await prisma.member.create({
    data: {
      chapterId: chapter.id,
      firstName: 'Fixture',
      lastName: 'Member',
      email: `${prefix}-member-${nonce}@example.test`,
      company: 'Fixture Co',
      category: 'Fixture Cat',
      joinDate: new Date('2020-01-01'),
      status: 'ACTIVE',
    },
  });
  return { nonce, actor, chapter, member };
}

async function createProcessingJob(
  chapterId: string,
  actorId: string,
  reportType: 'PALMS' | 'SLIPS_AUDIT' | 'SPONSOR',
  reportMonth: string,
) {
  const lockedAt = new Date();
  const job = await prisma.bniFetchJob.create({
    data: {
      chapterId,
      reportTypes: [reportType],
      reportMonth,
      status: 'PROCESSING',
      lockedAt,
      lockedBy: WORKER_ID,
      attempts: 1,
      triggeredBy: actorId,
      triggerType: 'MANUAL',
    },
  });
  return { ...job, claim: Object.freeze({ id: job.id, lockedBy: WORKER_ID, lockedAtMs: lockedAt.getTime(), attempts: 1 }) };
}

pg('clubs recognition carryforward across month rollover (real PostgreSQL)', () => {
  let POST: typeof import('../route').POST;

  beforeAll(async () => {
    process.env.WORKER_API_KEY = API_KEY;
    const existingWorker = await prisma.user.findUnique({ where: { id: 'BNI_WORKER' } });
    if (!existingWorker) {
      await prisma.user.create({
        data: {
          id: 'BNI_WORKER',
          email: 'bni-worker-fixture@example.test',
          passwordHash: 'fixture-only',
          role: 'SUPER_ADMIN',
          firstName: 'BNI',
          lastName: 'Worker',
        },
      });
    }
    ({ POST } = await import('../route'));
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('carries forward October lifetimeSponsorships (12) to November on PALMS submit while setting monthly sponsorships to 0 and preserving October and unrelated facts', async () => {
    const { actor, chapter, member } = await createSyntheticEnvironment('palms-cf');
    const { chapter: unrelatedChapter, member: unrelatedMember } = await createSyntheticEnvironment('palms-unrelated');

    const octRow = await prisma.rawActivityData.create({
      data: {
        chapterId: chapter.id,
        memberId: member.id,
        reportMonth: '2026-10',
        reportType: 'MONTHLY',
        sponsorships: 7,
        attendanceRate: 100,
        attendanceCount: 4,
        totalMeetings: 4,
        referralsGiven: 4,
        referralsReceived: 2,
        oneToOnes: 3,
        weeksInPeriod: 4,
        ceus: 1,
        visitorsInvited: 1,
        tyfcbValue: 100,
        source: 'MANUAL',
        importedBy: actor.id,
        rawRowData: {
          lifetimeSponsorships: 12,
          palmsBase: { referralsGiven: 4, attendanceCount: 4, totalMeetings: 4 },
          chapterNote: 'october-baseline',
        },
      },
    });

    const unrelatedOctRow = await prisma.rawActivityData.create({
      data: {
        chapterId: unrelatedChapter.id,
        memberId: unrelatedMember.id,
        reportMonth: '2026-10',
        reportType: 'MONTHLY',
        sponsorships: 5,
        attendanceRate: 75,
        attendanceCount: 3,
        totalMeetings: 4,
        referralsGiven: 2,
        referralsReceived: 1,
        oneToOnes: 2,
        weeksInPeriod: 4,
        ceus: 2,
        visitorsInvited: 0,
        tyfcbValue: 50,
        source: 'MANUAL',
        importedBy: actor.id,
        rawRowData: {
          lifetimeSponsorships: 9,
          unrelatedFlag: 'do-not-change',
        },
      },
    });

    const job = await createProcessingJob(chapter.id, actor.id, 'PALMS', '2026-11');
    const htmlContent = makePalmsHtml(chapter.name, `${member.firstName} ${member.lastName}`);

    const res = await POST(makeSubmitRequest({
      jobId: job.id,
      claim: job.claim,
      reportType: 'PALMS',
      htmlContent,
      reportMonth: '2026-11',
    }));
    const json = await res.json();
    expect(res.status, JSON.stringify(json)).toBe(200);
    expect(json.success).toBe(true);

    const novRow = await prisma.rawActivityData.findFirstOrThrow({
      where: {
        chapterId: chapter.id,
        memberId: member.id,
        reportMonth: '2026-11',
        reportType: 'MONTHLY',
      },
    });
    expect(novRow.sponsorships).toBe(0);
    const novRaw = (novRow.rawRowData as Record<string, unknown>) ?? {};
    expect(novRaw.lifetimeSponsorships).toBe(12);

    const octAfter = await prisma.rawActivityData.findUniqueOrThrow({ where: { id: octRow.id } });
    expect(octAfter).toEqual(octRow);

    const unrelatedAfter = await prisma.rawActivityData.findUniqueOrThrow({ where: { id: unrelatedOctRow.id } });
    expect(unrelatedAfter).toEqual(unrelatedOctRow);
  });

  it('carries forward October lifetimeSponsorships (12) to November on SLIPS_AUDIT submit while setting monthly sponsorships to 0 and preserving October and unrelated facts', async () => {
    const { actor, chapter, member } = await createSyntheticEnvironment('slips-cf');
    const { chapter: unrelatedChapter, member: unrelatedMember } = await createSyntheticEnvironment('slips-unrelated');

    const octRow = await prisma.rawActivityData.create({
      data: {
        chapterId: chapter.id,
        memberId: member.id,
        reportMonth: '2026-10',
        reportType: 'MONTHLY',
        sponsorships: 7,
        attendanceRate: 100,
        attendanceCount: 4,
        totalMeetings: 4,
        referralsGiven: 4,
        referralsReceived: 2,
        oneToOnes: 3,
        weeksInPeriod: 4,
        ceus: 1,
        visitorsInvited: 1,
        tyfcbValue: 100,
        source: 'MANUAL',
        importedBy: actor.id,
        rawRowData: {
          lifetimeSponsorships: 12,
          palmsBase: { referralsGiven: 4 },
        },
      },
    });

    const unrelatedOctRow = await prisma.rawActivityData.create({
      data: {
        chapterId: unrelatedChapter.id,
        memberId: unrelatedMember.id,
        reportMonth: '2026-10',
        reportType: 'MONTHLY',
        sponsorships: 5,
        attendanceRate: 100,
        attendanceCount: 4,
        totalMeetings: 4,
        referralsGiven: 3,
        referralsReceived: 3,
        oneToOnes: 3,
        weeksInPeriod: 4,
        ceus: 1,
        visitorsInvited: 2,
        tyfcbValue: 75,
        source: 'MANUAL',
        importedBy: actor.id,
        rawRowData: {
          lifetimeSponsorships: 11,
          unrelatedFact: 'retain-unrelated',
        },
      },
    });

    const job = await createProcessingJob(chapter.id, actor.id, 'SLIPS_AUDIT', '2026-11');
    const htmlContent = makeSlipsHtml(chapter.name, `${member.firstName} ${member.lastName}`, '2026-11-04');

    const res = await POST(makeSubmitRequest({
      jobId: job.id,
      claim: job.claim,
      reportType: 'SLIPS_AUDIT',
      htmlContent,
      reportMonth: '2026-11',
    }));
    const json = await res.json();
    expect(res.status, JSON.stringify(json)).toBe(200);
    expect(json.success).toBe(true);

    const novMonthlyRow = await prisma.rawActivityData.findFirstOrThrow({
      where: {
        chapterId: chapter.id,
        memberId: member.id,
        reportMonth: '2026-11',
        reportType: 'MONTHLY',
      },
    });
    expect(novMonthlyRow.sponsorships).toBe(0);
    const novMonthlyRaw = (novMonthlyRow.rawRowData as Record<string, unknown>) ?? {};
    expect(novMonthlyRaw.lifetimeSponsorships).toBe(12);

    const octAfter = await prisma.rawActivityData.findUniqueOrThrow({ where: { id: octRow.id } });
    expect(octAfter).toEqual(octRow);

    const unrelatedAfter = await prisma.rawActivityData.findUniqueOrThrow({ where: { id: unrelatedOctRow.id } });
    expect(unrelatedAfter).toEqual(unrelatedOctRow);
  });

  it('preserves existing lifetimeSponsorships and unrelated rawRowData keys on same-month PALMS submit', async () => {
    const { actor, chapter, member } = await createSyntheticEnvironment('same-month-palms');

    const novRowBefore = await prisma.rawActivityData.create({
      data: {
        chapterId: chapter.id,
        memberId: member.id,
        reportMonth: '2026-11',
        reportType: 'MONTHLY',
        sponsorships: 3,
        attendanceRate: 100,
        attendanceCount: 2,
        totalMeetings: 2,
        referralsGiven: 2,
        referralsReceived: 1,
        oneToOnes: 1,
        weeksInPeriod: 2,
        ceus: 1,
        visitorsInvited: 0,
        tyfcbValue: 50,
        source: 'MANUAL',
        importedBy: actor.id,
        rawRowData: {
          lifetimeSponsorships: 12,
          customAuditTag: 'audit-preserve-abc',
          deepMetadata: { origin: 'prior-workflow-step' },
          palmsBase: { referralsGiven: 2 },
        },
      },
    });

    const job = await createProcessingJob(chapter.id, actor.id, 'PALMS', '2026-11');
    const htmlContent = makePalmsHtml(chapter.name, `${member.firstName} ${member.lastName}`);

    const res = await POST(makeSubmitRequest({
      jobId: job.id,
      claim: job.claim,
      reportType: 'PALMS',
      htmlContent,
      reportMonth: '2026-11',
    }));
    const json = await res.json();
    expect(res.status, JSON.stringify(json)).toBe(200);
    expect(json.success).toBe(true);

    const novRowAfter = await prisma.rawActivityData.findUniqueOrThrow({
      where: { id: novRowBefore.id },
    });
    const novRaw = (novRowAfter.rawRowData as Record<string, unknown>) ?? {};
    expect(novRaw.lifetimeSponsorships).toBe(12);
    expect(novRaw.customAuditTag).toBe('audit-preserve-abc');
    expect(novRaw.deepMetadata).toEqual({ origin: 'prior-workflow-step' });
  });

  it('preserves existing lifetimeSponsorships and unrelated rawRowData keys on same-month SLIPS_AUDIT submit', async () => {
    const { actor, chapter, member } = await createSyntheticEnvironment('same-month-slips');

    const novRowBefore = await prisma.rawActivityData.create({
      data: {
        chapterId: chapter.id,
        memberId: member.id,
        reportMonth: '2026-11',
        reportType: 'MONTHLY',
        sponsorships: 0,
        attendanceRate: 100,
        attendanceCount: 4,
        totalMeetings: 4,
        referralsGiven: 4,
        referralsReceived: 2,
        oneToOnes: 3,
        weeksInPeriod: 4,
        ceus: 1,
        visitorsInvited: 1,
        tyfcbValue: 100,
        source: 'BNI_AUTOMATION',
        importedBy: actor.id,
        rawRowData: {
          lifetimeSponsorships: 12,
          unrelatedIntegrationKey: 'persist-me-123',
          featureFlags: { enabled: true },
          palmsBase: {
            attendanceCount: 4,
            totalMeetings: 4,
            referralsGiven: 4,
            referralsReceived: 2,
            oneToOnes: 3,
            ceus: 1,
            visitorsInvited: 1,
            tyfcbValue: 100,
          },
        },
      },
    });

    const job = await createProcessingJob(chapter.id, actor.id, 'SLIPS_AUDIT', '2026-11');
    const htmlContent = makeSlipsHtml(chapter.name, `${member.firstName} ${member.lastName}`, '2026-11-18');

    const res = await POST(makeSubmitRequest({
      jobId: job.id,
      claim: job.claim,
      reportType: 'SLIPS_AUDIT',
      htmlContent,
      reportMonth: '2026-11',
    }));
    const json = await res.json();
    expect(res.status, JSON.stringify(json)).toBe(200);
    expect(json.success).toBe(true);

    const novRowAfter = await prisma.rawActivityData.findUniqueOrThrow({
      where: { id: novRowBefore.id },
    });
    const novRaw = (novRowAfter.rawRowData as Record<string, unknown>) ?? {};
    expect(novRaw.lifetimeSponsorships).toBe(12);
    expect(novRaw.unrelatedIntegrationKey).toBe('persist-me-123');
    expect(novRaw.featureFlags).toEqual({ enabled: true });
    expect(novRaw.slipsDraft).toBeDefined();
  });

  it('chains multi-month carryforward: October (12) -> November PALMS (12) -> December PALMS (12) with monthly sponsorships 0', async () => {
    const { actor, chapter, member } = await createSyntheticEnvironment('chain-cf');

    const octRow = await prisma.rawActivityData.create({
      data: {
        chapterId: chapter.id,
        memberId: member.id,
        reportMonth: '2026-10',
        reportType: 'MONTHLY',
        sponsorships: 7,
        attendanceRate: 100,
        attendanceCount: 4,
        totalMeetings: 4,
        referralsGiven: 4,
        referralsReceived: 2,
        oneToOnes: 3,
        weeksInPeriod: 4,
        ceus: 1,
        visitorsInvited: 1,
        tyfcbValue: 100,
        source: 'MANUAL',
        importedBy: actor.id,
        rawRowData: {
          lifetimeSponsorships: 12,
          palmsBase: { referralsGiven: 4 },
        },
      },
    });

    const novJob = await createProcessingJob(chapter.id, actor.id, 'PALMS', '2026-11');
    const novHtml = makePalmsHtml(chapter.name, `${member.firstName} ${member.lastName}`);
    const novRes = await POST(makeSubmitRequest({
      jobId: novJob.id,
      claim: novJob.claim,
      reportType: 'PALMS',
      htmlContent: novHtml,
      reportMonth: '2026-11',
    }));
    const novJson=await novRes.json(); expect(novRes.status,JSON.stringify(novJson)).toBe(200); expect(novJson.success).toBe(true);

    const decJob = await createProcessingJob(chapter.id, actor.id, 'PALMS', '2026-12');
    const decHtml = makePalmsHtml(chapter.name, `${member.firstName} ${member.lastName}`);
    const decRes = await POST(makeSubmitRequest({
      jobId: decJob.id,
      claim: decJob.claim,
      reportType: 'PALMS',
      htmlContent: decHtml,
      reportMonth: '2026-12',
    }));
    expect((await decRes.json()).success).toBe(true);

    const novRow = await prisma.rawActivityData.findFirstOrThrow({
      where: { chapterId: chapter.id, memberId: member.id, reportMonth: '2026-11', reportType: 'MONTHLY' },
    });
    expect(novRow.sponsorships).toBe(0);
    expect(((novRow.rawRowData as Record<string, unknown>) ?? {}).lifetimeSponsorships).toBe(12);

    const decRow = await prisma.rawActivityData.findFirstOrThrow({
      where: { chapterId: chapter.id, memberId: member.id, reportMonth: '2026-12', reportType: 'MONTHLY' },
    });
    expect(decRow.sponsorships).toBe(0);
    expect(((decRow.rawRowData as Record<string, unknown>) ?? {}).lifetimeSponsorships).toBe(12);

    const octAfter = await prisma.rawActivityData.findUniqueOrThrow({ where: { id: octRow.id } });
    expect(octAfter).toEqual(octRow);
  });
});
