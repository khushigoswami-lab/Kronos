// @vitest-environment node
// Real queue modules. Only persistence is synthetic; no browser/network mocks.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, afterEach, afterAll, describe, expect, test, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { canonicalJsonSha256 } from "@/lib/profile-preservation";

// The real queue config captures the worker identity during module evaluation.
vi.hoisted(() => { vi.stubEnv("WORKER_ID", "synthetic-worker"); });
afterAll(() => vi.unstubAllEnvs());

const persistence = vi.hoisted(() => ({ db: null as any }));
vi.mock("../db/prisma", () => ({ prisma: new Proxy({}, { get: (_, key) => persistence.db[key] }) }));

import { claimNextJob, completeJob, rescheduleJob, releaseStaleJobs, type ClaimedJob } from "../queue/poller";
import { handleJobResult, persistRtLockSlipsStamp, discardEarlierImportReceipts, recordRejectedReportHistory, loadCompletedReports } from "../queue/processor";
import { applyRtLockToClaimedJob, completeJobWithPromotion, isEffectiveRtLockRow } from "../queue/rt-lock";

const NOW = new Date("2026-10-06T16:21:00Z");
const chapter = { id: "chapter", name: "Synthetic", timezone: "Asia/Kolkata", meetingDay: "WEDNESDAY", slipCutoffDayOffset: -1, slipCutoffTimeOfDay: "21:30" };
// Persisted acceptance uses the same canonical input as the app helper.
const acceptedReceipt = (reportType: "PALMS" | "SLIPS_AUDIT") => ({
  v: 1,
  payloadHash: canonicalJsonSha256({ v: 1, reportType, payload: { htmlContent: `<${reportType}/>` } }),
  result: { success: true, recalculate: reportType, response: { success: true },
    alert: { chapterId: chapter.id, reportType } },
});
const receipts = { PALMS: acceptedReceipt("PALMS"), SLIPS_AUDIT: acceptedReceipt("SLIPS_AUDIT") };
const clone = <T>(v: T): T => structuredClone(v);
function deferred() { let resolve!: () => void; const promise = new Promise<void>(r => { resolve = r; }); return { promise, resolve }; }

/** A FIFO mutex models job-row locking, not PostgreSQL itself. SQL WHERE/SET parameters
 * are evaluated independently; unknown queries fail loudly. Snapshot begins after lock
 * acquisition so rollback cannot erase a writer that committed before the lock. */
