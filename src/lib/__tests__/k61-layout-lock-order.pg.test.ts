// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { Prisma, PrismaClient, type SlideDefinition } from '@prisma/client';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const url = process.env.K61_DB_URL;
const state = vi.hoisted(() => ({ db: null as PrismaClient | null, actorId: '' }));
vi.mock('@/lib/prisma', async () => {
  const { PrismaClient } = await import('@prisma/client');
  state.db = new PrismaClient({ datasources: { db: {
    url: process.env.K61_DB_URL ?? 'postgresql://unused@127.0.0.1:1/unused',
  } } });
  return { prisma: state.db };
});
// Session transport only: both routes, live authorization, locks, writes and
// deferred history constraints execute unchanged against disposable PostgreSQL.
vi.mock('@/lib/auth', () => ({ auth: async () => ({ user: { id: state.actorId } }) }));
import { GET, POST } from '@/app/api/chapters/[chapterId]/slide-definitions/layout/route';
import { PUT } from '@/app/api/chapters/[chapterId]/slide-definitions/[slideId]/route';
import { saveCentralStats } from '../stats-change-history';

const db = () => state.db!;
const signal = () => {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
};
async function within<T>(promise: Promise<T>, milliseconds: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([promise, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), milliseconds);
    })]);
  } finally { clearTimeout(timer); }
}
const settle = <T>(promise: Promise<T>) => promise.then(
  value => ({ status: 'fulfilled' as const, value }),
  reason => ({ status: 'rejected' as const, reason }),
);

