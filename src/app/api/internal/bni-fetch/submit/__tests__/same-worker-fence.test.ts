// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any */
// Real processor, both POST routes, canonical receipts and claim fences. Only
// browser/transport, persistence, capture storage and downstream scoring I/O are injected.
import { afterAll, afterEach, beforeEach, expect, test, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { type BniReportType } from '@prisma/client';
vi.hoisted(() => { vi.stubEnv('WORKER_API_KEY', 's31-s21-composition-key'); });
vi.mock('@/lib/prisma', async () => ({ prisma: (await import('@/../worker/src/__tests__/helpers/fake-job-db')).fakeDb.prisma }));
vi.mock('@/../worker/src/db/prisma', async () => ({ prisma: (await import('@/../worker/src/__tests__/helpers/fake-job-db')).fakeDb.prisma }));
vi.mock('@/../worker/src/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('@/../worker/src/browser/manager', () => ({ BrowserManager: class {} }));
vi.mock('@/../worker/src/browser/bni-login', () => ({ loginToBniConnect: vi.fn(async () => ({ success: true })), isSessionValid: vi.fn(async () => true) }));
vi.mock('@/../worker/src/browser/report-download', () => ({ downloadReport: vi.fn() }));
vi.mock('@/../worker/src/crypto/credentials', () => ({ decryptCredentials: () => ({ username: 'synthetic', password: 'synthetic' }) }));
vi.mock('@/lib/import/s2-1-sponsor-retention', () => ({ retainFailedSponsorHtml: vi.fn() }));
vi.mock('@/lib/scoring/calculator', () => ({ recalculateAllScores: vi.fn(async () => undefined), getRolling6Months: () => ['2026-10'] }));
vi.mock('@/lib/bni-fetch-alerts', () => ({ checkFetchTransitionAndAlert: vi.fn(async () => undefined) }));
import { fakeDb, KRONOS_CHAPTER, rtLockJob } from '@/../worker/src/__tests__/helpers/fake-job-db';
import { config } from '@/../worker/src/config';
import { downloadReport } from '@/../worker/src/browser/report-download';
import { claimNextJob, releaseStaleJobs, LostClaimError, type ClaimedJob } from '@/../worker/src/queue/poller';
import { processJob, handleJobResult } from '@/../worker/src/queue/processor';
import type { BrowserManager } from '@/../worker/src/browser/manager';
import { retainFailedSponsorHtml } from '@/lib/import/s2-1-sponsor-retention';
import { POST as submit } from '../route';
import { POST as submitProfile } from '../../submit-profile/route';

const JOB = '41111111-1111-4111-8111-111111111111', CHAPTER = '42222222-2222-4222-8222-222222222222';
const NOW = new Date('2026-10-06T16:21:00Z'); // after this meeting's R&T cutoff
const PROFILES = ['CHAPTER_ROSTER', 'MEMBER_TRAINING'] as const;
const ROSTER = '<table><tr valign="top" align="left"><td colspan="2">Person0001 Example</td><td>Category</td><td>Accepted Company</td><td>123</td></tr></table>';
const TRAINING = '<table><tr valign="top" align="left"><td colspan="2">Person0001 Example</td><td>x</td><td>x</td><td>x</td><td>01/06/20</td><td>123</td><td>synthetic@example.test</td></tr></table>';
const SPONSOR = '<!-- SPONSOR REPORT --><!-- BNI_CONNECT_ACTIVE_CHAPTER=Fixture Chapter --><table id="__bookmark_1"><tr><th>Sponsor Name</th><th>Total Members Sponsored</th></tr><tr id="__TOC_1"><td>Person0001 Example</td><td>7</td></tr></table>';
const WRONG = '<html><body>Wrong report from rejected extraction ' + 'synthetic diagnostic '.repeat(12) + '</body></html>';
const browser = { getPage: async () => ({}) } as unknown as BrowserManager;
const transaction = fakeDb.prisma.$transaction.getMockImplementation()!;
const rawQuery = fakeDb.prisma.$queryRaw.getMockImplementation()!;
const jobUpdate = fakeDb.prisma.bniFetchJob.update.getMockImplementation()!;
let history: any[], snapshots: any[], activities: any[], profile: any, seq: number;
let sent: any[], statuses: number[], loseProfileResponse: boolean, loseSponsorResponse: boolean;
let expireDuringCapture: boolean;
const row = () => fakeDb.state.jobs[0];
const ordinary = () => row().resultData.bniWorkerSubmissionReceipts ?? {};
const diagnostic = () => row().resultData.bniWorkerSponsorDiagnosticReceipts;

async function start(types: readonly BniReportType[] = ['SPONSOR', ...PROFILES], lock = false): Promise<ClaimedJob> {
  fakeDb.state.jobs.push({ ...rtLockJob({ id: JOB, chapterId: CHAPTER, status: 'PENDING' }),
    chapter: { ...KRONOS_CHAPTER, id: CHAPTER, name: 'Fixture Chapter' }, reportTypes: [...types],
    scheduledFor: NOW, reportMonth: '2026-10', triggeredBy: 'BNI_WORKER',
    ...(lock ? { resultData: { rtLock: { v: 1, meetingDate: '2026-10-07', role: 'LOCK', seq: 1 },
      bniWorkerSubmissionReceipts: { PALMS: { result: { success: true } } } } }
      : { triggerType: 'MANUAL', resultData: { untouched: { preserved: true } } }),
  });
  const job = await claimNextJob(); expect(job).not.toBeNull(); return job!;
}
async function retry(expectedAttempt = 2) {
  vi.setSystemTime(Date.now() + config.lockTimeoutMs + 1); await releaseStaleJobs();
  const job = (await claimNextJob())!; expect(job.claim.attempts).toBe(expectedAttempt); return job;
}
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(NOW); vi.clearAllMocks(); fakeDb.reset();
  history = []; snapshots = []; activities = []; seq = 0; sent = []; statuses = [];
  loseProfileResponse = false; loseSponsorResponse = false; expireDuringCapture = false;
  profile = { id: 'synthetic-profile', memberId: 'member-1', companyName: 'Before', productsServices: 'preserved', updatedAt: new Date('2026-10-01') };
  config.api.workerApiKey = 's31-s21-composition-key';
  fakeDb.prisma.$queryRaw.mockImplementation(rawQuery);
  fakeDb.prisma.bniFetchJob.update.mockImplementation(jobUpdate);
  fakeDb.prisma.bniFetchJob.findUnique.mockImplementation(async ({ where }: any) => structuredClone(fakeDb.state.jobs.find(j => j.id === where.id) ?? null));
  fakeDb.prisma.$transaction.mockImplementation(async (fn: any) => {
    const saved = structuredClone({ history, snapshots, activities, profile });
    try { return await transaction(fn); }
    catch (error) { ({ history, snapshots, activities, profile } = saved); throw error; }
  });
  fakeDb.prisma.chapter = { findUnique: async () => ({ ...KRONOS_CHAPTER, id: CHAPTER, name: 'Fixture Chapter' }) };
  fakeDb.prisma.bniCredential = { findUnique: async () => ({ id: 'synthetic-credential' }), update: async () => ({}) };
  fakeDb.prisma.member = { findMany: async () => [{ id: 'member-1', firstName: 'Person0001', lastName: 'Example', email: 'synthetic@example.test', bniConnectId: null }] };
  fakeDb.prisma.memberProfile = {
    findUnique: async () => structuredClone(profile),
    upsert: async ({ update }: any) => { Object.assign(profile, update, { updatedAt: new Date() }); return structuredClone(profile); },
  };
  fakeDb.prisma.profileSnapshot = { create: async ({ data }: any) => { const value = { id: `snapshot-${snapshots.length + 1}`, ...data }; snapshots.push(value); return value; } };
  fakeDb.prisma.rawActivityData = {
    findFirst: async () => activities[0] ?? null,
    create: async ({ data }: any) => { const value = { id: 'activity-1', ...JSON.parse(JSON.stringify(data)) }; activities.push(value); return value; },
    updateMany: async () => ({ count: 1 }), update: async () => { throw Error('Unexpected duplicate activity update'); },
  };
  fakeDb.prisma.bniFetchHistory = {
    findMany: async () => structuredClone([...history].sort((a, b) => +b.createdAt - +a.createdAt || b.seq - a.seq)),
    findFirst: async () => history.at(-1) ?? null,
    create: vi.fn(async ({ data }: any) => { const value = { id: `history-${++seq}`, seq, createdAt: new Date(), ...data }; history.push(value); return structuredClone(value); }),
    update: vi.fn(async ({ where, data }: any) => {
      const value = history.find(h => Object.entries(where).every(([key, v]) => h[key] === v));
      if (!value) throw Error('Exact history identity mismatch'); Object.assign(value, data); return structuredClone(value);
    }),
  };
  vi.mocked(retainFailedSponsorHtml).mockImplementation(async () => {
    if (expireDuringCapture) vi.setSystemTime(Date.now() + config.lockTimeoutMs + 1);
    return { status: 'saved', captureId: 'synthetic-capture', sha256: 'a'.repeat(64), bytes: WRONG.length, expiresAt: '2026-10-22T00:00:00Z' };
  });
  vi.mocked(downloadReport).mockImplementation(async (_page, reportType) => ({ success: true, reportType,
    ...(reportType === 'SLIPS_AUDIT' ? { slipsMeetingDate: '2026-10-07', slipsOutcome: 'MEETING_COMPLETE' as const }
      : { htmlContent: reportType === 'SPONSOR' ? SPONSOR : reportType === 'CHAPTER_ROSTER' ? ROSTER : TRAINING }),
  }));
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string); sent.push(body);
    const route = url.endsWith('/submit-profile') ? submitProfile : submit;
    const response = await route(new NextRequest(url, { method: init.method, headers: init.headers, body: init.body }));
    statuses.push(response.status);
    if ((body.rosterHtml && loseProfileResponse) || (body.reportType === 'SPONSOR' && !body.diagnosticOnly && loseSponsorResponse)) throw Error('Synthetic accepted response lost');
    return response;
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
afterAll(() => { vi.unstubAllEnvs(); });

function claimOfCurrentRow() {
  const current = row();
  return { id: current.id, lockedBy: current.lockedBy, lockedAtMs: +current.lockedAt, attempts: current.attempts };
}
async function postBody(kind: 'PROFILE' | 'SPONSOR' | 'PALMS' | 'SLIPS_AUDIT' | 'diagnostic', claim: unknown) {
  const body = { jobId: JOB, workerId: config.workerId, claim,
    ...(kind === 'PROFILE' ? { chapterId: CHAPTER, rosterHtml: ROSTER, trainingHtml: TRAINING }
      : { reportType: kind === 'diagnostic' ? 'SPONSOR' : kind, htmlContent: kind === 'diagnostic' ? WRONG : SPONSOR,
        reportMonth: '2026-10', ...(kind === 'diagnostic' ? { diagnosticOnly: true } : {}) }) };
  return (kind === 'PROFILE' ? submitProfile : submit)(new NextRequest('http://127.0.0.1:1', {
    method: 'POST', headers: { 'x-api-key': 's31-s21-composition-key', 'content-type': 'application/json' }, body: JSON.stringify(body),
  }));
}

// Reclaim while the captured request is delayed at the actual transport boundary.
// Re-reading current job fields here would admit the stale attempt again.
test.each([
  ['PROFILE', 1], ['PROFILE', 17], ['PROFILE', 300001],
  ['SPONSOR', 1], ['SPONSOR', 17], ['SPONSOR', 300001],
] as const)('same-worker delayed %s is fenced after reclaim (extra delay %s ms)', async (kind, extraDelay) => {
    const first = await start(kind === 'PROFILE' ? PROFILES : ['SPONSOR']);
    const dispatch = vi.mocked(fetch).getMockImplementation()!;
    let second: ClaimedJob | undefined;
    vi.mocked(fetch).mockImplementationOnce(async (...args) => {
      vi.setSystemTime(Date.now() + extraDelay);
      second = await retry();
      return dispatch(...args);
    });
    const result = await processJob(first, browser);
    const stale = { status: statuses.at(-1), success: result.success, snapshots: snapshots.length,
      activities: activities.length, successfulHistory: history.filter(h => h.success).length,
      receipts: Object.keys(ordinary()), originalClaim: sent.at(-1).claim, currentClaim: second!.claim };
    await expect(handleJobResult(first, result)).rejects.toBeInstanceOf(LostClaimError);
    const downloadsBeforeRetry = vi.mocked(downloadReport).mock.calls.length;
    expect((await processJob(second!, browser)).success).toBe(true);
    const retryDownloads = vi.mocked(downloadReport).mock.calls.length - downloadsBeforeRetry;
    console.info('SAME_WORKER_FENCE_OBSERVATION', JSON.stringify({ kind, extraDelay, stale, retryDownloads }));
    expect(stale).toMatchObject({ status: 409, success: false, snapshots: 0, activities: 0, successfulHistory: 0, receipts: [] });
    expect(stale.originalClaim).toEqual(first.claim);
    expect(diagnostic()).toBeUndefined();
    expect(retryDownloads).toBe(kind === 'PROFILE' ? 2 : 1);
    expect(snapshots).toHaveLength(kind === 'PROFILE' ? 2 : 0);
    expect(activities).toHaveLength(kind === 'SPONSOR' ? 1 : 0);
    expect(ordinary()).toHaveProperty(kind === 'PROFILE' ? 'PROFILE_SYNC' : 'SPONSOR');
});

test.each(['PALMS', 'SLIPS_AUDIT', 'diagnostic'] as const)('%s processor transports the original claim across a same-worker reclaim', async kind => {
  const first = await start([kind === 'diagnostic' ? 'SPONSOR' : kind]);
  vi.mocked(downloadReport).mockResolvedValueOnce(kind === 'diagnostic'
    ? { success: false, reportType: 'SPONSOR', error: 'Rejected extraction', rejectedSponsorHtml: WRONG }
    : { success: true, reportType: kind, htmlContent: SPONSOR });
  const dispatch = vi.mocked(fetch).getMockImplementation()!;
  vi.mocked(fetch).mockImplementationOnce(async (...args) => { await retry(); return dispatch(...args); });
  if (kind === 'diagnostic') await expect(processJob(first, browser)).rejects.toBeInstanceOf(LostClaimError);
  else expect((await processJob(first, browser)).success).toBe(false);
  expect(statuses).toEqual([409]); expect(sent[0].claim).toEqual(first.claim);
  expect(ordinary()).toEqual({}); expect(diagnostic()).toBeUndefined();
  expect(snapshots).toHaveLength(0); expect(activities).toHaveLength(0);
  expect(history.every(h => h.success === false)).toBe(true);
  expect(retainFailedSponsorHtml).not.toHaveBeenCalled();
});

test.each(['PROFILE', 'SPONSOR', 'PALMS', 'SLIPS_AUDIT', 'diagnostic'] as const)('%s rejects invalid original tuples before any callback writes', async kind => {
  await start(['PALMS', 'SLIPS_AUDIT', 'SPONSOR', ...PROFILES]);
  const captured = claimOfCurrentRow();
  const invalid = [undefined, null, {}, 'bad', { ...captured, attempts: 0 },
    { ...captured, attempts: '1' }, { ...captured, attempts: 1.5 }, { ...captured, lockedAtMs: 'bad' },
    { ...captured, lockedAtMs: null }, { ...captured, id: 'another-job' }, { ...captured, lockedBy: 'another-worker' },
    { ...captured, attempts: captured.attempts + 1 }, { ...captured, lockedAtMs: captured.lockedAtMs + 1 }];
  for (const tuple of invalid) {
    expect((await postBody(kind, tuple)).status).toBe(409);
    expect(ordinary()).toEqual({}); expect(diagnostic()).toBeUndefined();
    expect(history).toHaveLength(0); expect(snapshots).toHaveLength(0); expect(activities).toHaveLength(0);
    expect(retainFailedSponsorHtml).not.toHaveBeenCalled();
  }
  // Expiry and different-worker remain independent controls with a valid tuple.
  row().lockedBy = 'replacement-worker';
  expect((await postBody(kind, captured)).status).toBe(409);
  row().lockedBy = captured.lockedBy;
  vi.setSystemTime(Date.now() + config.lockTimeoutMs + 1);
  expect((await postBody(kind, captured)).status).toBe(409);
  expect(history).toHaveLength(0); expect(snapshots).toHaveLength(0); expect(activities).toHaveLength(0);
});

test.each(['PROFILE', 'SPONSOR'] as const)('%s canonical accepted receipt replays across claims and after completion without mutations', async kind => {
  const first = await start(kind === 'PROFILE' ? PROFILES : ['SPONSOR']);
  expect((await postBody(kind, first.claim)).status).toBe(200);
  const accepted = JSON.stringify({ resultData: row().resultData, history, snapshots, activities });
  const second = await retry();
  for (const tuple of [second.claim, first.claim, undefined, { attempts: 'bad' }]) {
    expect((await postBody(kind, tuple)).status).toBe(200);
    expect(JSON.stringify({ resultData: row().resultData, history, snapshots, activities })).toBe(accepted);
  }
  row().status = 'COMPLETED'; row().lockedBy = null; row().lockedAt = null;
  expect((await postBody(kind, undefined)).status).toBe(200);
  expect(JSON.stringify({ resultData: row().resultData, history, snapshots, activities })).toBe(accepted);
});

test('matching diagnostic still needs the exact live attempt; normal import receipt remains independent', async () => {
  const first = await start(['SPONSOR']);
  expect((await postBody('diagnostic', first.claim)).status).toBe(200);
  const previous = JSON.stringify(diagnostic());
  const second = await retry();
  for (const tuple of [first.claim, undefined, {}]) expect((await postBody('diagnostic', tuple)).status).toBe(409);
  expect(retainFailedSponsorHtml).toHaveBeenCalledTimes(1);
  expect((await postBody('diagnostic', second.claim)).status).toBe(200);
  expect(JSON.stringify(diagnostic())).toBe(previous);
  expect((await postBody('SPONSOR', second.claim)).status).toBe(200);
  expect(activities).toHaveLength(1); expect(ordinary()).toHaveProperty('SPONSOR');
  expect(JSON.stringify(diagnostic())).toBe(previous);
  vi.setSystemTime(Date.now() + config.lockTimeoutMs + 1);
  expect((await postBody('diagnostic', second.claim)).status).toBe(409);
  expect((await postBody('SPONSOR', undefined)).status).toBe(200);
});

