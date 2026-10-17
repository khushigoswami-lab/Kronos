// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any */
// Actual historical/current processors and app acceptance helper; injected I/O only.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
vi.mock('../db/prisma', async () => ({ prisma: (await import('./helpers/fake-job-db')).fakeDb.prisma }));
vi.mock('@/lib/prisma', async () => ({ prisma: (await import('./helpers/fake-job-db')).fakeDb.prisma }));
vi.mock('../utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../browser/manager', () => ({ BrowserManager: class {} }));
vi.mock('../browser/bni-login', () => ({ loginToBniConnect: async () => ({ success: true }), isSessionValid: async () => true }));
vi.mock('../browser/report-download', () => ({ downloadReport: vi.fn() }));
vi.mock('../crypto/credentials', () => ({ decryptCredentials: () => ({ username: 'synthetic', password: 'synthetic' }) }));
import { fakeDb, KRONOS_CHAPTER, rtLockJob } from './helpers/fake-job-db';
import { config } from '../config';
import { downloadReport } from '../browser/report-download';
import { claimNextJob, releaseStaleJobs } from '../queue/poller';
import { processJob, loadCompletedReports } from '../queue/processor';
import { withClaimedBniSubmission, isInternalBniSubmissionError } from '@/lib/internal-bni-fetch-job-claim';
import type { BrowserManager } from '../browser/manager';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as poller from '../queue/poller';
import * as rtLock from '../queue/rt-lock';
import * as rtTime from '../utils/rt-lock-time';
import * as login from '../browser/bni-login';
import * as crypto from '../crypto/credentials';
import * as sponsorFailure from '../queue/sponsor-failure';
import * as chapterName from '../bni-connect-chapter-name';
import * as logger from '../utils/logger';
function historicalProcessor(): typeof import('../queue/processor') {
  const source = readFileSync(new URL('./helpers/processor-9be53300.ts.txt', import.meta.url), 'utf8');
  const modules: Record<string, unknown> = { '../db/prisma': { prisma: fakeDb.prisma }, '../config': { config }, '../utils/logger': logger,
    './poller': poller, './rt-lock': rtLock, '../utils/rt-lock-time': rtTime, '../browser/bni-login': login,
    '../browser/report-download': { downloadReport }, '../crypto/credentials': crypto, './sponsor-failure': sponsorFailure,
    '../bni-connect-chapter-name': chapterName };
  const result = { exports: {} };
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'module', 'exports', compiled)((id: string) => { if (!(id in modules)) throw Error('Unexpected historical dependency: ' + id); return modules[id]; }, result, result.exports);
  return result.exports as typeof import('../queue/processor');
}
const browser = { getPage: async () => ({}) } as unknown as BrowserManager;
let statuses: number[];
let history: any[], posts: number, imports: number, loseResponse: boolean;
const query = fakeDb.prisma.$queryRaw.getMockImplementation()!;
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-15T12:00:00Z')); vi.clearAllMocks(); fakeDb.reset();
  statuses = []; history = []; posts = 0; imports = 0; loseResponse = false;
  config.api.workerApiKey = 'synthetic';
  fakeDb.prisma.$queryRaw.mockImplementation(query);
  fakeDb.prisma.$executeRaw = vi.fn(async () => 1);
  fakeDb.prisma.bniFetchJob.findUnique.mockImplementation(async ({ where }: any) => structuredClone(fakeDb.state.jobs.find(j => j.id === where.id) ?? null));
  fakeDb.prisma.bniCredential = { findUnique: async () => ({ id: 'synthetic' }), update: async () => ({}) };
  fakeDb.prisma.bniFetchHistory = {
    findMany: async () => [...history].reverse(),
    create: vi.fn(async ({ data }: any) => { const row = { id: `h-${history.length}`, createdAt: new Date(), ...data }; history.push(row); return row; }),
    update: vi.fn(async ({ where, data }: any) => { const row = history.find(h => h.id === where.id); Object.assign(row, data); return row; }),
  };
  vi.mocked(downloadReport).mockImplementation(async (_page, reportType) => ({ success: true, reportType, htmlContent: `<${reportType}/>`,
    ...(reportType === 'SLIPS_AUDIT' ? { slipsMeetingDate: '2026-10-14', slipsOutcome: 'IMPORTED' as const } : {}) }));
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
    posts++; const body = JSON.parse(init.body as string);
    try {
      await withClaimedBniSubmission({ ...body, expectedReportTypes: [body.reportType], payload: { htmlContent: body.htmlContent } }, async ({ job }) => {
        imports++;
        return { success: true, recalculate: body.reportType, response: { success: true, membersProcessed: 1, membersMatched: 1, membersInReport: 1 },
          alert: { chapterId: job.chapterId, reportType: body.reportType } };
      });
      if (loseResponse) throw Error('Accepted response lost');
      return new Response(JSON.stringify({ success: true }));
    } catch (error) {
      if (isInternalBniSubmissionError(error)) { statuses.push(error.status); return new Response(error.message, { status: error.status }); }
      throw error;
    }
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
async function start(reportType: 'PALMS' | 'SLIPS_AUDIT') {
  fakeDb.state.jobs.push({ ...rtLockJob({ id: 'legacy-import', status: 'PENDING' }), chapter: KRONOS_CHAPTER,
    reportTypes: [reportType], triggerType: 'MANUAL', resultData: {}, scheduledFor: new Date() });
  return (await claimNextJob())!;
}
async function retry() { vi.setSystemTime(Date.now() + config.lockTimeoutMs + 1); await releaseStaleJobs(); return (await claimNextJob())!; }
test.each(['PALMS', 'SLIPS_AUDIT'] as const)('inherited rejected %s scrape MUST download and import on composed retry', async type => {
  // Execute the frozen, byte-exact historical source with today's real queue dependencies.
  const old = historicalProcessor();
  const first = await start(type);
  const create = fakeDb.prisma.bniFetchHistory.create.getMockImplementation()!;
  fakeDb.prisma.bniFetchHistory.create.mockImplementationOnce(async (args: any) => {
    const row = await create(args);
    await retry(); // same-worker replacement before the old processor submits
    return row;
  });
  const rejected = await old.processJob(first, browser);
  expect(rejected.success).toBe(false);
  expect(statuses).toEqual([409]);
  expect(history.some(h => h.reportType === type && h.success)).toBe(true);
  expect(imports).toBe(0); expect(posts).toBe(1);
  expect(fakeDb.state.jobs[0].resultData.bniWorkerSubmissionReceipts).toBeUndefined();
  const current = await retry();
  expect((await processJob(current, browser)).success).toBe(true);
  expect(downloadReport).toHaveBeenCalledTimes(2); expect(posts).toBe(2); expect(imports).toBe(1);
});
test.each(['PALMS', 'SLIPS_AUDIT'] as const)('%s accepted receipt retains cutoff checks despite newer failure history', async type => {
  const job = await start(type);
  expect((await processJob(job, browser)).success).toBe(true);
  const cutoff = new Date();
  for (const [startedAt, eligible] of [[new Date(+cutoff - 1), false], [cutoff, true], [null, false]] as const) {
    history = [{ reportType: type, success: true, startedAt }, { reportType: type, success: false, startedAt: new Date(+cutoff + 1) }];
    expect((await loadCompletedReports(job, cutoff)).completedReportTypes.has(type)).toBe(eligible);
  }
});
test('terminal Slips requires durable matching stamp; ordinary retries retain the no-import path', async () => {
  const job = await start('SLIPS_AUDIT');
  vi.mocked(downloadReport).mockResolvedValue({ success: true, reportType: 'SLIPS_AUDIT', slipsMeetingDate: '2026-10-14', slipsOutcome: 'MEETING_COMPLETE' });
  expect((await processJob(job, browser)).success).toBe(true);
  expect(posts).toBe(0);
  const current = await retry();
  expect((await processJob(current, browser)).success).toBe(true);
  expect(downloadReport).toHaveBeenCalledTimes(1);
  current.rtLockTarget = '2026-10-21';
  expect((await loadCompletedReports(current)).completedReportTypes.has('SLIPS_AUDIT')).toBe(false);
  delete fakeDb.state.jobs[0].resultData.rtLock;
  expect((await loadCompletedReports(job)).completedReportTypes.has('SLIPS_AUDIT')).toBe(false);
});
test.each(['PALMS', 'SLIPS_AUDIT'] as const)('persisted %s acceptance survives response loss and later failed history', async type => {
  const first = await start(type); loseResponse = true;
  expect((await processJob(first, browser)).success).toBe(false);
  expect(history.at(-1).success).toBe(false); expect(imports).toBe(1);
  const current = await retry(); loseResponse = false;
  expect((await processJob(current, browser)).success).toBe(true);
  expect(downloadReport).toHaveBeenCalledTimes(1); expect(posts).toBe(1); expect(imports).toBe(1);
  expect((await loadCompletedReports(current)).completedReportTypes.has(type)).toBe(true);
});
test.each(['PALMS', 'SLIPS_AUDIT'] as const)('malformed, failed, wrong-type and diagnostic %s receipts do not authorize skipping', async type => {
  const job = await start(type);
  history.push({ reportType: type, success: true, startedAt: new Date() });
  const valid = { v: 1, payloadHash: 'a'.repeat(64), result: { success: true, recalculate: type, response: { success: true }, alert: { chapterId: job.chapterId, reportType: type } } };
  for (const receipt of [null, [], { result: { success: true } }, { ...valid, v: 2 }, { ...valid, payloadHash: 'bad' },
    { ...valid, result: { ...valid.result, success: false } }, { ...valid, result: { ...valid.result, response: { success: false } } },
    { ...valid, result: { ...valid.result, recalculate: 'SPONSOR' } }, { ...valid, result: { ...valid.result, alert: { chapterId: 'other', reportType: type } } }]) {
    fakeDb.state.jobs[0].resultData = { bniWorkerSubmissionReceipts: { [type]: receipt } };
    expect((await loadCompletedReports(job)).completedReportTypes.has(type)).toBe(false);
  }
  fakeDb.state.jobs[0].resultData = { bniWorkerSponsorDiagnosticReceipts: { [type]: valid } };
  expect((await loadCompletedReports(job)).completedReportTypes.has(type)).toBe(false);
});

