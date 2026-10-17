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
import { isEffectiveRtLockRow } from '@/../worker/src/queue/rt-lock';
import type { BrowserManager } from '@/../worker/src/browser/manager';
import { retainFailedSponsorHtml } from '@/lib/import/s2-1-sponsor-retention';
import { recalculateAllScores } from '@/lib/scoring/calculator';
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
let diagnosticClaim: ClaimedJob['claim'];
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
  const job = await claimNextJob(); expect(job).not.toBeNull(); diagnosticClaim = job!.claim; return job!;
}
async function retry(expectedAttempt = 2) {
  vi.setSystemTime(Date.now() + config.lockTimeoutMs + 1); await releaseStaleJobs();
  const job = (await claimNextJob())!; expect(job.claim.attempts).toBe(expectedAttempt); return job;
}
async function diagnosticPost() {
  return submit(new NextRequest('http://127.0.0.1:1/api/internal/bni-fetch/submit', {
    method: 'POST', headers: { 'x-api-key': 's31-s21-composition-key', 'content-type': 'application/json' },
    body: JSON.stringify({ jobId: JOB, workerId: config.workerId, claim: diagnosticClaim, reportMonth: '2026-10', reportType: 'SPONSOR', htmlContent: WRONG, diagnosticOnly: true }),
  }));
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

test.each([
  ['CHAPTER_ROSTER', false], ['MEMBER_TRAINING', false], ['CHAPTER_ROSTER', true], ['MEMBER_TRAINING', true],
] as const)('diagnostic then real import composes with failed %s profile (reverse request=%s) and combined response-loss retry', async (failedType, reverse) => {
  const types: BniReportType[] = ['SPONSOR', ...PROFILES]; if (reverse) types.reverse();
  const first = await start(types);
  const download = vi.mocked(downloadReport).getMockImplementation()!;
  vi.mocked(downloadReport).mockImplementation(async (...args) => args[1] === 'SPONSOR'
    ? { success: false, reportType: 'SPONSOR', error: 'Rejected extraction', rejectedSponsorHtml: WRONG }
    : args[1] === failedType ? { success: false, reportType: failedType, error: 'Partial profile failure' } : download(...args));
  expect((await processJob(first, browser)).success).toBe(false);
  expect(sent).toEqual([expect.objectContaining({ reportType: 'SPONSOR', diagnosticOnly: true })]);
  expect(ordinary()).toEqual({}); expect(diagnostic()).toHaveProperty('SPONSOR');
  expect(snapshots).toHaveLength(0); expect(activities).toHaveLength(0);
  expect(history.every(h => !h.success)).toBe(true);
  vi.mocked(downloadReport).mockImplementation(download); loseProfileResponse = true;
  const second = await retry(); expect((await processJob(second, browser)).success).toBe(false);
  expect(activities).toHaveLength(1); expect(snapshots).toHaveLength(2);
  expect(ordinary()).toMatchObject({ SPONSOR: { result: { success: true } }, PROFILE_SYNC: { result: { acceptedReportTypes: [...PROFILES] } } });
  const accepted = JSON.stringify(ordinary());
  // Later diagnostic history cannot hide real Sponsor acceptance, and later
  // worker rejection cannot hide either authoritative profile acceptance.
  history.push({ id: 'late-diagnostic', seq: ++seq, createdAt: new Date(Date.now() + 1), reportType: 'SPONSOR', success: false, metadata: { diagnosticOnly: true } });
  const third = await retry(3); loseProfileResponse = false;
  const result = await processJob(third, browser); await handleJobResult(third, result);
  expect(result.success).toBe(true); expect(row().status).toBe('COMPLETED');
  expect(JSON.stringify(ordinary())).toBe(accepted);
  expect(sent).toHaveLength(3); expect(statuses).toEqual([200, 200, 200]);
  expect(vi.mocked(downloadReport).mock.calls.map(c => c[1])).toEqual(['SPONSOR', ...PROFILES, 'SPONSOR', ...PROFILES]);
  expect(activities).toHaveLength(1); expect(snapshots).toHaveLength(2);
  expect(retainFailedSponsorHtml).toHaveBeenCalledTimes(1); expect(recalculateAllScores).toHaveBeenCalledTimes(1);
  expect(profile).toMatchObject({ companyName: 'Accepted Company', productsServices: 'preserved' });
  expect(row().resultData).toMatchObject({ untouched: { preserved: true } });
});

test('accepted Sponsor response loss plus newer diagnostic and failed profile finalization retries without either duplicate import', async () => {
  const first = await start(); loseSponsorResponse = true; loseProfileResponse = true;
  fakeDb.prisma.bniFetchHistory.update.mockRejectedValue(Error('Worker row correction unavailable'));
  expect((await processJob(first, browser)).success).toBe(false);
  expect(ordinary()).toHaveProperty('SPONSOR'); expect(ordinary()).toHaveProperty('PROFILE_SYNC');
  // Force actual recordRejectedReportHistory fallback appends after BOTH app
  // acceptance histories; otherwise ordinary latest-row selection also passes.
  expect(history.slice(-2).map(h => [h.reportType, h.success])).toEqual(PROFILES.map(type => [type, false]));
  const accepted = JSON.stringify(ordinary());
  expect((await diagnosticPost()).status).toBe(200);
  expect(history.at(-1).metadata.diagnosticOnly).toBe(true);
  const second = await retry(); loseSponsorResponse = false; loseProfileResponse = false;
  expect((await processJob(second, browser)).success).toBe(true);
  expect(JSON.stringify(ordinary())).toBe(accepted); expect(activities).toHaveLength(1); expect(snapshots).toHaveLength(2);
  expect(sent).toHaveLength(2); expect(recalculateAllScores).toHaveBeenCalledTimes(1);
});

test('failed ordinary Sponsor receipt stays retryable and conflicting while accepted profiles remain authoritative', async () => {
  const first = await start();
  vi.mocked(downloadReport).mockResolvedValueOnce({ success: true, reportType: 'SPONSOR', htmlContent: WRONG });
  expect((await processJob(first, browser)).success).toBe(false);
  expect(ordinary().SPONSOR.result.success).toBe(false);
  const failed = JSON.stringify(ordinary().SPONSOR), accepted = JSON.stringify(ordinary().PROFILE_SYNC);
  expect((await processJob(await retry(), browser)).success).toBe(false);
  expect((await processJob(await retry(3), browser)).success).toBe(false);
  expect(statuses).toEqual([200, 200, 409, 409]);
  expect(sent.slice(2).map(b => b.reportType)).toEqual(['SPONSOR', 'SPONSOR']);
  expect(JSON.stringify(ordinary().SPONSOR)).toBe(failed); expect(JSON.stringify(ordinary().PROFILE_SYNC)).toBe(accepted);
  expect(snapshots).toHaveLength(2); expect(activities).toHaveLength(0); expect(recalculateAllScores).not.toHaveBeenCalled();
});

test.each(['RT_LOCK', 'candidate'] as const)('%s IMPORTED stamp ordinary failure composes with diagnostic/profile acceptance and retries Slips only after Sponsor acceptance', async kind => {
  const first = await start(['SPONSOR', 'SLIPS_AUDIT', ...PROFILES], true);
  if (kind === 'candidate') { row().triggerType = first.triggerType = 'MANUAL'; row().resultData.rtLock.role = 'PROMOTED'; first.rtLockTarget = '2026-10-07'; }
  const download = vi.mocked(downloadReport).getMockImplementation()!;
  vi.mocked(downloadReport).mockImplementation(async (...args) => args[1] === 'SPONSOR'
    ? { success: false, reportType: 'SPONSOR', error: 'Rejected extraction', rejectedSponsorHtml: WRONG }
    : args[1] === 'SLIPS_AUDIT' ? { success: true, reportType: 'SLIPS_AUDIT', htmlContent: '<slips/>', slipsMeetingDate: '2026-10-07', slipsOutcome: 'IMPORTED' } : download(...args));
  fakeDb.prisma.$queryRaw.mockImplementation(async (...args: any[]) => {
    const values = Array.isArray(args[0]) ? args[0].join('') : args[0].text;
    const result = await rawQuery(...args);
    if (values.includes('UPDATE "BniFetchJob" SET') && row().resultData.rtLock.slipsOutcome === 'IMPORTED') throw Error('Synthetic ordinary stamp failure');
    return result;
  });
  expect((await processJob(first, browser)).success).toBe(false);
  expect(sent.map(b => b.reportType ?? 'PROFILE_SYNC')).toEqual(['SPONSOR', 'PROFILE_SYNC']);
  expect(history.filter(h => h.reportType === 'SLIPS_AUDIT').every(h => !h.success)).toBe(true);
  expect(row().resultData.rtLock).not.toHaveProperty('slipsOutcome'); expect(isEffectiveRtLockRow(row().resultData, '2026-10-07')).toBe(false);
  fakeDb.prisma.$queryRaw.mockImplementation(rawQuery); vi.mocked(downloadReport).mockImplementation(download);
  const second = await retry(); if (kind === 'candidate') second.rtLockTarget = '2026-10-07';
  expect((await processJob(second, browser)).success).toBe(true);
  expect(isEffectiveRtLockRow(row().resultData, '2026-10-07')).toBe(true);
  expect(activities).toHaveLength(1); expect(snapshots).toHaveLength(2);
  expect(vi.mocked(downloadReport).mock.calls.map(c => c[1])).toEqual(['SPONSOR', 'SLIPS_AUDIT', ...PROFILES, 'SPONSOR', 'SLIPS_AUDIT']);
  const third = await retry(3); if (kind === 'candidate') third.rtLockTarget = '2026-10-07';
  expect((await processJob(third, browser)).success).toBe(true);
  expect(sent).toHaveLength(3); expect(retainFailedSponsorHtml).toHaveBeenCalledTimes(1);
});

test.each(['replacement before capture', 'expiry during capture'] as const)('%s stops the actual processor at lost-claim fence before profile/history publication', async kind => {
  const job = await start(); expireDuringCapture = kind === 'expiry during capture';
  vi.mocked(downloadReport).mockImplementationOnce(async () => {
    if (kind === 'replacement before capture') { row().attempts++; row().lockedBy = 'other-worker'; }
    return { success: false, reportType: 'SPONSOR', error: 'Rejected extraction', rejectedSponsorHtml: WRONG };
  });
  await expect(processJob(job, browser)).rejects.toBeInstanceOf(LostClaimError);
  expect(history).toHaveLength(0); expect(snapshots).toHaveLength(0); expect(activities).toHaveLength(0);
  expect(ordinary()).toEqual({}); expect(diagnostic()).toBeUndefined();
  expect(vi.mocked(downloadReport).mock.calls.map(c => c[1])).toEqual(['SPONSOR']);
  expect(statuses).toEqual([409]);
  expect(retainFailedSponsorHtml).toHaveBeenCalledTimes(kind === 'expiry during capture' ? 1 : 0);
});