class Store {
  row: any;
  credential: any = {};
  history = [{ id: "history", success: true, reportType: "SPONSOR" }];
  tail = Promise.resolve();
  hydration?: () => Promise<void>;
  beforeUpdate?: () => void;
  failAdvisory?: () => void;
  locks: any[] = [];
  dbNow?: number;
  lockEntered?: () => void;
  db: any;
  constructor() {
    this.row = {
      id: "job", chapterId: "chapter", chapter, status: "PROCESSING", lockedBy: "synthetic-worker",
      lockedAt: new Date("2026-10-06T16:20:00Z"), attempts: 1, maxAttempts: 3, reportTypes: ["SLIPS_AUDIT"],
      triggerType: "MANUAL", resultData: { bniWorkerSubmissionReceipts: clone(receipts), commands: { keep: true } },
      completedAt: null, scheduledFor: NOW, lastError: null,
    };
    this.db = this.client();
    this.db.$transaction = async (fn: any) => {
      const ctx: any = {};
      try { return await fn(this.client(ctx)); }
      catch (e) { if (ctx.snapshot) { this.row = ctx.snapshot.row; this.credential = ctx.snapshot.credential; } throw e; }
      finally { ctx.unlock?.(); }
    };
  }
  async lock(ctx: any) {
    if (ctx.unlock) return;
    const prior = this.tail, next = deferred();
    this.tail = next.promise;
    await prior;
    ctx.unlock = next.resolve;
    ctx.snapshot = clone({ row: this.row, credential: this.credential });
    this.lockEntered?.();
  }
  async writer(fn: () => void) { const ctx: any = {}; await this.lock(ctx); try { fn(); } finally { ctx.unlock(); } }
  matches(text: string, values: any[]) {
    if (!text.includes('"status" = \'PROCESSING\'')) throw new Error("Missing status fence");
    if (this.row.status !== "PROCESSING") return false;
    for (const field of ["id", "lockedBy", "lockedAt", "attempts"]) {
      const match = text.match(new RegExp('"' + field + '" = \\$(\\d+)', 'g'))?.at(-1);
      if (!match) throw new Error("Unmodeled fence: " + field);
      const expected = values[Number(match.match(/\$(\d+)/)![1]) - 1];
      const actual = this.row[field];
      if ((actual instanceof Date ? +actual : actual) !== (expected instanceof Date ? +expected : expected)) return false;
    }
    const timeout = text.match(/\$(\d+) \* INTERVAL '1 millisecond'/);
    if (!timeout) throw new Error("Missing database lease predicate");
    return +this.row.lockedAt > (this.dbNow ?? Date.now()) - values[Number(timeout[1]) - 1];
  }
  client(ctx?: any): any {
    const query = async (...args: any[]) => {
      const sql = Array.isArray(args[0]) ? Prisma.sql(args[0], ...args.slice(1)) : args[0];
      const text = sql.text as string, values = sql.values;
      if (text.includes("pg_advisory_xact_lock")) { this.failAdvisory?.(); return 1; }
      if (text.includes('"attempts" = "attempts" + 1')) {
        const now = this.dbNow ?? Date.now();
        if (!["PENDING", "FAILED"].includes(this.row.status) || +this.row.scheduledFor > now
          || this.row.attempts >= this.row.maxAttempts || (this.row.lockedAt && +this.row.lockedAt >= now - values[1])) return [];
        Object.assign(this.row, { status: "PROCESSING", lockedBy: values[0], lockedAt: new Date(now), attempts: this.row.attempts + 1 });
        const captured = clone(this.row);
        const fields = text.split(/RETURNING/i)[1];
        return [fields.trim() === "id" ? { id: captured.id } : captured];
      }
      if (text.includes("FOR UPDATE")) {
        if (!ctx) throw new Error("Row lock outside transaction");
        await this.lock(ctx);
        return this.row.id === values[0] ? [clone(this.row)] : [];
      }
      if (text.trimStart().startsWith("SELECT")) return this.matches(text, values) ? [{ id: this.row.id }] : [];
      if (text.trimStart().startsWith("UPDATE")) {
        if (text.includes('"attempts" >= 3') || text.includes('"attempts" < 3')) {
          if (!text.includes("clock_timestamp()") || !text.includes('"lockedAt" <=')) throw new Error("Missing housekeeping lease predicate");
          const terminal = text.includes('"attempts" >= 3');
          if (this.row.status !== "PROCESSING" || !this.row.lockedAt
            || +this.row.lockedAt > (this.dbNow ?? Date.now()) - values[0]
            || (terminal ? this.row.attempts < 3 : this.row.attempts >= 3)) return [];
          Object.assign(this.row, { status: terminal ? "FAILED" : "PENDING", lockedAt: null, lockedBy: null });
          if (terminal) this.row.lastError = "Job failed: exceeded maximum attempts after lock timeout";
          return [{ id: this.row.id }];
        }
        this.beforeUpdate?.();
        if (!this.matches(text.split("WHERE")[1], values)) return [];
        const set = text.split("SET")[1].split("WHERE")[0];
        for (const m of set.matchAll(/"(\w+)" = \$(\d+)(::jsonb)?/g)) {
          const value = values[Number(m[2]) - 1];
          this.row[m[1]] = m[3] ? JSON.parse(value) : clone(value);
        }
        if (set.includes('"lockedAt" = NULL')) this.row.lockedAt = null;
        if (set.includes('"lockedBy" = NULL')) this.row.lockedBy = null;
        return [{ id: this.row.id }];
      }
      throw new Error("Unmodeled SQL " + text);
    };
    return {
      $queryRaw: query, $executeRaw: query,
      bniFetchJob: {
        findUnique: async () => { if (!ctx) await this.hydration?.(); return clone(this.row); },
        findMany: async ({ where }: any) => clone(this.locks.filter(row => row.chapterId === where.chapterId
          && row.status === where.status && row.completedAt !== null
          && row.resultData.rtLock.meetingDate === where.resultData.equals)),
        update: async ({ where, data }: any) => { if (where.id !== this.row.id) throw new Error("ID-only update rejected by synthetic DB"); Object.assign(this.row, data); return clone(this.row); },
        updateMany: async ({ where, data }: any) => {
          if (where.id && where.id !== this.row.id) return { count: 0 };
          if (where.status && where.status !== this.row.status) return { count: 0 };
          if (where.lockedAt?.lt && (!this.row.lockedAt || +this.row.lockedAt >= +where.lockedAt.lt)) return { count: 0 };
          if (where.attempts?.gte !== undefined && this.row.attempts < where.attempts.gte) return { count: 0 };
          if (where.attempts?.lt !== undefined && this.row.attempts >= where.attempts.lt) return { count: 0 };
          Object.assign(this.row, data); return { count: 1 };
        },
      },
      bniCredential: { update: async ({ data }: any) => { Object.assign(this.credential, data); } },
      bniFetchHistory: {
        findMany: async () => clone(this.history),
        update: async ({ data }: any) => { Object.assign(this.history[0], data); },
        create: async ({ data }: any) => { this.history.unshift({ id: "failure", ...data }); },
      },
    };
  }
  claim(): ClaimedJob {
    return { ...clone(this.row), claim: Object.freeze({ id: this.row.id, lockedBy: this.row.lockedBy, lockedAtMs: +this.row.lockedAt, attempts: this.row.attempts }) } as ClaimedJob;
  }
  reclaim(sameOwner = false) { this.row.lockedBy = sameOwner ? "synthetic-worker" : "worker-b"; this.row.attempts++; this.row.lockedAt = new Date(NOW); }
  effectiveLock() { this.locks.push({ id: "effective-lock", chapterId: "chapter", status: "COMPLETED", completedAt: NOW,
    triggerType: "RT_LOCK", resultData: { rtLock: { meetingDate: "2026-10-07", slipsMeetingDate: "2026-10-07", slipsOutcome: "IMPORTED" }, bniWorkerSubmissionReceipts: clone(receipts) } }); }
}
let store: Store;
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); store = new Store(); persistence.db = store.db; });
afterEach(() => vi.useRealTimers());
const success = () => ({ success: true, results: new Map() });
const failure = () => ({ success: false, results: new Map(), error: "rejected submit" });
const lost = (operation: Promise<unknown>) => expect(operation).rejects.toMatchObject({ name: "LostClaimError" });

