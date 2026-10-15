// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any */
// Actual processor + profile route + canonical receipt + preservation + claim
// helpers. Only browser/transport and persistence I/O are injected here.
import { afterAll, afterEach, beforeEach, expect, test, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { Prisma, type BniReportType } from '@prisma/client';
// Both the real worker config and route capture this key during module evaluation.
vi.hoisted(() => { vi.stubEnv('WORKER_API_KEY', 's31-synthetic-key'); });
afterAll(() => vi.unstubAllEnvs());

vi.mock('@/lib/prisma', async () => ({ prisma: (await import('@/../worker/src/__tests__/helpers/fake-job-db')).fakeDb.prisma }));
vi.mock('@/../worker/src/db/prisma', async () => ({ prisma: (await import('@/../worker/src/__tests__/helpers/fake-job-db')).fakeDb.prisma }));
vi.mock('@/../worker/src/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('@/../worker/src/browser/manager', () => ({ BrowserManager: class {} }));
vi.mock('@/../worker/src/browser/bni-login', () => ({ loginToBniConnect: vi.fn(), isSessionValid: vi.fn() }));
vi.mock('@/../worker/src/browser/report-download', () => ({ downloadReport: vi.fn() }));
vi.mock('@/../worker/src/crypto/credentials', () => ({ decryptCredentials: vi.fn() }));
import { fakeDb, KRONOS_CHAPTER, rtLockJob } from '@/../worker/src/__tests__/helpers/fake-job-db';
import { config } from '@/../worker/src/config';
import { loginToBniConnect, isSessionValid } from '@/../worker/src/browser/bni-login';
import { downloadReport } from '@/../worker/src/browser/report-download';
import { decryptCredentials } from '@/../worker/src/crypto/credentials';
import { claimNextJob, releaseStaleJobs, LostClaimError, type ClaimedJob } from '@/../worker/src/queue/poller';
import { processJob, handleJobResult, loadCompletedReports, recordRejectedReportHistory } from '@/../worker/src/queue/processor';
import { isEffectiveRtLockRow } from '@/../worker/src/queue/rt-lock';
import type { BrowserManager } from '@/../worker/src/browser/manager';
import { POST } from '../route';
import { withClaimedBniSubmission, isInternalBniSubmissionError } from '@/lib/internal-bni-fetch-job-claim';

const JOB = '31111111-1111-4111-8111-111111111111';
const CHAPTER = '32222222-2222-4222-8222-222222222222';
const TYPES = ['CHAPTER_ROSTER', 'MEMBER_TRAINING'] as const;
const NOW = new Date('2026-10-06T16:21:00Z');
const ROSTER = '<table><tr valign="top" align="left"><td colspan="2">Synthetic Member</td><td>Category</td><td>Accepted Company</td><td>123</td></tr></table>';
const TRAINING = '<table><tr valign="top" align="left"><td colspan="2">Synthetic Member</td><td>x</td><td>x</td><td>x</td><td>01/06/20</td><td>123</td><td>synthetic@example.test</td></tr></table>';
const browser = { getPage: async () => ({}) } as unknown as BrowserManager;
const transaction = fakeDb.prisma.$transaction.getMockImplementation()!;
const rawQuery = fakeDb.prisma.$queryRaw.getMockImplementation()!;
const jobUpdate = fakeDb.prisma.bniFetchJob.update.getMockImplementation()!;
let history: any[], snapshots: any[], profile: any, seq: number;
let profileBodies: any[], profileStatuses: number[], loseResponse: boolean, rejectOther: boolean;
let activeTransactions: number;

function request(overrides: Record<string, unknown> = {}) {
  return new NextRequest('http://127.0.0.1:1/api/internal/bni-fetch/submit-profile', {
    method: 'POST', headers: { 'x-api-key': 's31-synthetic-key', 'content-type': 'application/json' },
    body: JSON.stringify({ jobId: JOB, chapterId: CHAPTER, workerId: config.workerId,
      claim: { id: JOB, lockedBy: config.workerId, lockedAtMs: +fakeDb.state.jobs[0].lockedAt, attempts: fakeDb.state.jobs[0].attempts },
      rosterHtml: ROSTER, trainingHtml: TRAINING, ...overrides }),
  });
}
async function start(types: readonly BniReportType[] = TYPES, lock = false): Promise<ClaimedJob> {
  fakeDb.state.jobs.push({ ...rtLockJob({ id: JOB, chapterId: CHAPTER, status: 'PENDING' }),
    chapter: { ...KRONOS_CHAPTER, id: CHAPTER }, reportTypes: [...types], scheduledFor: NOW,
    ...(lock ? { resultData: { rtLock: { v: 1, meetingDate: '2026-10-07', role: 'LOCK', seq: 1 },
      bniWorkerSubmissionReceipts: { PALMS: { result: { success: true } } } } }
      : { triggerType: 'MANUAL', resultData: { commands: { keep: true } } }),
  });
  return (await claimNextJob())!;
}
async function reclaim(expectedAttempt = 2) {
  vi.setSystemTime(new Date(Date.now() + config.lockTimeoutMs + 1));
  await releaseStaleJobs();
  const retry = (await claimNextJob())!;
  expect(retry.claim.attempts).toBe(expectedAttempt);
  return retry;
}
function acceptedTypes() { return history.filter(row => row.success).map(row => row.reportType).sort(); }

beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(NOW); vi.clearAllMocks(); fakeDb.reset();
  history = []; snapshots = []; seq = 0; profileBodies = []; profileStatuses = [];
  loseResponse = false; rejectOther = false; activeTransactions = 0;
  profile = { id: 'synthetic-profile', memberId: 'synthetic-member', companyName: 'Before',
    productsServices: 'preserved', updatedAt: new Date('2026-10-01T00:00:00Z') };
  fakeDb.prisma.$queryRaw.mockImplementation(rawQuery);
  fakeDb.prisma.bniFetchJob.update.mockImplementation(jobUpdate);
  fakeDb.prisma.bniFetchJob.findUnique.mockImplementation(async ({ where }: any) =>
    structuredClone(fakeDb.state.jobs.find(row => row.id === where.id) ?? null));
  fakeDb.prisma.$transaction.mockImplementation(async (fn: any) => {
    const saved = structuredClone({ history, snapshots, profile });
    try {
      return await transaction(async (tx: any) => {
        activeTransactions++;
        try { return await fn(tx); } finally { activeTransactions--; }
      });
    } catch (error) {
      ({ history, snapshots, profile } = saved); throw error;
    }
  });
  fakeDb.prisma.bniCredential = {
    findUnique: async () => ({ id: 'synthetic-credential', encryptedUsername: 'x', encryptedPassword: 'x', iv: 'x' }),
    update: async () => ({}),
  };
  fakeDb.prisma.member = { findMany: async () => [{ id: 'synthetic-member', firstName: 'Synthetic',
    lastName: 'Member', email: 'synthetic@example.test', bniConnectId: null }] };
  fakeDb.prisma.memberProfile = {
    findUnique: async () => structuredClone(profile),
    upsert: async ({ update }: any) => { Object.assign(profile, update, { updatedAt: new Date() }); return structuredClone(profile); },
  };
  fakeDb.prisma.profileSnapshot = { create: async ({ data }: any) => {
    const row = { id: `snapshot-${snapshots.length + 1}`, ...data }; snapshots.push(row); return row;
  } };
  fakeDb.prisma.bniFetchHistory = {
    findMany: async () => structuredClone([...history].sort((a, b) => +b.createdAt - +a.createdAt || b.seq - a.seq)),
    create: vi.fn(async ({ data }: any) => {
      const row = { id: `history-${++seq}`, seq, createdAt: new Date(), ...data };
      history.push(row); return structuredClone(row);
    }),
    update: vi.fn(async ({ where, data }: any) => {
      const row = history.find(row => Object.entries(where).every(([k, v]) => row[k] === v));
      if (!row) throw Error('Exact history identity mismatch');
      Object.assign(row, data); return structuredClone(row);
    }),
  };
  vi.mocked(decryptCredentials).mockReturnValue({ username: 'synthetic', password: 'synthetic' });
  vi.mocked(loginToBniConnect).mockResolvedValue({ success: true });
  vi.mocked(isSessionValid).mockResolvedValue(true);
  vi.mocked(downloadReport).mockImplementation(async (_page, reportType) => ({ success: true, reportType,
    ...(reportType === 'SLIPS_AUDIT' ? { slipsMeetingDate: '2026-10-07', slipsOutcome: 'MEETING_COMPLETE' as const }
      : { htmlContent: reportType === 'CHAPTER_ROSTER' ? ROSTER : reportType === 'MEMBER_TRAINING' ? TRAINING : '<other/>' }),
  }));
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    if (!url.endsWith('/submit-profile')) return new Response(rejectOther ? 'other report rejected' : '{"success":true}', { status: rejectOther ? 422 : 200 });
    profileBodies.push(JSON.parse(init.body as string));
    const response = await POST(new NextRequest(url, { method: init.method, headers: init.headers, body: init.body }));
    profileStatuses.push(response.status);
    if (loseResponse && response.ok) throw Error('Accepted response lost');
    return response;
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

test('accepted combined response loss reconciles BOTH types without resubmitting a training-only payload', async () => {
  const first = await start(); loseResponse = true;
  expect((await processJob(first, browser)).success).toBe(false);
  expect(profileStatuses).toEqual([200]);
  expect(snapshots).toHaveLength(2);
  const retry = await reclaim(); loseResponse = false;
  expect((await loadCompletedReports(retry)).completedReportTypes).toEqual(new Set(TYPES));
  const result = await processJob(retry, browser); await handleJobResult(retry, result);
  expect(result.success).toBe(true);
  expect(fakeDb.state.jobs[0].status).toBe('COMPLETED');
  expect(profileBodies).toHaveLength(1);
  expect(snapshots).toHaveLength(2);
  expect(acceptedTypes()).toEqual([...TYPES].sort());
});

test('partial worker finalization failure plus another report failure carries both accepted profiles over', async () => {
  const first = await start([...TYPES, 'SPONSOR']); rejectOther = true;
  const update = fakeDb.prisma.bniFetchHistory.update.getMockImplementation()!;
  fakeDb.prisma.bniFetchHistory.update.mockImplementation(async (arg: any) => {
    if (arg.where.reportType === 'MEMBER_TRAINING' && arg.data.success) throw Error('Training finalization failed');
    return update(arg);
  });
  expect((await processJob(first, browser)).success).toBe(false);
  expect(history.find(row => row.reportType === 'MEMBER_TRAINING' && !row.metadata).success).toBe(false);
  const retry = await reclaim(); rejectOther = false;
  const result = await processJob(retry, browser);
  expect(result.success).toBe(true);
  expect(profileBodies).toHaveLength(1);
  expect(vi.mocked(downloadReport).mock.calls.map(call => call[1])).toEqual(['SPONSOR', ...TYPES, 'SPONSOR']);
  expect(snapshots).toHaveLength(2);
});

test('durable profile acceptance outranks late worker rejection fallback rows without deleting any history', async () => {
  const first = await start(); loseResponse = true;
  fakeDb.prisma.bniFetchHistory.update.mockRejectedValue(Error('worker history unavailable'));
  expect((await processJob(first, browser)).success).toBe(false);
  const before = structuredClone(history);
  expect(history.slice(-2).map(row => row.success)).toEqual([false, false]);
  const retry = await reclaim(); loseResponse = false;
  expect((await processJob(retry, browser)).success).toBe(true);
  expect(profileBodies).toHaveLength(1);
  expect(history).toEqual(before);
});

test('app commits both authoritative histories, approved profile snapshots and canonical receipt once; changed payload stays 409', async () => {
  await start();
  const response = await POST(request());
  expect(response.status).toBe(200);
  expect(acceptedTypes()).toEqual([...TYPES].sort());
  expect(profile).toMatchObject({ companyName: 'Accepted Company', productsServices: 'preserved', email: 'synthetic@example.test' });
  expect(snapshots).toHaveLength(2);
  expect(fakeDb.state.jobs[0].resultData).toMatchObject({ commands: { keep: true }, bniWorkerSubmissionReceipts: {
    PROFILE_SYNC: { v: 1, payloadHash: expect.stringMatching(/^[a-f0-9]{64}$/), result: { acceptedReportTypes: [...TYPES], refreshed: 1 } },
  } });
  const before = structuredClone({ history, snapshots, profile, job: fakeDb.state.jobs[0] });
  expect((await POST(request())).status).toBe(200);
  expect((await POST(request({ rosterHtml: ROSTER + '<!-- changed -->' }))).status).toBe(409);
  expect((await POST(request({ rosterHtml: undefined }))).status).toBe(409);
  expect({ history, snapshots, profile, job: fakeDb.state.jobs[0] }).toEqual(before);
});

test.each(['second app history', 'receipt write'])('%s failure rolls back BOTH histories, profile, snapshots and receipt', async failure => {
  await start();
  const before = structuredClone(fakeDb.state.jobs[0]);
  if (failure === 'second app history') {
    const create = fakeDb.prisma.bniFetchHistory.create.getMockImplementation()!;
    fakeDb.prisma.bniFetchHistory.create.mockImplementation(async (arg: any) => {
      expect(activeTransactions).toBe(1);
      if (arg.data.reportType === 'MEMBER_TRAINING') throw Error('Second history unavailable');
      return create(arg);
    });
  } else fakeDb.prisma.bniFetchJob.update.mockRejectedValueOnce(Error('Receipt unavailable'));
  expect((await POST(request())).status).toBe(500);
  expect(history).toEqual([]); expect(snapshots).toEqual([]);
  expect(profile.companyName).toBe('Before');
  expect(fakeDb.state.jobs[0]).toEqual(before);
});

test.each(['CHAPTER_ROSTER', 'MEMBER_TRAINING'] as const)('single %s acceptance authorizes only its submitted type', async type => {
  const job = await start();
  expect((await POST(request(type === 'CHAPTER_ROSTER' ? { trainingHtml: undefined } : { rosterHtml: undefined }))).status).toBe(200);
  expect((await loadCompletedReports(job)).completedReportTypes).toEqual(new Set([type]));
  expect(acceptedTypes()).toEqual([type]);
});

test('late stale attempt cannot append a failure over a newer actual combined acceptance', async () => {
  const first = await start();
  const retry = await reclaim();
  expect((await processJob(retry, browser)).success).toBe(true);
  await handleJobResult(retry, { success: true, results: new Map() });
  const before = structuredClone({ history, snapshots, profile, job: fakeDb.state.jobs[0] });
  fakeDb.prisma.bniFetchHistory.update.mockRejectedValueOnce(Error('old row unavailable'));
  await expect(recordRejectedReportHistory(first, 'MEMBER_TRAINING', 'missing-old-row', 'old response lost')).rejects.toBeInstanceOf(LostClaimError);
  expect({ history, snapshots, profile, job: fakeDb.state.jobs[0] }).toEqual(before);
});

test.each([
  ['RT_LOCK', false], ['RT_LOCK', true], ['candidate', false], ['candidate', true],
] as const)('terminal Slips %s ordinary stamp failure (other report failure=%s) retries to a valid lock', async (kind, otherFailure) => {
  const job = await start(otherFailure ? ['SPONSOR', 'SLIPS_AUDIT'] : ['SLIPS_AUDIT'], true);
  if (kind === 'candidate') {
    job.triggerType = 'MANUAL'; job.rtLockTarget = '2026-10-07';
    fakeDb.state.jobs[0].triggerType = 'MANUAL';
    delete fakeDb.state.jobs[0].resultData.rtLock;
  }
  rejectOther = otherFailure;
  let failed = false;
  fakeDb.prisma.$queryRaw.mockImplementation(async (...args: any[]) => {
    const sql = Array.isArray(args[0]) ? Prisma.sql(args[0], ...args.slice(1)) : args[0];
    if (!failed && sql.text.trimStart().startsWith('UPDATE') && sql.text.includes('"resultData"') &&
      sql.values.some((v: unknown) => typeof v === 'string' && v.includes('slipsMeetingDate'))) {
      failed = true; throw Error('Ordinary stamp write failure');
    }
    return rawQuery(...args);
  });
  const first = await processJob(job, browser);
  expect(failed).toBe(true);
  expect(first.success).toBe(false);
  expect(history.find(row => row.reportType === 'SLIPS_AUDIT').success).toBe(false);
  expect((await loadCompletedReports(job)).completedReportTypes.has('SLIPS_AUDIT')).toBe(false);
  await handleJobResult(job, first);
  expect(fakeDb.state.jobs[0].status).toBe('PENDING');
  vi.setSystemTime(new Date(Date.now() + config.retry.maxDelayMs + 1));
  const retry = (await claimNextJob())!; rejectOther = false;
  if (kind === 'candidate') retry.rtLockTarget = '2026-10-07';
  const result = await processJob(retry, browser); await handleJobResult(retry, result);
  expect(result.success).toBe(true);
  expect(vi.mocked(downloadReport).mock.calls.filter(call => call[1] === 'SLIPS_AUDIT')).toHaveLength(2);
  expect(fakeDb.state.jobs[0].status).toBe('COMPLETED');
  expect(isEffectiveRtLockRow(fakeDb.state.jobs[0].resultData, '2026-10-07')).toBe(true);
});

test.each(['missing download stamp', 'missing persisted lock marker'])('terminal Slips %s cannot authorize a successful history', async failure => {
  const job = await start(['SLIPS_AUDIT'], true);
  if (failure === 'missing download stamp') vi.mocked(downloadReport).mockResolvedValue({
    success: true, reportType: 'SLIPS_AUDIT', slipsOutcome: 'MEETING_COMPLETE',
  });
  else delete fakeDb.state.jobs[0].resultData.rtLock;
  expect((await processJob(job, browser)).success).toBe(false);
  expect(history).toHaveLength(1); expect(history[0].success).toBe(false);
  expect((await loadCompletedReports(job)).completedReportTypes.has('SLIPS_AUDIT')).toBe(false);
});

test('terminal Slips lost stamp claim propagates without finalizing or appending fallback history', async () => {
  const job = await start(['SLIPS_AUDIT'], true);
  fakeDb.prisma.$queryRaw.mockImplementation(async (...args: any[]) => {
    const sql = Array.isArray(args[0]) ? Prisma.sql(args[0], ...args.slice(1)) : args[0];
    if (sql.text.trimStart().startsWith('UPDATE') && sql.text.includes('"resultData"') &&
      sql.values.some((v: unknown) => typeof v === 'string' && v.includes('slipsMeetingDate'))) throw new LostClaimError(job.id);
    return rawQuery(...args);
  });
  await expect(processJob(job, browser)).rejects.toBeInstanceOf(LostClaimError);
  expect(history).toHaveLength(1); expect(history[0].success).toBe(false);
  expect(fakeDb.state.jobs[0].status).toBe('PROCESSING');
});

// Partial-download regressions execute the same processor/route/claim helper as
// combined response loss above. The transport never makes a real HTTP request.
const partialCases = TYPES.flatMap(failedType => [false, true].map(reverse => ({ failedType, reverse })));
test.each(partialCases)('partial $failedType (reverse=$reverse) waits, accepts both once, then skips authoritatively', async ({ failedType, reverse }) => {
  const first = await start(reverse ? [...TYPES].reverse() : TYPES);
  const download = vi.mocked(downloadReport).getMockImplementation()!;
  vi.mocked(downloadReport).mockImplementation(async (...args) => args[1] === failedType
    ? { success: false, reportType: failedType, htmlContent: '<incomplete/>', error: 'Download unavailable' }
    : download(...args));
  const failed = await processJob(first, browser);
  expect(failed.success).toBe(false);
  expect([...failed.results.values()].every(result => !result.success)).toBe(true);
  expect(profileBodies).toEqual([]); expect(snapshots).toEqual([]); expect(acceptedTypes()).toEqual([]);
  expect(fakeDb.state.jobs[0].resultData).not.toHaveProperty('bniWorkerSubmissionReceipts');
  expect((await loadCompletedReports(first)).completedReportTypes.size).toBe(0);
  await handleJobResult(first, failed);
  vi.setSystemTime(new Date(Date.now() + config.retry.maxDelayMs + 1));
  const second = (await claimNextJob())!;
  vi.mocked(downloadReport).mockImplementation(download);
  const successful = await processJob(second, browser);
  expect(successful.success).toBe(true);
  expect(profileStatuses).toEqual([200]);
  expect(profileBodies).toEqual([expect.objectContaining({ rosterHtml: ROSTER, trainingHtml: TRAINING })]);
  expect(history.filter(row => row.metadata?.acceptedReportTypes)).toHaveLength(2);
  expect(snapshots).toHaveLength(2);
  const before = structuredClone({ history, snapshots, data: fakeDb.state.jobs[0].resultData });
  const third = await reclaim(3);
  expect((await processJob(third, browser)).success).toBe(true);
  expect(vi.mocked(downloadReport).mock.calls.map(call => call[1])).toEqual([...TYPES, ...TYPES]);
  expect({ history, snapshots, data: fakeDb.state.jobs[0].resultData }).toEqual(before);
  expect(profileBodies).toHaveLength(1);
});

test.each(TYPES)('repeated partial %s failure keeps both retryable until the last successful attempt', async failedType => {
  let job = await start();
  const download = vi.mocked(downloadReport).getMockImplementation()!;
  vi.mocked(downloadReport).mockImplementation(async (...args) => {
    if (args[1] === failedType) throw Error('Repeated download failure');
    return download(...args);
  });
  for (let attempt = 1; attempt <= 2; attempt++) {
    const result = await processJob(job, browser);
    expect(result.success).toBe(false); expect(acceptedTypes()).toEqual([]);
    expect(profileBodies).toEqual([]); expect(snapshots).toEqual([]);
    expect((await loadCompletedReports(job)).completedReportTypes.size).toBe(0);
    await handleJobResult(job, result);
    vi.setSystemTime(new Date(Date.now() + config.retry.maxDelayMs + 1));
    job = (await claimNextJob())!;
    expect(job.claim.attempts).toBe(attempt + 1);
  }
  vi.mocked(downloadReport).mockImplementation(download);
  const result = await processJob(job, browser); await handleJobResult(job, result);
  expect(result.success).toBe(true); expect(fakeDb.state.jobs[0].status).toBe('COMPLETED');
  expect(profileStatuses).toEqual([200]); expect(snapshots).toHaveLength(2);
  expect(history.filter(row => row.metadata?.acceptedReportTypes)).toHaveLength(2);
  expect(vi.mocked(downloadReport)).toHaveBeenCalledTimes(6);
});

test.each(TYPES.flatMap(type => [undefined, ''].map(html => ({ type, html }))))('successful $type download with HTML=$html cannot submit an incomplete job', async ({ type, html }) => {
  const job = await start();
  const download = vi.mocked(downloadReport).getMockImplementation()!;
  vi.mocked(downloadReport).mockImplementation(async (...args) => args[1] === type
    ? { success: true, reportType: type, htmlContent: html } : download(...args));
  expect((await processJob(job, browser)).success).toBe(false);
  expect(profileBodies).toEqual([]); expect(acceptedTypes()).toEqual([]); expect(snapshots).toEqual([]);
  expect((await loadCompletedReports(job)).completedReportTypes.size).toBe(0);
});

test.each(TYPES)('actual processor supports genuine single-type %s jobs', async type => {
  const job = await start([type]);
  expect((await processJob(job, browser)).success).toBe(true);
  expect(profileStatuses).toEqual([200]); expect(acceptedTypes()).toEqual([type, type]);
  expect(history.filter(row => row.metadata?.acceptedReportTypes)).toHaveLength(1);
  expect(profileBodies[0]).toEqual(expect.objectContaining(type === 'CHAPTER_ROSTER' ? { rosterHtml: ROSTER } : { trainingHtml: TRAINING }));
  expect(profileBodies[0]).not.toHaveProperty(type === 'CHAPTER_ROSTER' ? 'trainingHtml' : 'rosterHtml');
  expect((await processJob(await reclaim(), browser)).success).toBe(true);
  expect(profileBodies).toHaveLength(1);
});

test.each(TYPES)('historical incomplete %s acceptance remains unchanged and cannot authorize the missing profile', async type => {
  const job = await start();
  expect((await POST(request(type === 'CHAPTER_ROSTER' ? { trainingHtml: undefined } : { rosterHtml: undefined }))).status).toBe(200);
  const receipt = structuredClone(fakeDb.state.jobs[0].resultData);
  const accepted = structuredClone(history);
  const beforeSnapshots = structuredClone(snapshots);
  expect((await processJob(job, browser)).success).toBe(false);
  expect(profileBodies).toEqual([]);
  expect(fakeDb.state.jobs[0].resultData).toEqual(receipt);
  expect(history.filter(row => row.success)).toEqual(accepted);
  expect(snapshots).toEqual(beforeSnapshots);
  expect((await loadCompletedReports(job)).completedReportTypes).toEqual(new Set([type]));
  expect((await POST(request())).status).toBe(409);
  expect(fakeDb.state.jobs[0].resultData).toEqual(receipt);
});

test('legacy combined receipt without per-type histories is neither inferred nor repaired', async () => {
  const job = await start();
  expect((await POST(request())).status).toBe(200);
  // Seed the old shape: combined receipt, roster-only success, no submitted-type metadata.
  history = history.filter(row => row.reportType === 'CHAPTER_ROSTER');
  delete history[0].metadata;
  delete fakeDb.state.jobs[0].resultData.bniWorkerSubmissionReceipts.PROFILE_SYNC.result.acceptedReportTypes;
  const before = structuredClone({ data: fakeDb.state.jobs[0].resultData, accepted: history, snapshots, profile });
  expect((await processJob(job, browser)).success).toBe(false);
  expect((await loadCompletedReports(job)).completedReportTypes).toEqual(new Set(['CHAPTER_ROSTER']));
  expect(profileBodies).toEqual([]);
  expect({ data: fakeDb.state.jobs[0].resultData, accepted: history.filter(row => row.success), snapshots, profile }).toEqual(before);
});

test('expiry at profile transport is rejected by actual route and a fresh claim accepts both', async () => {
  const first = await start();
  const transport = vi.mocked(fetch).getMockImplementation()!;
  vi.mocked(fetch).mockImplementationOnce(async (...args) => {
    vi.setSystemTime(new Date(Date.now() + config.lockTimeoutMs + 1));
    return transport(...args);
  });
  expect((await processJob(first, browser)).success).toBe(false);
  expect(profileStatuses).toEqual([409]); expect(acceptedTypes()).toEqual([]); expect(snapshots).toEqual([]);
  await releaseStaleJobs(); const retry = (await claimNextJob())!;
  expect((await processJob(retry, browser)).success).toBe(true);
  expect(profileStatuses).toEqual([409, 200]); expect(snapshots).toHaveLength(2);
});

test('claim expiry after a partial download cannot append fallback history or accept profiles', async () => {
  const job = await start();
  const download = vi.mocked(downloadReport).getMockImplementation()!;
  vi.mocked(downloadReport).mockImplementation(async (...args) => {
    if (args[1] === 'MEMBER_TRAINING') vi.setSystemTime(new Date(Date.now() + config.lockTimeoutMs + 1));
    return download(...args);
  });
  await expect(processJob(job, browser)).rejects.toBeInstanceOf(LostClaimError);
  expect(profileBodies).toEqual([]); expect(snapshots).toEqual([]); expect(acceptedTypes()).toEqual([]);
  expect(history).toHaveLength(1); expect(history[0].success).toBe(false);
});

test('reclaimed partial attempt cannot submit or append history over the new profile owner', async () => {
  const old = await start();
  const download = vi.mocked(downloadReport).getMockImplementation()!;
  vi.mocked(downloadReport).mockImplementation(async (...args) => args[1] === 'MEMBER_TRAINING'
    ? { success: false, reportType: 'MEMBER_TRAINING', error: 'Training unavailable' } : download(...args));
  expect((await processJob(old, browser)).success).toBe(false);
  const retry = await reclaim();
  vi.mocked(downloadReport).mockImplementation(download);
  const before = structuredClone({ history, data: fakeDb.state.jobs[0].resultData });
  await expect(processJob(old, browser)).rejects.toBeInstanceOf(LostClaimError);
  expect({ history, data: fakeDb.state.jobs[0].resultData }).toEqual(before);
  expect(profileBodies).toEqual([]);
  expect((await processJob(retry, browser)).success).toBe(true);
  expect(profileStatuses).toEqual([200]); expect(snapshots).toHaveLength(2);
});

test.each(TYPES)('single-type %s missing HTML also stays retryable without a POST', async type => {
  const job = await start([type]);
  vi.mocked(downloadReport).mockResolvedValue({ success: true, reportType: type });
  expect((await processJob(job, browser)).success).toBe(false);
  expect(profileBodies).toEqual([]); expect(acceptedTypes()).toEqual([]);
  expect(history).toHaveLength(1); expect(history[0].success).toBe(false);
});

// Ordinary report acceptance uses the actual canonical claim helper; data
// import is injected, with one application history per accepted logical report.
// This is processor/receipt/lock composition, not a submit-route or SQL proof.
function reportAcceptanceTransport() {
  const calls: BniReportType[] = [];
  const submittedStamps: any[] = [];
  let loseSlipsResponse = false;
  let duplicateSlipsResponse = false;
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string);
    calls.push(body.reportType);
    if (body.reportType === 'SPONSOR' && rejectOther) return new Response('other report failed', { status: 422 });
    try {
      if (body.reportType === 'SLIPS_AUDIT') submittedStamps.push(structuredClone(fakeDb.state.jobs[0].resultData.rtLock));
      const accepted = await withClaimedBniSubmission({ jobId: body.jobId, workerId: body.workerId, claim: body.claim,
        reportType: body.reportType, expectedReportTypes: [body.reportType], payload: { htmlContent: body.htmlContent },
      }, async ({ tx, job }) => {
        await tx.bniFetchHistory.create({ data: { chapterId: job.chapterId, jobId: job.id, reportType: body.reportType,
          reportMonth: '2026-10', startedAt: new Date(), success: true, metadata: { injectedReportImport: true } } });
        // The actual helper persists this accepted import result and canonical
        // v1 payload hash in the same claimed transaction.
        return { success: true, recalculate: body.reportType, response: { success: true },
          alert: { chapterId: job.chapterId, reportType: body.reportType } };
      });
      if (body.reportType === 'SLIPS_AUDIT' && duplicateSlipsResponse) {
        const replay = await withClaimedBniSubmission({ jobId: body.jobId, workerId: body.workerId, claim: body.claim,
          reportType: body.reportType, expectedReportTypes: [body.reportType], payload: { htmlContent: body.htmlContent },
        }, async () => { throw Error('Duplicate receipt must not re-import'); });
        expect(replay.replayed).toBe(true); expect(replay.result).toEqual(accepted.result);
      }
      if (body.reportType === 'SLIPS_AUDIT' && loseSlipsResponse) throw Error('Accepted import response lost');
      return new Response(JSON.stringify(accepted.result));
    } catch (error) {
      if (isInternalBniSubmissionError(error)) return new Response(error.message, { status: error.status });
      throw error;
    }
  }));
  return { calls, submittedStamps, loseResponse: () => { loseSlipsResponse = true; }, duplicate: () => { duplicateSlipsResponse = true; } };
}
function importedDownloads() {
  const download = vi.mocked(downloadReport).getMockImplementation()!;
  vi.mocked(downloadReport).mockImplementation(async (...args) => args[1] === 'SLIPS_AUDIT'
    ? { success: true, reportType: 'SLIPS_AUDIT', htmlContent: '<slips/>', slipsOutcome: 'IMPORTED', slipsMeetingDate: '2026-10-07' }
    : download(...args));
}
function failStampOnce(failure: 'ordinary' | 'lost' | 'expired') {
  let failed = false;
  fakeDb.prisma.$queryRaw.mockImplementation(async (...args: any[]) => {
    const sql = Array.isArray(args[0]) ? Prisma.sql(args[0], ...args.slice(1)) : args[0];
    if (!failed && sql.text.trimStart().startsWith('UPDATE') && sql.text.includes('"resultData"') &&
      sql.values.some((v: unknown) => typeof v === 'string' && v.includes('slipsMeetingDate'))) {
      failed = true;
      if (failure === 'ordinary') throw Error('Ordinary stamp write failure');
      if (failure === 'lost') throw new LostClaimError(JOB);
      vi.setSystemTime(new Date(Date.now() + config.lockTimeoutMs + 1));
    }
    return rawQuery(...args);
  });
  return () => failed;
}