test.each(['PALMS', 'SLIPS_AUDIT'] as const)('pre-cutoff %s download with post-cutoff import MUST NOT pass cutoff check on retry after response loss', async type => {
  const meetingDate = '2026-10-21';
  const cutoff = new Date('2026-10-20T16:00:00Z');
  const dlStart = new Date('2026-10-20T15:59:59Z');
  const importTime = new Date('2026-10-20T16:00:01Z');

  vi.setSystemTime(dlStart);
  const first = await start(type);
  first.rtLockTarget = meetingDate;
  loseResponse = true;

  vi.mocked(downloadReport).mockImplementationOnce(async (_page, reportType) => {
    vi.setSystemTime(importTime);
    return { success: true, reportType, htmlContent: `<${reportType}/>`,
      ...(reportType === 'SLIPS_AUDIT' ? { slipsMeetingDate: meetingDate, slipsOutcome: 'IMPORTED' as const } : {}) };
  });

  const firstResult = await processJob(first, browser);
  expect(firstResult.success).toBe(false);
  expect(imports).toBe(1);

  const current = await retry();
  current.rtLockTarget = meetingDate;
  loseResponse = false;
  const loaded = await loadCompletedReports(current, cutoff);
  expect(loaded.completedReportTypes.has(type)).toBe(false);
  expect(loaded.readBeforeCutoff).toContain(type);

  const retryResult = await processJob(current, browser);
  expect(retryResult.success).toBe(true);
  expect(downloadReport).toHaveBeenCalledTimes(2);
});