describe("immutable acquisition", () => {
  test("delayed hydration cannot substitute a later claimant", async () => {
    Object.assign(store.row, { status: "PENDING", lockedAt: null, lockedBy: null, attempts: 0 });
    store.hydration = async () => { store.reclaim(); };
    expect(await claimNextJob()).toBeNull();
    expect(store.row.lockedBy).toBe("worker-b");
  });
  test("valid hydration captures a frozen original tuple independent of mutable job fields", async () => {
    Object.assign(store.row, { status: "PENDING", lockedAt: null, lockedBy: null, attempts: 0 });
    const job = await claimNextJob();
    expect(job?.claim).toEqual({ id: "job", lockedBy: "synthetic-worker", lockedAtMs: 1791303660000, attempts: 1 });
    expect(Object.isFrozen(job?.claim)).toBe(true);
    job!.lockedAt = new Date(NOW); job!.attempts = 5;
    await completeJob(job!, true, () => ({ ok: true }));
    expect(store.row.status).toBe("COMPLETED");
  });
});

describe.each(["other owner", "same owner", "owner only", "attempt only", "expired", "timestamp", "status", "missing identity"])("lost claim: %s", kind => {
  function invalidate(job: any) {
    if (kind === "other owner" || kind === "same owner") store.reclaim(kind === "same owner");
    if (kind === "owner only") store.row.lockedBy = "worker-b";
    if (kind === "attempt only") store.row.attempts++;
    if (kind === "expired") vi.setSystemTime(new Date(+store.row.lockedAt + 300000));
    if (kind === "timestamp") store.row.lockedAt = new Date(+store.row.lockedAt + 1);
    if (kind === "status") store.row.status = "PENDING";
    if (kind === "missing identity") delete job.claim;
  }
  test.each(["success", "rt-lock success", "terminal failure", "retry", "promotion", "stamp", "discard", "filter", "filter completion", "expired rt-lock"])("rejects %s without ownership/receipt side effects", async path => {
    const job = store.claim();
    if (path === "promotion") job.rtLockTarget = "2026-10-07";
    if (path === "filter completion") store.effectiveLock();
    if (path === "rt-lock success" || path === "expired rt-lock") {
      job.triggerType = "RT_LOCK";
      store.row.triggerType = "RT_LOCK";
      store.row.resultData.rtLock = { meetingDate: path === "expired rt-lock" ? "2026-09-30" : "2026-10-07" };
    }
    if (path === "terminal failure") job.maxAttempts = 1;
    invalidate(job);
    const before = clone(store.row);
    const operations: Record<string, () => Promise<unknown>> = {
      success: () => handleJobResult(job, success()),
      "rt-lock success": () => handleJobResult(job, success()),
      "terminal failure": () => handleJobResult(job, failure()),
      retry: () => handleJobResult(job, failure()),
      promotion: () => completeJobWithPromotion(job, p => p as any, new Map()),
      stamp: () => persistRtLockSlipsStamp(job, { slipsMeetingDate: "2026-10-07", slipsOutcome: "IMPORTED" }),
      discard: () => discardEarlierImportReceipts(job, ["PALMS"]),
      filter: () => applyRtLockToClaimedJob(job),
      "filter completion": () => applyRtLockToClaimedJob(job),
      "expired rt-lock": () => applyRtLockToClaimedJob(job),
    };
    await lost(operations[path]());
    expect(store.row).toEqual(before);
    expect(store.credential).toEqual({});
  });
});

