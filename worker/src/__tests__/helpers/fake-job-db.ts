/* eslint-disable @typescript-eslint/no-explicit-any */
//
// In-memory stand-in for the slice of Prisma that the worker queue modules use
// (BniFetchSchedule + BniFetchJob). It evaluates the `where` shapes those
// modules actually send, so tests assert behaviour (which rows exist after a
// call) rather than the exact shape of a mocked call.
//
// Unsupported operators throw, so a query this fake cannot model fails loudly
// instead of silently matching everything.
import { vi } from "vitest";
import { Prisma } from "@prisma/client";
import { config } from "../../config";
import type { ClaimedJob } from "../../queue/poller";

/** Fixtures capture the acquisition tuple once, just as UPDATE RETURNING does. */
export function capturedClaim<T extends { id: string; lockedBy: string | null; lockedAt: Date | null; attempts: number }>(row: T): T & { claim: ClaimedJob['claim'] } {
  if (!row.lockedBy || !row.lockedAt || row.attempts < 1) throw new Error('Invalid claimed fixture');
  return Object.defineProperty(row, 'claim', { enumerable: true, writable: false, configurable: false, value: Object.freeze({
    id: row.id, lockedBy: row.lockedBy, lockedAtMs: +row.lockedAt, attempts: row.attempts,
  }) }) as T & { claim: ClaimedJob["claim"] };
}

const RELATIONS = new Set(["chapter", "bniCredential"]);

function toComparable(v: unknown): unknown {
  return v instanceof Date ? v.getTime() : v;
}

function getPath(obj: unknown, path: string[]): unknown {
  let cur: any = obj;
  for (const key of path) {
    if (cur === null || typeof cur !== "object") return undefined;
    cur = cur[key];
  }
  return cur;
}

function compare(actual: unknown, expected: unknown, test: (a: number, b: number) => boolean): boolean {
  if (actual === null || actual === undefined) return false;
  return test(toComparable(actual) as number, toComparable(expected) as number);
}

function matchOperators(actual: any, cond: Record<string, any>): boolean {
  for (const [op, v] of Object.entries(cond)) {
    switch (op) {
      case "equals":
        if (toComparable(actual) !== toComparable(v)) return false;
        break;
      case "in":
        if (!(v as unknown[]).includes(actual)) return false;
        break;
      case "not":
        if (v === null) {
          if (actual === null || actual === undefined) return false;
        } else if (toComparable(actual) === toComparable(v)) {
          return false;
        }
        break;
      case "lt":
        if (!compare(actual, v, (a, b) => a < b)) return false;
        break;
      case "lte":
        if (!compare(actual, v, (a, b) => a <= b)) return false;
        break;
      case "gt":
        if (!compare(actual, v, (a, b) => a > b)) return false;
        break;
      case "gte":
        if (!compare(actual, v, (a, b) => a >= b)) return false;
        break;
      case "hasSome":
        if (!Array.isArray(actual) || !(v as unknown[]).some((t) => actual.includes(t))) return false;
        break;
      default:
        throw new Error(`fake-job-db: unsupported operator "${op}"`);
    }
  }
  return true;
}

export function matchWhere(row: any, where: any): boolean {
  if (!where) return true;
  for (const [key, cond] of Object.entries<any>(where)) {
    if (key === "AND") {
      const list = Array.isArray(cond) ? cond : [cond];
      if (!list.every((c) => matchWhere(row, c))) return false;
      continue;
    }
    if (key === "OR") {
      if (!(cond as any[]).some((c) => matchWhere(row, c))) return false;
      continue;
    }
    if (key === "NOT") {
      const list = Array.isArray(cond) ? cond : [cond];
      if (list.some((c) => matchWhere(row, c))) return false;
      continue;
    }
    if (RELATIONS.has(key)) {
      const related = row[key];
      if (cond && typeof cond === "object" && "isNot" in cond && cond.isNot === null) {
        if (related === null || related === undefined) return false;
        continue;
      }
      if (cond && typeof cond === "object" && "is" in cond && cond.is === null) {
        if (related !== null && related !== undefined) return false;
        continue;
      }
      if (related === null || related === undefined) return false;
      if (!matchWhere(related, cond)) return false;
      continue;
    }
    const actual = row[key];
    if (cond !== null && typeof cond === "object" && !(cond instanceof Date)) {
      if (Array.isArray(cond.path)) {
        const leaf = getPath(actual, cond.path);
        if (toComparable(leaf) !== toComparable(cond.equals)) return false;
        continue;
      }
      if (!matchOperators(actual, cond)) return false;
      continue;
    }
    if (toComparable(actual) !== toComparable(cond)) return false;
  }
  return true;
}