test.each(['PALMS', 'SLIPS_AUDIT'] as const)('post-cutoff %s download with post-cutoff import correctly passes cutoff check on retry after response loss', async type => {
  const meetingDate = '2026-10-21';
  const cutoff = new Date('2026-10-20T16:00:00Z');
  const dlStart = new Date('2026-10-20T16:00:01Z');
  const importTime = new Date('2026-10-20T16:00:02Z');

  vi.setSystemTime(dlStart);
  const first = await start(type);
  first.rtLockTarget = meetingDate;
  loseResponse = true;

  vi.mocked(downloadReport).mockImplementationOnce(async (_page, reportType) => {
    vi.setSystemTime(importTime);
    return { success: true, reportType, htmlContent: `<${reportType}/>`,
      ...(reportType === 'SLIPS_AUDIT' ? { slipsMeetingDate: meetingDate, slipsOutcome: 'IMPORTED' as const } : {}) };
  });

  expect((await processJob(first, browser)).success).toBe(false);
  expect(imports).toBe(1);

  const current = await retry();
  current.rtLockTarget = meetingDate;
  loseResponse = false;
  const loaded = await loadCompletedReports(current, cutoff);
  expect(loaded.completedReportTypes.has(type)).toBe(true);
  expect(loaded.readBeforeCutoff).not.toContain(type);

  const retryResult = await processJob(current, browser);
  expect(retryResult.success).toBe(true);
  expect(downloadReport).toHaveBeenCalledTimes(1);
});

test.each(['PALMS', 'SLIPS_AUDIT'] as const)('unknown provenance %s import with no downloadStartedAt requires fresh read', async type => {
  const cutoff = new Date('2026-10-15T16:00:00Z');
  const job = await start(type);
  const valid = { v: 1, payloadHash: 'a'.repeat(64), result: { success: true, recalculate: type, response: { success: true }, alert: { chapterId: job.chapterId, reportType: type } } };
  fakeDb.state.jobs[0].resultData = { bniWorkerSubmissionReceipts: { [type]: valid } };

  history = [{ reportType: type, success: true, startedAt: null, recordsFound: 10, importBatchId: 'b-1' }];
  const loaded = await loadCompletedReports(job, cutoff);
  expect(loaded.completedReportTypes.has(type)).toBe(false);
  expect(loaded.readBeforeCutoff).toContain(type);
});