test("current claim success preserves latest receipts and command namespace", async () => {
  const job = store.claim();
  store.row.resultData.bniWorkerSubmissionReceipts.SPONSOR = { result: { success: true } };
  await handleJobResult(job, success());
  expect(store.row.status).toBe("COMPLETED");
  expect(store.row.resultData.bniWorkerSubmissionReceipts.SPONSOR.result.success).toBe(true);
  expect(store.row.resultData.commands).toEqual({ keep: true });
});

test("receipt writer wins row lock before worker: completion merges its committed receipt", async () => {
  const job = store.claim(), holding = deferred(), release = deferred();
  const writer = store.writer(() => {});
  await writer;
  const receiptWriter = store.db.$transaction(async (tx: any) => {
    await tx.$queryRaw`SELECT * FROM "BniFetchJob" WHERE "id" = ${job.id} FOR UPDATE`;
    holding.resolve(); await release.promise;
    store.row.resultData.newReceipt = "retained";
  });
  await holding.promise;
  const completing = handleJobResult(job, success());
  release.resolve(); await receiptWriter; await completing;
  expect(store.row.resultData.newReceipt).toBe("retained");
});

test("worker holds row lock: receipt writer waits and sees completed status", async () => {
  const job = store.claim(), entered = deferred(), release = deferred();
  const completing = completeJob(job, true, async current => { entered.resolve(); await release.promise; return { ...(current as any), merged: true }; });
  await entered.promise;
  let observed = "";
  const writer = store.writer(() => { observed = store.row.status; });
  expect(observed).toBe(""); release.resolve(); await completing; await writer;
  expect(observed).toBe("COMPLETED");
});