function sortRows(rows: any[], orderBy: any): any[] {
  if (!orderBy) return rows;
  const specs: Array<Record<string, "asc" | "desc">> = Array.isArray(orderBy) ? orderBy : [orderBy];
  return [...rows].sort((a, b) => {
    for (const spec of specs) {
      for (const [field, dir] of Object.entries(spec)) {
        const av = toComparable(a[field]) as number;
        const bv = toComparable(b[field]) as number;
        if (av === bv) continue;
        const cmp = av < bv ? -1 : 1;
        return dir === "desc" ? -cmp : cmp;
      }
    }
    return 0;
  });
}

export interface FakeState {
  schedules: any[];
  jobs: any[];
  seq: number;
}

function createFakeDb() {
  const state: FakeState = { schedules: [], jobs: [], seq: 0 };

  const bniFetchJob = {
    create: vi.fn(async ({ data }: any) => {
      const now = new Date();
      const row = {
        id: `job-${++state.seq}`,
        reportMonth: null,
        priority: 0,
        status: "PENDING",
        attempts: 0,
        maxAttempts: 3,
        lastError: null,
        scheduledFor: now,
        startedAt: null,
        completedAt: null,
        lockedAt: null,
        lockedBy: null,
        resultData: null,
        createdAt: now,
        updatedAt: now,
        ...data,
      };
      state.jobs.push(row);
      return row;
    }),
    findMany: vi.fn(async ({ where, orderBy, take }: any = {}) => {
      const rows = sortRows(
        state.jobs.filter((j) => matchWhere(j, where)),
        orderBy,
      );
      return typeof take === "number" ? rows.slice(0, take) : rows;
    }),
    findFirst: vi.fn(async ({ where, orderBy }: any = {}) => {
      return (
        sortRows(
          state.jobs.filter((j) => matchWhere(j, where)),
          orderBy,
        )[0] ?? null
      );
    }),
    findUnique: vi.fn(async ({ where }: any) => state.jobs.find((j) => j.id === where.id) ?? null),
    update: vi.fn(async ({ where, data }: any) => {
      const row = state.jobs.find((j) => j.id === where.id);
      if (!row) throw new Error(`fake-job-db: no job ${where.id}`);
      Object.assign(row, data, { updatedAt: new Date() });
      return row;
    }),
    updateMany: vi.fn(async ({ where, data }: any) => {
      const rows = state.jobs.filter((j) => matchWhere(j, where));
      for (const row of rows) Object.assign(row, data, { updatedAt: new Date() });
      return { count: rows.length };
    }),
  };

  const bniFetchSchedule = {
    findMany: vi.fn(async ({ where }: any = {}) => state.schedules.filter((s) => matchWhere(s, where))),
    update: vi.fn(async ({ where, data }: any) => {
      const row = state.schedules.find((s) => s.id === where.id);
      if (!row) throw new Error(`fake-job-db: no schedule ${where.id}`);
      Object.assign(row, data);
      return row;
    }),
  };

  const prisma: any = {
    bniFetchJob,
    bniFetchSchedule,
    $executeRaw: vi.fn(async () => 1),
    $queryRaw: vi.fn(async (...args: any[]) => {
      const sql = Array.isArray(args[0]) ? Prisma.sql(args[0], ...args.slice(1)) : args[0];
      const text: string = sql.text, values = sql.values;
      if (text.includes('"attempts" = "attempts" + 1')) {
        const row = sortRows(state.jobs.filter(j => ['PENDING','FAILED'].includes(j.status)
          && +j.scheduledFor <= Date.now() && j.attempts < j.maxAttempts
          && (!j.lockedAt || +j.lockedAt < Date.now() - values[1])
          && (!text.includes('"triggerType" = \'RT_LOCK\'') || j.triggerType === 'RT_LOCK')), [{priority:'desc'},{scheduledFor:'asc'}])[0];
        if (!row) return [];
        Object.assign(row, {status:'PROCESSING', lockedBy:values[0], lockedAt:new Date(), attempts:row.attempts+1});
        return [structuredClone(row)];
      }
      if (text.includes('FOR UPDATE')) return state.jobs.filter(j => j.id === values[0]).map(j => structuredClone(j));
      if (text.includes('"attempts" >= 3') || text.includes('"attempts" < 3')) {
        const terminal = text.includes('"attempts" >= 3');
        const rows = state.jobs.filter(j => j.status === 'PROCESSING' && j.lockedAt
          && +j.lockedAt <= Date.now() - values[0] && (terminal ? j.attempts >= 3 : j.attempts < 3));
        for (const row of rows) Object.assign(row,{status:terminal?'FAILED':'PENDING',lockedAt:null,lockedBy:null});
        return rows.map(j=>({id:j.id}));
      }
      const where = text.includes('WHERE') ? text.split('WHERE')[1] : '';
      if (!where.includes('clock_timestamp()')) throw new Error('fake-job-db: unmodeled SQL ' + text);
      const row = state.jobs.find(j => ['id','lockedBy','lockedAt','attempts'].every(field => {
        const m=where.match(new RegExp('"'+field+'" = \\$(\\d+)'));
        if (!m) throw new Error('Missing tuple predicate '+field);
        return toComparable(j[field]) === toComparable(values[Number(m[1])-1]);
      }) && j.status === 'PROCESSING' && +j.lockedAt > Date.now() - config.lockTimeoutMs);
      if (!row) return [];
      if (text.trimStart().startsWith('SELECT')) return [{id:row.id}];
      if (!text.trimStart().startsWith('UPDATE')) throw new Error('Unmodeled SQL '+text);
      for (const m of text.split('SET')[1].split('WHERE')[0].matchAll(/"(\w+)" = \$(\d+)(::jsonb)?/g)) {
        row[m[1]] = m[3] ? JSON.parse(values[Number(m[2])-1]) : structuredClone(values[Number(m[2])-1]);
      }
      row.updatedAt = new Date();
      return [{id:row.id}];
    }),
    $transaction: vi.fn(async (fn: (tx: any) => Promise<unknown>) => {
      const snapshot = structuredClone(state.jobs);
      try { return await fn(prisma); }
      catch (error) { for (const saved of snapshot) { const current=state.jobs.find(j=>j.id===saved.id); if(current) Object.assign(current,saved); }
        state.jobs = state.jobs.filter(j=>snapshot.some(s=>s.id===j.id)); throw error; }
    }),
  };

  function reset(): void {
    state.schedules = [];
    state.jobs = [];
    state.seq = 0;
    for (const fn of [
      ...Object.values(bniFetchJob),
      ...Object.values(bniFetchSchedule),
      prisma.$executeRaw,
      prisma.$queryRaw,
      prisma.$transaction,
    ]) {
      (fn as ReturnType<typeof vi.fn>).mockClear();
    }
  }

  return { prisma, state, reset };
}

