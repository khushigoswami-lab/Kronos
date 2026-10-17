// @vitest-environment node
// Real process, claim, release, filter and completion; only I/O is injected.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
vi.mock('../db/prisma', async () => ({ prisma: (await import('./helpers/fake-job-db')).fakeDb.prisma }));
vi.mock('../utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../browser/manager', () => ({ BrowserManager: class {} }));
vi.mock('../browser/bni-login', () => ({ loginToBniConnect: vi.fn(), isSessionValid: vi.fn() }));
vi.mock('../browser/report-download', () => ({ downloadReport: vi.fn() }));
vi.mock('../crypto/credentials', () => ({ decryptCredentials: vi.fn() }));

import { fakeDb, KRONOS_CHAPTER, rtLockJob } from './helpers/fake-job-db';
import { config } from '../config';
import { loginToBniConnect, isSessionValid } from '../browser/bni-login';
import { downloadReport } from '../browser/report-download';
import { decryptCredentials } from '../crypto/credentials';
import { claimNextJob, releaseStaleJobs, LostClaimError } from '../queue/poller';
import { processJob, handleJobResult, loadCompletedReports, recordRejectedReportHistory } from '../queue/processor';
import { applyRtLockToClaimedJob, isEffectiveRtLockRow } from '../queue/rt-lock';
import type { BrowserManager } from '../browser/manager';

const M = '2026-10-07';
const NOW = new Date('2026-10-06T16:21:00Z');
const browser = { getPage: async () => ({}) } as unknown as BrowserManager;
let history: any[];
let seq: number;
let afterCreate: (() => Promise<void>) | undefined;
let submissions: string[];
let credentialWrites: number;
let activeTransactions: number;
const rawQuery = fakeDb.prisma.$queryRaw.getMockImplementation()!;
const transaction = fakeDb.prisma.$transaction.getMockImplementation()!;

beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(NOW); vi.clearAllMocks(); fakeDb.reset();
  history = []; seq = 0; afterCreate = undefined; submissions = []; credentialWrites = 0; activeTransactions = 0;
  config.api.workerApiKey = 'offline-test-key';
  fakeDb.prisma.$queryRaw.mockImplementation(rawQuery);
  fakeDb.prisma.$transaction.mockImplementation(async (fn: any) => {
    const savedHistory = structuredClone(history);
    const pendingHook = afterCreate;
    // Deliver the inserted row's delayed response after commit, before the
    // processor can enter its next (Slips stamp) transaction.
    let created = false;
    let value: unknown;
    try {
      value = await transaction(async (tx: any) => {
        const before = history.length;
        activeTransactions++;
        try {
          const result = await fn(tx);
          created = history.length > before;
          return result;
        } finally { activeTransactions--; }
      });
    } catch (error) {
      history = savedHistory;
      throw error;
    }
    if (created && pendingHook && afterCreate === pendingHook) {
      afterCreate = undefined;
      await pendingHook();
    }
    return value;
  });
  // Prisma hydration returns detached data. Do not install the immutable captured
  // claim property on the in-memory persisted row (rollback must remain writable).
  fakeDb.prisma.bniFetchJob.findUnique.mockImplementation(async ({ where }: any) =>
    structuredClone(fakeDb.state.jobs.find(row => row.id === where.id) ?? null));
  fakeDb.prisma.bniCredential = {
    findUnique: async () => ({ id: 'offline-credential', encryptedUsername: 'x', encryptedPassword: 'x', iv: 'x' }),
    update: async () => { credentialWrites++; return {}; },
  };
  fakeDb.prisma.bniFetchHistory = {
    findMany: async () => [...history].sort((a, b) => +b.createdAt - +a.createdAt || b.seq - a.seq),
    create: vi.fn(async ({ data }: any) => {
      const row = { id: `own-${++seq}`, seq, createdAt: new Date(), ...data };
      history.push(row);
      // Also model the inherited unfenced create for red/green replay.
      if (!activeTransactions && afterCreate) {
        const hook = afterCreate; afterCreate = undefined; await hook();
      }
      return structuredClone(row);
    }),
    update: vi.fn(async ({ where, data }: any) => {
      const row = history.find(row => Object.entries(where).every(([key, value]) => row[key] === value));
      if (!row) throw Error('History identity mismatch');
      Object.assign(row, data); return structuredClone(row);
    }),
  };
  vi.mocked(decryptCredentials).mockReturnValue({ username: 'offline-user', password: 'offline-password' });
  vi.mocked(loginToBniConnect).mockResolvedValue({ success: true });
  vi.mocked(isSessionValid).mockResolvedValue(true);
  vi.mocked(downloadReport).mockImplementation(async (_page, reportType) => ({
    success: true, reportType, htmlContent: `<fresh-${reportType}-${vi.mocked(downloadReport).mock.calls.length}/>`,
    ...(reportType === 'SLIPS_AUDIT' ? { slipsMeetingDate: M, slipsOutcome: 'IMPORTED' as const } : {}),
  }));
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string);
    submissions.push(body.htmlContent);
    const row = fakeDb.state.jobs[0];
    row.resultData = { ...row.resultData, bniWorkerSubmissionReceipts: {
      ...row.resultData?.bniWorkerSubmissionReceipts, [body.reportType]: { v: 1, payloadHash: "a".repeat(64), result: { success: true, recalculate: body.reportType, response: { success: true }, alert: { chapterId: row.chapterId, reportType: body.reportType } }, payload: body.htmlContent },
    } };
    // The application's import history is a different row from worker scrape history.
    history.push({ id: `import-${++seq}`, seq, createdAt: new Date(), jobId: row.id, chapterId: row.chapterId,
      reportType: body.reportType, success: true, startedAt: new Date() });
    return new Response(JSON.stringify({ success: true }));
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