test("expiry while completion builder awaits rolls back validation side effect", async () => {
  const job = store.claim();
  await lost(completeJob(job, true, async (current, tx) => {
    await tx.bniCredential.update({ where: { chapterId: job.chapterId }, data: { validationStatus: "COMPLETED" } });
    vi.setSystemTime(new Date(+store.row.lockedAt + 300000));
    return current as any;
  }));
  expect(store.row.status).toBe("PROCESSING"); expect(store.credential).toEqual({});
});

test("reclaim commits while stale completion waits for row lock", async () => {
  const job = store.claim(), holding = deferred(), release = deferred();
  const reclaim = store.db.$transaction(async (tx: any) => {
    await tx.$queryRaw`SELECT * FROM "BniFetchJob" WHERE "id" = ${job.id} FOR UPDATE`;
    holding.resolve(); await release.promise;
    store.reclaim(true); store.row.resultData.receiptB = "keep";
  });
  await holding.promise;
  const completing = handleJobResult(job, success());
  const rejection = lost(completing);
  release.resolve(); await reclaim; await rejection;
  expect(store.row.attempts).toBe(2); expect(store.row.resultData.receiptB).toBe("keep");
});

test("current failure reschedules, retains failed history and allows retry", async () => {
  const job = store.claim();
  await recordRejectedReportHistory(job, "SPONSOR", "history", "rejected submit");
  await handleJobResult(job, failure());
  expect(store.history[0].success).toBe(false);
  expect((await loadCompletedReports(job)).completedReportTypes.has("SPONSOR")).toBe(false);
  expect(store.row.status).toBe("PENDING"); expect(store.row.attempts).toBe(1);
  expect(store.row.scheduledFor).toEqual(new Date("2026-10-06T16:22:00Z"));
  expect(store.row.resultData.bniWorkerSubmissionReceipts).toEqual(receipts);
  vi.setSystemTime(new Date("2026-10-06T16:22:00Z"));
  const retry = await claimNextJob();
  expect(retry?.claim.attempts).toBe(2);
  expect(retry?.claim.lockedBy).toBe("synthetic-worker");
  expect(store.history[0].success).toBe(false);
});

test("terminal failure preserves receipts and clears only original ownership", async () => {
  const job = store.claim(); job.maxAttempts = 1;
  await handleJobResult(job, failure());
  expect(store.row.status).toBe("FAILED"); expect(store.row.lockedBy).toBeNull();
  expect(store.row.resultData.bniWorkerSubmissionReceipts).toEqual(receipts);
});

test("current promotion creates effective lock with current receipts", async () => {
  const job = store.claim(); job.rtLockTarget = "2026-10-07";
  await completeJobWithPromotion(job, p => p as any, new Map([["SLIPS_AUDIT", { success: true, slipsMeetingDate: "2026-10-07", slipsOutcome: "IMPORTED" }]]));
  expect(store.row.status).toBe("COMPLETED");
  expect(isEffectiveRtLockRow(store.row.resultData, "2026-10-07")).toBe(true);
});

test("promotion infrastructure failure uses fenced plain fallback for current claim", async () => {
  const job = store.claim(); job.rtLockTarget = "2026-10-07";
  store.failAdvisory = () => { throw new Error("synthetic advisory error"); };
  await completeJobWithPromotion(job, p => p as any, new Map());
  expect(store.row.status).toBe("COMPLETED"); expect(store.row.resultData.rtLock).toBeUndefined();
});

test("promotion failure followed by reclaim rejects fallback, preserves current claim", async () => {
  const job = store.claim(); job.rtLockTarget = "2026-10-07";
  store.failAdvisory = () => { store.reclaim(true); throw new Error("synthetic advisory error"); };
  await lost(completeJobWithPromotion(job, p => p as any, new Map()));
  expect(store.row.status).toBe("PROCESSING"); expect(store.row.attempts).toBe(2);
});