test.each(['RT_LOCK', 'candidate'] as const)('IMPORTED %s failed stamp plus other failure retries PALMS+SLIPS to valid lock', async kind => {
  const job = await start(['PALMS', 'SLIPS_AUDIT', 'SPONSOR'], true);
  if (kind === 'candidate') {
    job.triggerType = 'MANUAL'; job.rtLockTarget = '2026-10-07';
    fakeDb.state.jobs[0].triggerType = 'MANUAL'; delete fakeDb.state.jobs[0].resultData.rtLock;
  }
  importedDownloads(); const transport = reportAcceptanceTransport();
  rejectOther = true; const failed = failStampOnce('ordinary');
  const result = await processJob(job, browser);
  expect(failed()).toBe(true); expect(result.success).toBe(false);
  expect(transport.calls).toEqual(['PALMS', 'SPONSOR']);
  expect(history.filter(row => row.reportType === 'SLIPS_AUDIT').every(row => !row.success)).toBe(true);
  expect(fakeDb.state.jobs[0].resultData.bniWorkerSubmissionReceipts).not.toHaveProperty('SLIPS_AUDIT');
  expect((await loadCompletedReports(job)).completedReportTypes.has('SLIPS_AUDIT')).toBe(false);
  await handleJobResult(job, result);
  vi.setSystemTime(new Date(Date.now() + config.retry.maxDelayMs + 1));
  const retry = (await claimNextJob())!; rejectOther = false;
  if (kind === 'candidate') retry.rtLockTarget = '2026-10-07';
  const successful = await processJob(retry, browser); await handleJobResult(retry, successful);
  expect(successful.success).toBe(true); expect(fakeDb.state.jobs[0].status).toBe('COMPLETED');
  expect(transport.submittedStamps).toEqual([expect.objectContaining({ slipsMeetingDate: '2026-10-07', slipsOutcome: 'IMPORTED' })]);
  expect(vi.mocked(downloadReport).mock.calls.map(call => call[1])).toEqual(['PALMS', 'SPONSOR', 'SLIPS_AUDIT', 'SPONSOR', 'SLIPS_AUDIT']);
  expect(isEffectiveRtLockRow(fakeDb.state.jobs[0].resultData, '2026-10-07')).toBe(true);
  expect(history.filter(row => row.reportType === 'SLIPS_AUDIT' && row.metadata?.injectedReportImport)).toHaveLength(1);
});

