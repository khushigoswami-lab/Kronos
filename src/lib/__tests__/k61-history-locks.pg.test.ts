// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
const fixture = await vi.hoisted(async () => {
  const { createK61PgFixture } = await import('./k61-pg-fixture');
  return process.env.K61_DB_URL ? createK61PgFixture('locks') : null;
});
vi.mock('@/lib/prisma', async importOriginal => fixture ? { prisma: fixture.runtime } : importOriginal());

import { prisma as db } from '@/lib/prisma';
import { initialChapterStats, saveCentralStats, updateChapterStats } from '../stats-change-history';
import { resolveEffectiveStatsSlideConfig } from '../central-stats-resolver';

const url = process.env.K61_DB_URL;
const actorRef = 'k61-t3-operator';
const chapterId = 'k61-t3-chapter';
const rows = (value: string) => [{ value, label: 'Members' }];
const gate = () => {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
};
const transactionOptions = { timeout: 8000, maxWait: 8000 };
let slideNumber = 0;
async function blockedBy(pid: number, blocker: number): Promise<boolean> {
  const deadline = Date.now() + 2000;
  while (Date.now() < deadline) {
    const [state] = await db.$queryRaw<Array<{ blocked: boolean }>>`SELECT ${blocker}::int = ANY(pg_blocking_pids(${pid}::int)) AS blocked`;
    if (state.blocked) return true;
    await new Promise(done => setTimeout(done, 10));
  }
  return false;
}
async function slide(id: string) {
  return db.slideDefinition.create({ data: {
    id, chapterId, slideKey: `slide_28_global_stats__${++slideNumber}`, label: 'Stats fixture',
    slideType: 'DATA_DRIVEN', section: 'Stats', templateKey: 'stats', config: {},
  } });
}