test("stale promotion rejection is propagated without fallback invocation", async () => {
  const job = store.claim(); job.rtLockTarget = "2026-10-07"; store.reclaim();
  let locks = 0; store.lockEntered = () => { locks++; };
  await lost(completeJobWithPromotion(job, p => p as any, new Map()));
  expect(locks).toBe(1); expect(store.row.resultData.rtLock).toBeUndefined();
});

test("direct reschedule helper refuses expired original identity", async () => {
  const job = store.claim(); vi.setSystemTime(new Date(+store.row.lockedAt + 300000));
  await lost(rescheduleJob(job, 1000, "failed")); expect(store.row.status).toBe("PROCESSING");
});

test("current filter completes without browser and merges latest receipt", async () => {
  store.effectiveLock(); const job = store.claim();
  store.row.resultData.receiptAfterHydration = "retain";
  expect(await applyRtLockToClaimedJob(job)).toBe("DONE");
  expect(store.row.status).toBe("COMPLETED"); expect(store.row.reportTypes).toEqual([]);
  expect(store.row.resultData.receiptAfterHydration).toBe("retain");
  expect(store.row.resultData.rtLockSkipped.dropped).toEqual(["SLIPS_AUDIT"]);
});

test("current filter keeps other reports and preserves current claim", async () => {
  store.effectiveLock(); store.row.reportTypes = ["PALMS", "SPONSOR", "SLIPS_AUDIT"];
  const job = store.claim();
  expect(await applyRtLockToClaimedJob(job)).toBe("RUN");
  expect(store.row.reportTypes).toEqual(["SPONSOR"]); expect(store.row.status).toBe("PROCESSING");
  expect(job.reportTypes).toEqual(["SPONSOR"]); expect(store.row.lockedBy).toBe("synthetic-worker");
});

test("current expired lock becomes final failure without erasing receipts", async () => {
  store.row.triggerType = "RT_LOCK"; store.row.resultData.rtLock = { meetingDate: "2026-09-30" };
  const job = store.claim();
  expect(await applyRtLockToClaimedJob(job)).toBe("DONE");
  expect(store.row.status).toBe("FAILED"); expect(store.row.attempts).toBe(3);
  expect(store.row.resultData.bniWorkerSubmissionReceipts).toEqual(receipts);
});

test("current promotion with existing lock completes without a promoted marker", async () => {
  store.effectiveLock(); const job = store.claim(); job.rtLockTarget = "2026-10-07";
  await completeJobWithPromotion(job, p => p as any, new Map());
  expect(store.row.status).toBe("COMPLETED"); expect(store.row.resultData.rtLock).toBeUndefined();
});

test("rejection history survives reclaim and stale failure cannot reschedule B", async () => {
  const job = store.claim();
  await recordRejectedReportHistory(job, "SPONSOR", "history", "failed import");
  store.reclaim(true); store.row.resultData.receiptB = "authoritative";
  await lost(handleJobResult(job, failure()));
  expect(store.history[0].success).toBe(false); expect(store.row.attempts).toBe(2);
  expect(store.row.status).toBe("PROCESSING"); expect(store.row.resultData.receiptB).toBe("authoritative");
});

test("failed history correction appends failure and preserves the original history", async () => {
  const job = store.claim();
  store.db.bniFetchHistory.update = async () => { throw new Error("synthetic history write failure"); };
  await recordRejectedReportHistory(job, "SPONSOR", "history", "failed import");
  expect(store.history).toHaveLength(2);
  expect(store.history[0]).toMatchObject({ success: false, errorMessage: "failed import" });
  expect(store.history[1]).toMatchObject({ id: "history", success: true });
  expect((await loadCompletedReports(job)).completedReportTypes.has("SPONSOR")).toBe(false);
});

test.each(["success", "retry", "terminal"])("stale validation %s has no credential side effect", async path => {
  const job = store.claim(); job.triggerType = "VALIDATION";
  if (path === "terminal") job.maxAttempts = 1;
  store.reclaim(true);
  await lost(handleJobResult(job, path === "success" ? success() : failure()));
  expect(store.credential).toEqual({}); expect(store.row.status).toBe("PROCESSING");
});