let chapterId: string, slideId: string;
const params = () => ({ params: Promise.resolve({ chapterId }) });
const request = (body?: unknown, method = 'POST') => new NextRequest('http://localhost/layout',
  body === undefined ? {} : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
async function layout() {
  const response = await GET(request(), params());
  expect(response.status).toBe(200);
  return response.json();
}
const toggle = (expectedRevision: string, isEnabled = false) => POST(request({
  expectedRevision, changes: [{ id: slideId, isEnabled }],
}), params());
// Saving "Use Central" is a chapter stats-only write. saveCentralStats itself
// locks PlatformSettings, never a Chapter/SlideDefinition, so it cannot exercise
// this lock-order contract. This real PUT calls updateChapterStats and history.
const saveUseCentral = (expectedRevision = 0) => PUT(request({
  expectedRevision, config: { hasOverride: false, stats: [] },
}, 'PUT'), { params: Promise.resolve({ chapterId, slideId }) });

type Writer = 'layout' | 'stats';
type TxCallback = (tx: Prisma.TransactionClient) => Promise<unknown>;
type WaitState = { pid: number; blockers: number[]; waitType: string | null; query: string };

// Removing/reversing the Chapter lock must fail these tests. As in 02E's
// withChapterBarrier, the proxy delegates every SQL statement to PostgreSQL.
// Pause after the first real row lock; on correct code this is Chapter. Under
// the slide-first mutation this deliberately exposes the actual lock cycle.
async function raceWriters(first: Writer, expectedRevision: string, raceOptions: {
  layoutStatus?: number;
  beforeRetry?: () => Promise<void>;
} = {}) {
  const held = signal(), secondStarted = signal(), release = signal();
  const monitor = new PrismaClient({ datasources: { db: { url } } });
  const original = db().$transaction.bind(db()) as (fn: TxCallback, options?: object) => Promise<unknown>;
  const pids: number[] = [], errors: unknown[] = [];
  const acquired: string[][] = [[], []];
  let transactionNumber = 0;
  const spy = vi.spyOn(db(), '$transaction').mockImplementation(((fn: TxCallback, options?: object) => {
    const index = transactionNumber++;
    if (index > 1) return original(fn, options); // Full retry or error-recovery snapshot.
    return original(async tx => {
      const [backend] = await tx.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`;
      pids[index] = backend.pid;
      if (index === 1) secondStarted.resolve();
      return fn(new Proxy(tx, { get(target, property) {
        if (property !== '$queryRaw') return Reflect.get(target, property);
        return async (...args: Parameters<Prisma.TransactionClient['$queryRaw']>) => {
          const sql = args[0] as unknown as { strings?: readonly string[]; sql?: string };
          const text = Array.isArray(sql) ? sql.join('?') : sql.sql ?? sql.strings?.join('?') ?? '';
          const table = /FROM "(Chapter|SlideDefinition)"[\s\S]*FOR (?:NO KEY )?UPDATE/.exec(text)?.[1];
          const result = await target.$queryRaw(...args);
          if (table) {
            acquired[index].push(table);
            if (index === 0 && acquired[index].length === 1) {
              held.resolve();
              await release.promise;
            }
          }
          return result;
        };
      } }));
    }, options).catch(async error => {
      errors.push(error);
      if (index === 1 && first === 'stats') await raceOptions.beforeRetry?.();
      throw error; // Never let the route's 40P01 -> 409 translation hide a deadlock.
    });
  }) as never);
  const start = (writer: Writer) => writer === 'layout' ? toggle(expectedRevision) : saveUseCentral();
  const startedAt = Date.now();
  let one: ReturnType<typeof settle<Response>> | undefined;
  let two: ReturnType<typeof settle<Response>> | undefined;
  let observed: WaitState[] = [];
  let completedBeforeRelease = false;
  try {
    one = settle(start(first));
    await within(Promise.race([held.promise, one.then(() => {
      throw new Error('First route completed before acquiring its row lock');
    })]), 3000, 'First writer did not acquire its Chapter lock');
    two = settle(start(first === 'layout' ? 'stats' : 'layout'));
    void two.then(() => { completedBeforeRelease = true; });
    await within(secondStarted.promise, 3000, 'Second writer did not start');
    const deadline = Date.now() + 2000;
    while (Date.now() < deadline) {
      observed = await monitor.$queryRaw<WaitState[]>`
        SELECT pid, pg_blocking_pids(pid) AS blockers, wait_event_type AS "waitType", query
        FROM pg_stat_activity WHERE pid IN (${pids[0]}::int, ${pids[1]}::int) ORDER BY pid
      `;
      if (observed.some(row => row.pid === pids[1] && row.blockers.includes(pids[0]))) break;
      await new Promise(done => setTimeout(done, 10));
    }
    const earlyCompletion = completedBeforeRelease;
    release.resolve();
    const results = await within(Promise.all([one, two]), Math.max(1, 10000 - (Date.now() - startedAt)),
      'Writers deadlocked or exceeded the combined 10 second deadline');
    const elapsedMs = Date.now() - startedAt;
    const responsesForEvidence = await Promise.all(results.map(async result => result.status === 'fulfilled'
      ? { status: result.value.status, body: await result.value.clone().json() } : result));
    const persisted = await monitor.slideDefinition.findUniqueOrThrow({ where: { id: slideId },
      select: { isEnabled: true, displayOrder: true, section: true, statsConfigVersion: true, config: true } });
    const history = await monitor.statsChangeHistory.findMany({ where: { slideDefinitionId: slideId },
      select: { beforeRevision: true, afterRevision: true, afterHash: true } });
    console.info('INT-LOCK', JSON.stringify({ first, elapsedMs, acquired, observed, errors,
      expectedRevision, responses: responsesForEvidence, persisted, history }));
    expect(elapsedMs).toBeLessThan(10000);
    expect(observed).toHaveLength(2);
    expect(observed.map(row => ({ pid: row.pid, waits: row.blockers.filter(pid => pids.includes(pid)) }))
      .sort((a, b) => pids.indexOf(a.pid) - pids.indexOf(b.pid))).toEqual([
      { pid: pids[0], waits: [] }, { pid: pids[1], waits: [pids[0]] },
    ]);
    expect(observed.find(row => row.pid === pids[1])?.waitType).toBe('Lock');
    expect(earlyCompletion, 'exactly the second writer waits until release').toBe(false);
    expect(errors.filter(error => !(error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === 'P2034' || (error.code === 'P2010' && error.meta?.code === '40001')))),
    'deadlocks and non-serialization errors must never be hidden by recovery').toEqual([]);
    expect(errors).toHaveLength(first === 'stats' ? 1 : 0);
    expect(results.map(r => r.status)).toEqual(['fulfilled', 'fulfilled']);
    const responses = results.map(r => (r as PromiseFulfilledResult<Response>).value);
    expect(responses.map(r => r.status), 'stats commits; layout retries with its revision guard').toEqual(
      first === 'layout' ? [raceOptions.layoutStatus ?? 200, 200] : [200, raceOptions.layoutStatus ?? 200]);
    expect(acquired.every(tables => tables[0] === 'Chapter')).toBe(true);
    return responses[first === 'layout' ? 0 : 1];
  } finally {
    release.resolve();
    await Promise.allSettled([one, two]);
    spy.mockRestore();
    await monitor.$disconnect();
  }
}

describe.skipIf(!url).sequential('K61 history writer versus 02E layout Save on real PostgreSQL', () => {
  beforeAll(async () => {
    const parsed = new URL(url!);
    if (parsed.hostname !== '127.0.0.1' || parsed.pathname !== '/k61_layout_lock' ||
        process.env.INT_LOCK_DISPOSABLE !== '1') throw new Error('Owned disposable loopback INT-LOCK database required');
    state.actorId = randomUUID();
    await db().user.create({ data: { id: state.actorId, email: `${state.actorId}@fixture.invalid`,
      passwordHash: 'disabled-fixture', firstName: 'Fixture', lastName: 'Operator', role: 'SUPER_ADMIN' } });
    const central = await db().platformSettings.findUnique({ where: { id: 'singleton' } });
    await saveCentralStats({ expectedRevision: central?.centralStatsVersion ?? 0,
      globalStats: [{ value: '100', label: 'Members' }] }, state.actorId);
  });
  beforeEach(async () => {
    chapterId = randomUUID();
    await db().chapter.create({ data: { id: chapterId, slug: chapterId, name: 'INT-LOCK fixture',
      settings: { slideSections: ['Stats'] } } });
    slideId = (await db().slideDefinition.create({ data: { chapterId, slideKey: 'slide_28_global_stats',
      label: 'Stats', slideType: 'DATA_DRIVEN', section: 'Stats', templateKey: 'stats',
      displayOrder: 1, isEnabled: true, config: {} } })).id;
  });
  afterAll(() => db().$disconnect());

  it.each(['layout', 'stats'] as const)('barrier: %s first commits both writes within 10s with exactly one waiter', async first => {
    const initial = await layout();
    const response = await raceWriters(first, initial.revision);
    const fresh = await layout();
    expect(await response.json()).toMatchObject({ success: true, revision: fresh.revision });
    expect(fresh.revision).not.toBe(initial.revision);
    expect(fresh.definitions).toEqual([{ id: slideId, displayOrder: 1, isEnabled: false, section: 'Stats' }]);
    expect(await db().slideDefinition.findUniqueOrThrow({ where: { id: slideId } })).toMatchObject({
      isEnabled: false, statsConfigVersion: 1, config: { hasOverride: false, stats: [] },
    });
    const history = await db().statsChangeHistory.findMany({ where: { slideDefinitionId: slideId } });
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ chapterId, scopeKind: 'CHAPTER', actorRef: state.actorId,
      beforeRevision: 0, afterRevision: 1, changedGroups: ['CHAPTER_STATS'],
      afterSnapshot: { fields: { hasOverride: { presence: 'PRESENT', value: false }, stats: { presence: 'PRESENT', value: [] } } },
    });
  }, 12000);

  it('stats-first retry rejects a genuinely stale revision without changing the winning layout', async () => {
    const initial = await layout();
    let winner: SlideDefinition | undefined;
    let winnerRevision: string | undefined;
    const response = await raceWriters('stats', initial.revision, {
      layoutStatus: 409,
      beforeRetry: async () => {
        const saved = await toggle(initial.revision);
        expect(saved.status).toBe(200);
        winnerRevision = (await saved.json()).revision;
        winner = await db().slideDefinition.findUniqueOrThrow({ where: { id: slideId } });
      },
    });
    expect(winnerRevision).not.toBe(initial.revision);
    expect(await response.json()).toEqual({ code: 'STALE_LAYOUT', currentRevision: winnerRevision });
    expect(await db().slideDefinition.findUniqueOrThrow({ where: { id: slideId } })).toEqual(winner);
    expect((await layout()).revision).toBe(winnerRevision);
    expect(await db().statsChangeHistory.count({ where: { slideDefinitionId: slideId } })).toBe(1);
  }, 12000);

  // Reuse the transaction spy seam above. Execute real writes, then inject the
  // database failure inside the transaction so PostgreSQL must roll them back.
  it.each([
    { code: 'P2034', sqlstate: undefined, attempts: 3, status: 409 },
    { code: 'P2010', sqlstate: '40001', attempts: 3, status: 409 },
    { code: 'P2010', sqlstate: '40P01', attempts: 1, status: 409 },
    { code: 'P2002', sqlstate: undefined, attempts: 1, status: 500 },
  ])('$code/$sqlstate failures stop after $attempts attempts and leave zero writes', async testCase => {
    const initial = await layout();
    const before = {
      chapter: await db().chapter.findUniqueOrThrow({ where: { id: chapterId } }),
      slide: await db().slideDefinition.findUniqueOrThrow({ where: { id: slideId } }),
    };
    const original = db().$transaction.bind(db()) as (fn: TxCallback, options?: object) => Promise<unknown>;
    let attempts = 0;
    const spy = vi.spyOn(db(), '$transaction').mockImplementation(((fn: TxCallback,
      options?: { isolationLevel?: string }) => {
      if (options?.isolationLevel !== Prisma.TransactionIsolationLevel.Serializable) return original(fn, options);
      attempts++;
      return original(async tx => {
        await fn(tx);
        throw new Prisma.PrismaClientKnownRequestError('Forced transaction failure', {
          code: testCase.code, clientVersion: Prisma.prismaVersion.client,
          meta: testCase.sqlstate ? { code: testCase.sqlstate } : undefined,
        });
      }, options);
    }) as never);
    try {
      const response = await POST(request({ expectedRevision: initial.revision,
        changes: [{ id: slideId, displayOrder: 1, isEnabled: false, section: 'Changed' }],
        sections: ['Changed'],
      }), params());
      expect(response.status).toBe(testCase.status);
      if (testCase.status === 409) {
        expect(await response.json()).toEqual({ code: 'STALE_LAYOUT', currentRevision: initial.revision });
      }
      expect(attempts).toBe(testCase.attempts);
      expect(await db().chapter.findUniqueOrThrow({ where: { id: chapterId } })).toEqual(before.chapter);
      expect(await db().slideDefinition.findUniqueOrThrow({ where: { id: slideId } })).toEqual(before.slide);
      expect(await db().statsChangeHistory.count({ where: { slideDefinitionId: slideId } })).toBe(0);
    } finally { spy.mockRestore(); }
  });

  // Including config/version/timestamps in the layout hash or updating the
  // stats version on layout-only writes breaks these independence assertions.
  it('keeps layout and stats revisions independent; accepts an old unchanged hash and rejects a changed hash', async () => {
    const before = await layout();
    expect((await saveUseCentral()).status).toBe(200);
    expect((await layout()).revision).toBe(before.revision);
    const savedStats = await db().slideDefinition.findUniqueOrThrow({ where: { id: slideId } });
    expect(savedStats.statsConfigVersion).toBe(1);
    expect(await db().statsChangeHistory.count({ where: { slideDefinitionId: slideId } })).toBe(1);
    const accepted = await toggle(before.revision);
    expect(accepted.status).toBe(200);
    const changed = await layout();
    expect((await accepted.json()).revision).toBe(changed.revision);
    expect(changed.revision).not.toBe(before.revision);
    expect(await db().slideDefinition.findUniqueOrThrow({ where: { id: slideId } })).toMatchObject({
      statsConfigVersion: savedStats.statsConfigVersion, config: savedStats.config,
    });
    const rowsBeforeStale = await db().slideDefinition.findUniqueOrThrow({ where: { id: slideId } });
    const rejected = await toggle(before.revision, true);
    expect(rejected.status).toBe(409);
    expect(await rejected.json()).toEqual({ code: 'STALE_LAYOUT', currentRevision: changed.revision });
    expect(await db().slideDefinition.findUniqueOrThrow({ where: { id: slideId } })).toEqual(rowsBeforeStale);
    expect(await db().statsChangeHistory.count({ where: { slideDefinitionId: slideId } })).toBe(1);
  });
});