test.each(['missing stamp', 'persisted marker false'] as const)('IMPORTED %s blocks submit and successful history', async failure => {
  const job = await start(['SLIPS_AUDIT'], true); importedDownloads();
  const transport = reportAcceptanceTransport();
  if (failure === 'missing stamp') vi.mocked(downloadReport).mockResolvedValue({
    success: true, reportType: 'SLIPS_AUDIT', htmlContent: '<slips/>', slipsOutcome: 'IMPORTED',
  });
  else delete fakeDb.state.jobs[0].resultData.rtLock;
  expect((await processJob(job, browser)).success).toBe(false);
  expect(transport.calls).toEqual([]); expect(history).toHaveLength(1); expect(history[0].success).toBe(false);
  expect((await loadCompletedReports(job)).completedReportTypes.size).toBe(0);
});

test.each(['lost', 'expired'] as const)('IMPORTED %s stamp claim has no submission or fallback', async failure => {
  const job = await start(['SLIPS_AUDIT'], true); importedDownloads();
  const transport = reportAcceptanceTransport(); const failed = failStampOnce(failure);
  await expect(processJob(job, browser)).rejects.toBeInstanceOf(LostClaimError);
  expect(failed()).toBe(true); expect(transport.calls).toEqual([]);
  expect(history).toHaveLength(1); expect(history[0].success).toBe(false);
  expect(fakeDb.state.jobs[0].resultData.rtLock).not.toHaveProperty('slipsMeetingDate');
});