test.each(["success", "retry", "terminal"])("current validation %s records credential status atomically", async path => {
  const job = store.claim(); job.triggerType = "VALIDATION";
  if (path === "terminal") job.maxAttempts = 1;
  await handleJobResult(job, path === "success" ? success() : failure());
  expect(store.credential.validationStatus).toBe(path === "success" ? "COMPLETED" : path === "retry" ? "RETRYING_2" : "FAILED");
});

test("expiry at promotion mutation rolls back marker and propagates rejection", async () => {
  const job = store.claim(); job.rtLockTarget = "2026-10-07";
  let locks = 0; store.lockEntered = () => { locks++; };
  store.beforeUpdate = () => { vi.setSystemTime(new Date(+store.row.lockedAt + 300000)); };
  await lost(completeJobWithPromotion(job, p => p as any, new Map([["SLIPS_AUDIT", { success: true, slipsMeetingDate: "2026-10-07", slipsOutcome: "IMPORTED" }]])));
  expect(store.row.status).toBe("PROCESSING"); expect(store.row.resultData.rtLock).toBeUndefined(); expect(locks).toBe(1);
});

test("current stamp and receipt discard preserve unrelated receipts/namespaces", async () => {
  const job = store.claim();
  await persistRtLockSlipsStamp(job, { slipsMeetingDate: "2026-10-07", slipsOutcome: "IMPORTED" });
  expect(store.row.resultData.rtLock.slipsMeetingDate).toBe("2026-10-07");
  await discardEarlierImportReceipts(job, ["PALMS"]);
  expect(store.row.resultData.bniWorkerSubmissionReceipts.PALMS).toBeUndefined();
  expect(store.row.resultData.bniWorkerSubmissionReceipts.SLIPS_AUDIT.result.success).toBe(true);
  expect(store.row.resultData.commands).toEqual({ keep: true });
});

test("retry selector preserves partial successes and rereads pre-cutoff locked reports", async () => {
  store.history = [
    { id: "new", reportType: "SPONSOR", success: false },
    { id: "old", reportType: "SPONSOR", success: true },
    { id: "palms", reportType: "PALMS", success: true, startedAt: new Date("2026-10-06T15:59:00Z") },
    { id: "slips", reportType: "SLIPS_AUDIT", success: true, startedAt: new Date("2026-10-06T16:01:00Z") },
  ] as any;
  const loaded = await loadCompletedReports(store.claim(), new Date("2026-10-06T16:00:00Z"));
  expect([...loaded.completedReportTypes]).toEqual(["SLIPS_AUDIT"]);
  expect(loaded.readBeforeCutoff).toEqual(["PALMS"]);
});

test("database clock controls lease freshness despite worker clock skew", async () => {
  const job = store.claim(); store.dbNow = +NOW;
  vi.setSystemTime(new Date("2030-01-01T00:00:00Z"));
  await completeJob(job, true, p => p as any);
  expect(store.row.status).toBe("COMPLETED");
});

test("hydration delayed past lease expiry fails closed without reclaim", async () => {
  Object.assign(store.row, { status: "PENDING", lockedAt: null, lockedBy: null, attempts: 0 });
  store.hydration = async () => { vi.setSystemTime(new Date(+NOW + 300000)); };
  expect(await claimNextJob()).toBeNull(); expect(store.row.status).toBe("PROCESSING");
});

test("retry decisions use original attempt even when the hydrated counter is mutated", async () => {
  const job = store.claim(); job.attempts = 99;
  await handleJobResult(job, failure());
  expect(store.row.status).toBe("PENDING");
  expect(store.row.scheduledFor).toEqual(new Date("2026-10-06T16:22:00Z"));
});