async function start(kind: string) {
  const row = { ...rtLockJob({ id: 'lifecycle-job', status: 'PENDING' }), chapter: KRONOS_CHAPTER,
    reportTypes: ['SLIPS_AUDIT'], scheduledFor: NOW, attempts: 0,
    ...(kind === 'candidate' ? { triggerType: 'MANUAL', resultData: { commands: { keep: true } } } : {}),
  };
  // PALMS was already imported; this regression isolates the remaining Slips step.
  Object.assign(row.resultData, { bniWorkerSubmissionReceipts: { PALMS: { result: { success: true } } } });
  fakeDb.state.jobs.push(row);
  const job = (await claimNextJob())!;
  expect(job).not.toBeNull();
  expect(await applyRtLockToClaimedJob(job, new Date())).toBe('RUN');
  if (kind === 'candidate') expect(job.rtLockTarget).toBe(M);
  return job;
}
async function reclaim() {
  await releaseStaleJobs();
  const job = (await claimNextJob())!;
  expect(job?.claim.attempts).toBe(2);
  expect(await applyRtLockToClaimedJob(job, new Date())).toBe('RUN');
  return job;
}
function expire() { vi.setSystemTime(new Date(Date.now() + config.lockTimeoutMs + 1)); }

describe.each(['RT_LOCK', 'candidate'])('actual process claim-loss history: %s', kind => {
  test('unsubmitted scrape cannot authorize skip after expiry, reclaim and retry', async () => {
    const first = await start(kind);
    let beforeStamp: unknown;
    afterCreate = async () => { expire(); beforeStamp = structuredClone(fakeDb.state.jobs[0]); };
    await expect(processJob(first, browser)).rejects.toBeInstanceOf(LostClaimError);
    expect(submissions).toHaveLength(0);
    expect(fakeDb.state.jobs[0]).toEqual(beforeStamp);
    const writes = credentialWrites;
    const retry = await reclaim();
    const result = await processJob(retry, browser);
    expect(result.success).toBe(true);
    expect(result.results.get('SLIPS_AUDIT')?.htmlContent).toBe('<fresh-SLIPS_AUDIT-2/>');
    expect(downloadReport).toHaveBeenCalledTimes(2);
    expect(submissions).toEqual(['<fresh-SLIPS_AUDIT-2/>']);
    expect(credentialWrites).toBe(writes + 1);
    await handleJobResult(retry, result);
    expect(fakeDb.state.jobs[0].status).toBe('COMPLETED');
    expect(isEffectiveRtLockRow(fakeDb.state.jobs[0].resultData, M)).toBe(true);
    expect(history.find(row => row.id === 'own-1').success).toBe(false);
  });

  test('late old attempt cannot invalidate a newer completed attempt or its import history', async () => {
    const first = await start(kind);
    let newerRow: unknown;
    let newerHistory: unknown;
    afterCreate = async () => {
      expire();
      const retry = await reclaim();
      const result = await processJob(retry, browser);
      expect(result.success).toBe(true);
      await handleJobResult(retry, result);
      newerRow = structuredClone(fakeDb.state.jobs[0]);
      newerHistory = structuredClone(history.filter(row => row.id !== 'own-1'));
    };
    await expect(processJob(first, browser)).rejects.toBeInstanceOf(LostClaimError);
    expect(fakeDb.state.jobs[0]).toEqual(newerRow);
    expect(history.filter(row => row.id !== 'own-1')).toEqual(newerHistory);
    expect(history.find(row => row.id === 'own-1').success).toBe(false);
    expect(submissions).toEqual(['<fresh-SLIPS_AUDIT-2/>']);
    expect((await loadCompletedReports(first)).completedReportTypes.has('SLIPS_AUDIT')).toBe(true);
  });
});