export const fakeDb = createFakeDb();

// ---------------------------------------------------------------------------
// Fixtures: the live Kronos configuration read from staging on 2026-10-06.
// ---------------------------------------------------------------------------

export const KRONOS_CHAPTER = {
  id: "chapter-kronos",
  name: "Kronos",
  timezone: "Asia/Kolkata",
  meetingDay: "WEDNESDAY" as const,
  slipCutoffDayOffset: -1,
  slipCutoffTimeOfDay: "21:30",
};

export function kronosSchedule(
  overrides: Record<string, unknown> = {},
  chapterOverrides: Record<string, unknown> = {},
) {
  return {
    id: "schedule-kronos",
    chapterId: KRONOS_CHAPTER.id,
    isEnabled: true,
    useMeetingDayScheduling: false, // cron mode
    frequencyConfig: null,
    earlyMonthCron: "0 6 1-7 * *",
    midMonthCron: "0 6 8-24 * *",
    lateMonthCron: "0 6,18 25-31 * *",
    autoFetchPalms: true,
    autoFetchSponsor: true,
    autoFetchSlipsAudit: true,
    autoImportReports: true,
    timezone: "UTC",
    lastScheduledAt: new Date("2026-10-05T06:00:26.750Z"),
    nextScheduledAt: new Date("2026-10-06T06:00:00.000Z"),
    lastSchedulingPhase: null,
    chapter: {
      ...KRONOS_CHAPTER,
      bniCredential: { isValidated: true, validationError: null },
      ...chapterOverrides,
    },
    ...overrides,
  };
}