test('IMPORTED accepted response loss retains the stamped receipt and canonical duplicate acceptance', async () => {
  const first = await start(['PALMS', 'SLIPS_AUDIT'], true); importedDownloads();
  const transport = reportAcceptanceTransport(); transport.loseResponse();
  // Force late rejection fallback so retry re-reads. The existing replay path
  // must remain exactly-once, even if worker history finalization is unavailable.
  fakeDb.prisma.bniFetchHistory.update.mockRejectedValue(Error('History unavailable'));
  expect((await processJob(first, browser)).success).toBe(false);
  const receipt = structuredClone(fakeDb.state.jobs[0].resultData.bniWorkerSubmissionReceipts.SLIPS_AUDIT);
  const retry = await reclaim();
  // Existing lock retry logic discards earlier receipts on a fresh re-read;
  // exercise duplicate acceptance directly through the unmodified claim helper
  // before retry. This does not reset or mutate the accepted receipt.
  const replay = await withClaimedBniSubmission({ jobId: JOB, workerId: config.workerId, reportType: 'SLIPS_AUDIT',
    expectedReportTypes: ['SLIPS_AUDIT'], payload: { htmlContent: '<slips/>' },
  }, async () => { throw Error('Duplicate receipt must not re-import'); });
  expect(replay.replayed).toBe(true);
  expect(fakeDb.state.jobs[0].resultData.bniWorkerSubmissionReceipts.SLIPS_AUDIT).toEqual(receipt);
  expect(history.filter(row => row.reportType === 'SLIPS_AUDIT' && row.metadata?.injectedReportImport)).toHaveLength(1);
  expect(retry.claim.attempts).toBe(2);
});