test('late exact-own-row rejection remains safely repeatable without changing newer import history', async () => {
  const first = await start('RT_LOCK');
  history.push({ id: 'old-scrape', seq: ++seq, jobId: first.id, chapterId: first.chapterId,
    reportType: 'SLIPS_AUDIT', success: true, createdAt: NOW });
  expire(); const retry = await reclaim();
  const result = await processJob(retry, browser); await handleJobResult(retry, result);
  const newer = structuredClone(history.filter(row => row.id !== 'old-scrape'));
  const completed = structuredClone(fakeDb.state.jobs[0]);
  await recordRejectedReportHistory(first, 'SLIPS_AUDIT', 'old-scrape', 'not submitted');
  await recordRejectedReportHistory(first, 'SLIPS_AUDIT', 'old-scrape', 'not submitted');
  expect(history.find(row => row.id === 'old-scrape').success).toBe(false);
  expect(history.filter(row => row.id !== 'old-scrape')).toEqual(newer);
  expect(fakeDb.state.jobs[0]).toEqual(completed);
});

test('failed stale history correction cannot append over a newer completed attempt', async () => {
  const first = await start('RT_LOCK');
  expire(); const retry = await reclaim();
  const result = await processJob(retry, browser); await handleJobResult(retry, result);
  const newer = structuredClone(history);
  const completed = structuredClone(fakeDb.state.jobs[0]);
  fakeDb.prisma.bniFetchHistory.update.mockRejectedValueOnce(Error('unavailable'));
  await expect(recordRejectedReportHistory(first, 'SLIPS_AUDIT', 'old-unavailable', 'not submitted')).rejects.toBeInstanceOf(LostClaimError);
  expect(history).toEqual(newer);
  expect(fakeDb.state.jobs[0]).toEqual(completed);
  expect((await loadCompletedReports(retry)).completedReportTypes.has('SLIPS_AUDIT')).toBe(true);
});

test('successful scrape is pending even while its own history-create response is delayed', async () => {
  const job = await start('RT_LOCK');
  afterCreate = async () => {
    expect((await loadCompletedReports(job)).completedReportTypes.has('SLIPS_AUDIT')).toBe(false);
  };
  const result = await processJob(job, browser);
  expect(result.success).toBe(true);
  expect(submissions).toHaveLength(1);
  expect(history.find(row => row.id === 'own-1').success).toBe(true);
});

test('terminal Slips result stays pending if claim expires before its meeting stamp', async () => {
  const job = await start('RT_LOCK');
  vi.mocked(downloadReport).mockResolvedValue({ success: true, reportType: 'SLIPS_AUDIT',
    slipsMeetingDate: M, slipsOutcome: 'MEETING_COMPLETE' });
  afterCreate = async () => { expire(); };
  await expect(processJob(job, browser)).rejects.toBeInstanceOf(LostClaimError);
  expect(history[0].success).toBe(false);
  const retry = await reclaim();
  const result = await processJob(retry, browser);
  expect(result.success).toBe(true);
  expect(downloadReport).toHaveBeenCalledTimes(2);
  expect(submissions).toHaveLength(0);
  expect((await loadCompletedReports(retry)).completedReportTypes.has('SLIPS_AUDIT')).toBe(true);
});

test('old download returning after newer completion cannot append pending history over the import', async () => {
  const first = await start('RT_LOCK');
  let newerHistory: unknown;
  let completed: unknown;
  const download = vi.mocked(downloadReport).getMockImplementation()!;
  vi.mocked(downloadReport).mockImplementationOnce(async (...args) => {
    expire(); const retry = await reclaim();
    const result = await processJob(retry, browser); await handleJobResult(retry, result);
    newerHistory = structuredClone(history); completed = structuredClone(fakeDb.state.jobs[0]);
    return download(...args);
  });
  await expect(processJob(first, browser)).rejects.toBeInstanceOf(LostClaimError);
  expect(history).toEqual(newerHistory);
  expect(fakeDb.state.jobs[0]).toEqual(completed);
  expect(submissions).toHaveLength(1);
});