/** A COMPLETED job that satisfies the effective-lock predicate for `meetingDate`. */
export function effectiveLockJob(opts: {
  id?: string;
  chapterId?: string;
  meetingDate: string;
  completedAt: Date;
  triggerType?: string;
  role?: "LOCK" | "PROMOTED";
}) {
  return {
    id: opts.id ?? "lock-effective",
    chapterId: opts.chapterId ?? KRONOS_CHAPTER.id,
    triggerType: opts.triggerType ?? "RT_LOCK",
    status: "COMPLETED",
    attempts: 1,
    maxAttempts: 3,
    priority: 1000,
    reportTypes: ["PALMS", "SLIPS_AUDIT"],
    scheduledFor: opts.completedAt,
    createdAt: opts.completedAt,
    updatedAt: opts.completedAt,
    completedAt: opts.completedAt,
    lockedAt: null,
    lockedBy: null,
    lastError: null,
    resultData: {
      rtLock: {
        v: 1,
        meetingDate: opts.meetingDate,
        role: opts.role ?? "LOCK",
        slipsMeetingDate: opts.meetingDate,
        slipsOutcome: "IMPORTED",
      },
      bniWorkerSubmissionReceipts: {
        PALMS: { v: 1, payloadHash: "h1", result: { success: true } },
        SLIPS_AUDIT: { v: 1, payloadHash: "h2", result: { success: true } },
      },
    },
  };
}

/** A RT_LOCK row in an arbitrary state. */
export function rtLockJob(opts: {
  id: string;
  meetingDate?: string;
  status: "PENDING" | "PROCESSING" | "FAILED" | "COMPLETED";
  attempts?: number;
  seq?: 1 | 2;
  createdAt?: Date;
  completedAt?: Date | null;
  scheduledFor?: Date;
  chapterId?: string;
}) {
  const createdAt = opts.createdAt ?? new Date("2026-10-06T16:00:00.500Z");
  return {
    id: opts.id,
    chapterId: opts.chapterId ?? KRONOS_CHAPTER.id,
    triggerType: "RT_LOCK",
    status: opts.status,
    attempts: opts.attempts ?? 0,
    maxAttempts: 3,
    priority: 1000,
    reportTypes: ["PALMS", "SLIPS_AUDIT"],
    scheduledFor: opts.scheduledFor ?? createdAt,
    createdAt,
    updatedAt: opts.completedAt ?? createdAt,
    completedAt: opts.completedAt ?? null,
    lockedAt: null,
    lockedBy: null,
    lastError: null,
    resultData: {
      rtLock: {
        v: 1,
        meetingDate: opts.meetingDate ?? "2026-10-07",
        role: "LOCK",
        seq: opts.seq ?? 1,
      },
    },
  };
}