test("promotion cutoff uses original timestamp rather than a changed hydrated field", async () => {
  vi.setSystemTime(new Date("2026-10-06T16:01:00Z"));
  store.row.lockedAt = new Date("2026-10-06T15:59:00Z");
  const job = store.claim(); job.rtLockTarget = "2026-10-07"; job.lockedAt = new Date("2026-10-06T16:00:00Z");
  await completeJobWithPromotion(job, p => p as any, new Map());
  expect(store.row.status).toBe("COMPLETED"); expect(store.row.resultData.rtLock).toBeUndefined();
});

test("pre-cutoff carried report never produces a promoted lock", async () => {
  store.row.reportTypes = ["PALMS", "SLIPS_AUDIT"];
  const job = store.claim(); job.rtLockTarget = "2026-10-07";
  await completeJobWithPromotion(job, p => p as any, new Map([
    ["PALMS", { success: true, htmlContent: "(already fetched)", priorFetchStartedAt: new Date("2026-10-06T15:59:00Z") }],
    ["SLIPS_AUDIT", { success: true, slipsMeetingDate: "2026-10-07", slipsOutcome: "IMPORTED" }],
  ]));
  expect(store.row.status).toBe("COMPLETED"); expect(store.row.resultData.rtLock).toBeUndefined();
});

test("missing import proof keeps promotion ineffective", async () => {
  delete store.row.resultData.bniWorkerSubmissionReceipts.SLIPS_AUDIT;
  const job = store.claim(); job.rtLockTarget = "2026-10-07";
  await completeJobWithPromotion(job, p => p as any, new Map([["SLIPS_AUDIT", { success: true, slipsMeetingDate: "2026-10-07", slipsOutcome: "IMPORTED" }]]));
  expect(store.row.status).toBe("COMPLETED");
  expect(isEffectiveRtLockRow(store.row.resultData, "2026-10-07")).toBe(false);
});

test("meeting-complete Slips Audit remains effective without an import receipt", async () => {
  delete store.row.resultData.bniWorkerSubmissionReceipts.SLIPS_AUDIT;
  const job = store.claim(); job.rtLockTarget = "2026-10-07";
  await completeJobWithPromotion(job, p => p as any, new Map([["SLIPS_AUDIT", { success: true, slipsMeetingDate: "2026-10-07", slipsOutcome: "MEETING_COMPLETE" }]]));
  expect(isEffectiveRtLockRow(store.row.resultData, "2026-10-07")).toBe(true);
});

test("validation with all report types filtered still runs credential validation", async () => {
  store.effectiveLock(); const job = store.claim(); job.triggerType = "VALIDATION";
  expect(await applyRtLockToClaimedJob(job)).toBe("RUN");
  expect(store.row.status).toBe("PROCESSING"); expect(store.row.reportTypes).toEqual([]);
});

test("housekeeping uses database lease freshness despite worker clock skew", async () => {
  store.dbNow = +NOW; vi.setSystemTime(new Date("2030-01-01T00:00:00Z"));
  expect(await releaseStaleJobs()).toBe(0);
  expect(store.row.status).toBe("PROCESSING"); expect(store.row.lockedBy).toBe("synthetic-worker");
});

test("expired claim is released and real acquisition returns a new fenced attempt", async () => {
  const jobA = store.claim();
  vi.setSystemTime(new Date("2026-10-06T16:25:00Z"));
  expect(await releaseStaleJobs()).toBe(1);
  const jobB = await claimNextJob();
  expect(jobB?.claim.attempts).toBe(2);
  await lost(handleJobResult(jobA, success()));
  expect(store.row.status).toBe("PROCESSING"); expect(store.row.attempts).toBe(2);
});

test("expired third attempt is final failure with receipts retained", async () => {
  store.row.attempts = 3;
  vi.setSystemTime(new Date("2026-10-06T16:25:00Z"));
  expect(await releaseStaleJobs()).toBe(0);
  expect(store.row.status).toBe("FAILED"); expect(store.row.lockedBy).toBeNull();
  expect(store.row.resultData.bniWorkerSubmissionReceipts).toEqual(receipts);
  expect(await claimNextJob()).toBeNull();
});