test.each(['pending scrape', 'rejected fallback'])('%s append rolls back when the final CAS lease expires', async path => {
  const job = await start('RT_LOCK');
  const before = structuredClone(fakeDb.state.jobs[0]);
  fakeDb.prisma.bniFetchHistory.create.mockImplementationOnce(async ({ data }: any) => {
    const row = { id: `own-${++seq}`, seq, createdAt: new Date(), ...data };
    history.push(row);
    expire();
    return row;
  });
  if (path === 'pending scrape') {
    await expect(processJob(job, browser)).rejects.toBeInstanceOf(LostClaimError);
  } else {
    fakeDb.prisma.bniFetchHistory.update.mockRejectedValueOnce(Error('unavailable'));
    await expect(recordRejectedReportHistory(job, 'SLIPS_AUDIT', 'missing', 'rejected')).rejects.toBeInstanceOf(LostClaimError);
  }
  expect(history).toEqual([]);
  expect(fakeDb.state.jobs[0]).toEqual(before);
  expect(submissions).toHaveLength(0);
});

test('interruption before combined profiles never turns the unsubmitted roster into a retry placeholder', async () => {
  const job = await start('RT_LOCK');
  job.reportTypes = ['CHAPTER_ROSTER', 'MEMBER_TRAINING'];
  fakeDb.state.jobs[0].reportTypes = [...job.reportTypes];
  vi.mocked(downloadReport).mockResolvedValueOnce({ success: true, reportType: 'CHAPTER_ROSTER', htmlContent: '<roster-first/>' });
  vi.mocked(downloadReport).mockImplementationOnce(async () => {
    expire(); throw new LostClaimError(job.id);
  });
  const profiles: any[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
    profiles.push(JSON.parse(init.body as string));
    return new Response(JSON.stringify({ success: true }));
  }));
  await expect(processJob(job, browser)).rejects.toBeInstanceOf(LostClaimError);
  expect(profiles).toHaveLength(0);
  expect(history[0]).toMatchObject({ reportType: 'CHAPTER_ROSTER', success: false });
  const retry = await reclaim();
  const result = await processJob(retry, browser);
  expect(result.success).toBe(true);
  expect(profiles).toHaveLength(1);
  expect(profiles[0]).toMatchObject({ rosterHtml: '<fresh-CHAPTER_ROSTER-3/>', trainingHtml: '<fresh-MEMBER_TRAINING-4/>' });
  expect((await loadCompletedReports(retry)).completedReportTypes).toEqual(new Set(['CHAPTER_ROSTER', 'MEMBER_TRAINING']));
});

test('failed acceptance correction leaves only its own row pending and preserves the import history', async () => {
  const job = await start('RT_LOCK');
  fakeDb.prisma.bniFetchHistory.update.mockRejectedValueOnce(Error('history unavailable'));
  const result = await processJob(job, browser);
  expect(result.success).toBe(true);
  expect(history).toHaveLength(2);
  expect(history[0]).toMatchObject({ id: 'own-1', success: false });
  expect(history[1]).toMatchObject({ id: 'import-2', success: true });
  expect((await loadCompletedReports(job)).completedReportTypes.has('SLIPS_AUDIT')).toBe(true);
});

test.each(['PALMS', 'SLIPS_AUDIT'] as const)('unsubmitted %s without HTML cannot authorize a retry skip', async reportType => {
  const job = await start('RT_LOCK');
  job.reportTypes = [reportType]; fakeDb.state.jobs[0].reportTypes = [reportType];
  vi.mocked(downloadReport).mockResolvedValueOnce({ success: true, reportType,
    ...(reportType === 'SLIPS_AUDIT' ? { slipsMeetingDate: M, slipsOutcome: 'IMPORTED' as const } : {}),
  });
  await processJob(job, browser);
  expect(submissions).toHaveLength(0);
  expect((await loadCompletedReports(job)).completedReportTypes.has(reportType)).toBe(false);
  expire(); const retry = await reclaim();
  const result = await processJob(retry, browser);
  expect(result.success).toBe(true);
  expect(downloadReport).toHaveBeenCalledTimes(2);
  expect(submissions).toHaveLength(1);
});