test.each(['RT_LOCK', 'candidate'] as const)('IMPORTED %s duplicate receipt response finalizes only after persisted stamp and reaches valid lock', async kind => {
  const job = await start(['PALMS', 'SLIPS_AUDIT'], true);
  if (kind === 'candidate') {
    job.triggerType = 'MANUAL'; job.rtLockTarget = '2026-10-07';
    fakeDb.state.jobs[0].triggerType = 'MANUAL'; delete fakeDb.state.jobs[0].resultData.rtLock;
  }
  importedDownloads(); const transport = reportAcceptanceTransport(); transport.duplicate();
  const result = await processJob(job, browser); await handleJobResult(job, result);
  expect(result.success).toBe(true);
  expect(transport.submittedStamps).toEqual([expect.objectContaining({ slipsMeetingDate: '2026-10-07', slipsOutcome: 'IMPORTED' })]);
  expect(history.filter(row => row.reportType === 'SLIPS_AUDIT' && row.metadata?.injectedReportImport)).toHaveLength(1);
  expect(isEffectiveRtLockRow(fakeDb.state.jobs[0].resultData, '2026-10-07')).toBe(true);
});

test('manual IMPORTED without a lock target keeps ordinary submission semantics', async () => {
  const job = await start(['SLIPS_AUDIT']);
  vi.mocked(downloadReport).mockResolvedValue({ success: true, reportType: 'SLIPS_AUDIT', htmlContent: '<manual/>', slipsOutcome: 'IMPORTED' });
  expect((await processJob(job, browser)).success).toBe(true);
  expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
  expect(history[0].success).toBe(true);
  expect(fakeDb.state.jobs[0].resultData).not.toHaveProperty('rtLock');
});