describe.skipIf(!url)('K61 T3 real PostgreSQL lock and normalized-history regressions', () => {
  beforeAll(async () => {
    await fixture!.setup();
    await db.user.create({ data: { id: actorRef, email: ['t3-fixture', 'k61.invalid'].join('@'), passwordHash: 'disabled-fixture', firstName: 'Fixture', lastName: 'Operator', role: 'SUPER_ADMIN', status: 'ACTIVE', activationPending: false } });
    await db.chapter.create({ data: { id: chapterId, name: 'T3 fixture', slug: chapterId } });
    await saveCentralStats({ expectedRevision: 0, globalStats: rows('baseline') }, actorRef);
  }, 15000);
  afterAll(async () => { await fixture!.cleanup(); }, 15000);

  // Removing the Chapter lock lets stats pass a held layout lock and breaks this assertion.
  it.each(['NO KEY UPDATE', 'UPDATE'] as const)('serializes a stats save behind a layout Chapter FOR %s lock before touching the slide', async lock => {
    const id = `k61-t3-layout-${lock.replaceAll(' ', '-')}`;
    await slide(id);
    const ready = gate(), release = gate();
    let holderPid = 0, statsPid = 0;
    const holder = db.$transaction(async tx => {
      [{ pid: holderPid }] = await tx.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`;
      if (lock === 'NO KEY UPDATE') await tx.$queryRaw`SELECT id FROM "Chapter" WHERE id = ${chapterId} FOR NO KEY UPDATE`;
      else await tx.$queryRaw`SELECT id FROM "Chapter" WHERE id = ${chapterId} FOR UPDATE`;
      ready.resolve();
      await release.promise;
      await tx.slideDefinition.update({ where: { id }, data: { displayOrder: { increment: 1 } } });
    }, transactionOptions);
    await ready.promise;
    const started = gate();
    const saving = db.$transaction(async tx => {
      [{ pid: statsPid }] = await tx.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`;
      started.resolve();
      return updateChapterStats(tx, { id, chapterId, actorRef, expectedRevision: 0, where: { id }, data: { config: { hasOverride: true, stats: rows('100') } }, reauthorize: async () => true });
    }, transactionOptions);
    // Attach rejection handlers before releasing either transaction.
    const outcomes = Promise.allSettled([holder, saving]);
    let waited = false;
    try {
      await started.promise;
      waited = await blockedBy(statsPid, holderPid);
    } finally { release.resolve(); }
    const results = await outcomes;
    expect(results.map(result => result.status)).toEqual(['fulfilled', 'fulfilled']);
    expect(waited).toBe(true);
    expect(await db.slideDefinition.findUniqueOrThrow({ where: { id } })).toMatchObject({ displayOrder: 1, statsConfigVersion: 1, config: { stats: rows('100') } });
    expect(await db.statsChangeHistory.count({ where: { slideDefinitionId: id } })).toBe(1);
  }, 12000);

  it('serializes a layout save behind stats when stats acquires the locks first', async () => {
    const id = 'k61-t3-stats-first';
    await slide(id);
    const ready = gate(), release = gate(), started = gate();
    let statsPid = 0, layoutPid = 0, chapterAcquired = false;
    const saving = db.$transaction(async tx => {
      [{ pid: statsPid }] = await tx.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`;
      return updateChapterStats(tx, { id, chapterId, actorRef, expectedRevision: 0, where: { id }, data: { config: { stats: rows('100') } }, reauthorize: async () => {
        ready.resolve();
        await release.promise;
        return true;
      } });
    }, transactionOptions);
    await ready.promise;
    const layout = db.$transaction(async tx => {
      [{ pid: layoutPid }] = await tx.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`;
      started.resolve();
      await tx.$queryRaw`SELECT id FROM "Chapter" WHERE id = ${chapterId} FOR NO KEY UPDATE`;
      chapterAcquired = true;
      await tx.slideDefinition.update({ where: { id }, data: { displayOrder: { increment: 1 } } });
    }, transactionOptions);
    const outcomes = Promise.allSettled([saving, layout]);
    let waited = false, acquiredBeforeRelease = false;
    try {
      await started.promise;
      waited = await blockedBy(layoutPid, statsPid);
      acquiredBeforeRelease = chapterAcquired;
    } finally { release.resolve(); }
    expect((await outcomes).map(result => result.status)).toEqual(['fulfilled', 'fulfilled']);
    expect(waited).toBe(true);
    expect(acquiredBeforeRelease).toBe(false);
    expect(await db.slideDefinition.findUniqueOrThrow({ where: { id } })).toMatchObject({ displayOrder: 1, statsConfigVersion: 1, config: { stats: rows('100') } });
    expect(await db.statsChangeHistory.count({ where: { slideDefinitionId: id } })).toBe(1);
  }, 12000);

  // Removing the post-lock read permits a stale authorization to commit.
  it.each([
    { name: 'demotion', data: { role: 'CHAPTER_ADMIN' as const } },
    { name: 'deactivation', data: { status: 'INACTIVE' as const } },
    { name: 'pending activation', data: { activationPending: true } },
  ])('refuses $name committed while the central save waits, with no write/history', async ({ data }) => {
    await db.user.update({ where: { id: actorRef }, data: { role: 'SUPER_ADMIN', status: 'ACTIVE', activationPending: false } });
    const before = await db.platformSettings.findUniqueOrThrow({ where: { id: 'singleton' } });
    const historyCount = await db.statsChangeHistory.count();
    const ready = gate(), release = gate();
    let holderPid = 0, saverPid = 0;
    const holder = db.$transaction(async tx => {
      [{ pid: holderPid }] = await tx.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`;
      await tx.$queryRaw`SELECT id FROM "PlatformSettings" WHERE id = 'singleton' FOR UPDATE`;
      ready.resolve();
      await release.promise;
    }, transactionOptions);
    await ready.promise;
    // Discover the actual waiting save through pg_stat_activity, without faking any lock.
    const saving = saveCentralStats({ expectedRevision: before.centralStatsVersion!, globalStats: rows('unauthorized') }, actorRef);
    const outcomes = Promise.allSettled([holder, saving]);
    let waited = false;
    try {
      const deadline = Date.now() + 2000;
      while (!saverPid && Date.now() < deadline) {
        const active = await db.$queryRaw<Array<{ pid: number }>>`SELECT pid FROM pg_stat_activity WHERE datname = current_database() AND ${holderPid}::int = ANY(pg_blocking_pids(pid))`;
        saverPid = active[0]?.pid ?? 0;
        if (!saverPid) await new Promise(done => setTimeout(done, 10));
      }
      waited = saverPid > 0 && await blockedBy(saverPid, holderPid);
      await db.user.update({ where: { id: actorRef }, data });
    } finally { release.resolve(); }
    const results = await outcomes;
    expect(waited).toBe(true);
    expect(results[0].status).toBe('fulfilled');
    expect(results[1]).toMatchObject({ status: 'rejected', reason: { code: 'FORBIDDEN', status: 403 } });
    expect(await db.platformSettings.findUniqueOrThrow({ where: { id: 'singleton' } })).toEqual(before);
    expect(await db.statsChangeHistory.count()).toBe(historyCount);
  }, 12000);

  // Returning to raw input storage breaks persisted values, snapshots and independent hashes.
  it.each(['\r\n', '\r'])('stores normalized central and chapter values/title with exact normalized history for %j', async newline => {
    await db.user.update({ where: { id: actorRef }, data: { role: 'SUPER_ADMIN', status: 'ACTIVE', activationPending: false } });
    const raw = `100${newline}Members`, normalized = '100\nMembers';
    const central = await db.platformSettings.findUniqueOrThrow({ where: { id: 'singleton' } });
    await saveCentralStats({ expectedRevision: central.centralStatsVersion!, globalStats: rows(raw), indiaStats: rows(raw) }, actorRef);
    const storedCentral = await db.platformSettings.findUniqueOrThrow({ where: { id: 'singleton' } });
    expect(storedCentral.centralGlobalStats).toEqual(rows(normalized));
    expect(storedCentral.centralIndiaStats).toEqual(rows(normalized));
    const id = `k61-t3-normalized-${newline.length}`;
    await slide(id);
    await db.$transaction(tx => updateChapterStats(tx, { id, chapterId, actorRef, expectedRevision: 0, where: { id }, data: { config: { hasOverride: true, title: `Title${newline}Line`, stats: rows(raw), showTimer: true, _cards: [] } }, reauthorize: async () => true }));
    const stored = await db.slideDefinition.findUniqueOrThrow({ where: { id } });
    expect(stored.config).toEqual({ hasOverride: true, title: 'Title\nLine', stats: rows(normalized), showTimer: true, _cards: [] });
    const resolved = resolveEffectiveStatsSlideConfig(stored.slideKey, stored.config, {});
    expect(resolved).toMatchObject({ ok: true, title: 'Title\nLine', rows: rows(normalized) });
    for (const scopeKey of ['CENTRAL:singleton', `CHAPTER:${chapterId}:${id}`]) {
      const [history] = await db.$queryRaw<Array<{ snapshot: string; hash: string; valid: boolean }>>`SELECT release1_stats_canonical("afterSnapshot") AS snapshot, "afterHash" AS hash, "afterHash" = encode(sha256(convert_to(release1_stats_canonical("afterSnapshot"),'UTF8')),'hex') AS valid FROM "StatsChangeHistory" WHERE "scopeKey" = ${scopeKey} ORDER BY "afterRevision" DESC LIMIT 1`;
      expect(history.snapshot).toContain('100\\nMembers');
      expect(history.snapshot).not.toContain('\\r');
      expect(history.hash).toMatch(/^[a-f0-9]{64}$/);
      expect(history.valid).toBe(true);
    }
  });

  it('normalizes an initial chapter save before its create callback and history snapshot', async () => {
    const id = 'k61-t3-initial';
    const config = { hasOverride: true, title: 'Title\r\nLine', stats: rows('100\r\nMembers') };
    await db.$transaction(tx => initialChapterStats(tx, { slideKey: 'slide_28_global_stats__99', config, expectedRevision: 0, actorRef, create: statsConfigVersion => tx.slideDefinition.create({ data: { id, chapterId, slideKey: 'slide_28_global_stats__99', label: 'Stats', slideType: 'DATA_DRIVEN', section: 'Stats', templateKey: 'stats', config, statsConfigVersion } }) }));
    expect((await db.slideDefinition.findUniqueOrThrow({ where: { id } })).config).toEqual({ hasOverride: true, title: 'Title\nLine', stats: rows('100\nMembers') });
    const [history] = await db.$queryRaw<Array<{ snapshot: string; valid: boolean }>>`SELECT release1_stats_canonical("afterSnapshot") AS snapshot, "afterHash" = encode(sha256(convert_to(release1_stats_canonical("afterSnapshot"),'UTF8')),'hex') AS valid FROM "StatsChangeHistory" WHERE "slideDefinitionId" = ${id}`;
    expect(history.snapshot).toContain('100\\nMembers');
    expect(history.snapshot).not.toContain('\\r');
    expect(history.valid).toBe(true);
  });
});
