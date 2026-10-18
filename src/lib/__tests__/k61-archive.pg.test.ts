// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const fixture = await vi.hoisted(async () => {
  const { createK61PgFixture } = await import('./k61-pg-fixture');
  // Run with --no-file-parallelism: this suite reuses the stats fixture name.
  return process.env.K61_DB_URL ? createK61PgFixture('stats') : null;
});
const session = vi.hoisted(() => ({ user: { id: 'k61-f4b-super' } }));
vi.mock('@/lib/prisma', async original => fixture ? { prisma: fixture.runtime } : original());
vi.mock('@/lib/auth', () => ({ auth: async () => session }));

import { prisma as db } from '@/lib/prisma';
import { DELETE, PUT } from '@/app/api/chapters/[chapterId]/slide-definitions/[slideId]/route';
import { POST } from '@/app/api/chapters/[chapterId]/slide-definitions/restore/route';
import { saveCentralStats } from '../stats-change-history';

const chapterId = 'k61-f4b-chapter';
let sequence = 0;
async function slide(stats = true, archived = false, copyOfSlideId?: string, customKey?: string) {
  const n = ++sequence;
  return db.slideDefinition.create({ data: {
    id: `k61-f4b-slide-${n}`, chapterId, slideKey: customKey ?? (stats ? `slide_28_global_stats__${n}` : `custom_${n}`),
    label: 'Archive fixture', slideType: 'DATA_DRIVEN', section: 'Stats', templateKey: 'stats', config: {},
    displayOrder: n * 100, isEnabled: true, copyOfSlideId,
    ...(archived ? { isArchived: true, archivedAt: new Date(), archiveBatchId: `batch-${n}` } : {}),
  } });
}
const archive = (id: string, query = '') => DELETE(new NextRequest(`http://localhost/api/chapters/${chapterId}/slide-definitions/${id}${query}`, { method: 'DELETE' }), { params: Promise.resolve({ chapterId, slideId: id }) });
const restore = (slideIds: string[]) => POST(new NextRequest(`http://localhost/api/chapters/${chapterId}/slide-definitions/restore`, { method: 'POST', body: JSON.stringify({ slideIds }) }), { params: Promise.resolve({ chapterId }) });
const stored = (id: string) => db.slideDefinition.findUniqueOrThrow({ where: { id } });
const history = (id: string) => db.statsChangeHistory.findMany({ where: { slideDefinitionId: id }, orderBy: { afterRevision: 'asc' } });

describe.skipIf(!process.env.K61_DB_URL)('K61 F4b real archive and recovery under the stats guard', () => {
  beforeAll(async () => {
    await fixture!.setup();
    await db.chapter.create({ data: { id: chapterId, name: 'F4b fixture', slug: chapterId } });
    for (const [id, role] of [['k61-f4b-super', 'SUPER_ADMIN'], ['k61-f4b-editor', 'CHAPTER_ADMIN']] as const) {
      await db.user.create({ data: { id, email: `${id}@k61.invalid`, passwordHash: 'disabled-fixture', firstName: 'Fixture', lastName: 'Actor', role, chapterId, status: 'ACTIVE', activationPending: false } });
    }
    const pptModule = await db.module.create({ data: { key: 'ppt', name: 'PPT fixture' } });
    await db.chapterModuleSubscription.create({ data: { chapterId, moduleId: pptModule.id, currentPeriodStart: new Date(Date.now() - 86400000), currentPeriodEnd: new Date(Date.now() + 86400000) } });
    await saveCentralStats({ expectedRevision: 0, globalStats: [{ value: '100', label: 'Members' }] }, session.user.id);
  }, 15000);
  afterAll(async () => { await fixture!.cleanup(); }, 15000);

  // FOR UPDATE on Chapter blocks these real handlers behind FK KEY SHARE locks.
  it.each(['archive', 'restore'] as const)('completes stats %s within two seconds while Chapter KEY SHARE remains held', async action => {
    const target = await slide(true, action === 'restore');
    let ready!: () => void;
    let release!: () => void;
    let rejectReady!: (reason: unknown) => void;
    const held = new Promise<void>((resolve, reject) => { ready = resolve; rejectReady = reject; });
    const released = new Promise<void>(resolve => { release = resolve; });
    const holder = db.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR KEY SHARE`;
      ready();
      await released;
    }, { timeout: 8000 });
    void holder.catch(rejectReady);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pending: Promise<Response> | undefined;
    try {
      await held;
      const start = performance.now();
      pending = action === 'archive' ? archive(target.id) : restore([target.id]);
      const response = await Promise.race([
        pending,
        new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 2000); }),
      ]);
      if (!response) throw new Error(`${action} waited two seconds behind Chapter KEY SHARE`);
      const elapsed = performance.now() - start;
      console.log('Chapter KEY SHARE held:', action, response.status, elapsed, 'ms');
      expect(elapsed).toBeLessThan(2000);
      expect(response.status).toBe(200);
      expect(await stored(target.id)).toMatchObject({ isArchived: action === 'archive', statsConfigVersion: 1 });
      expect(await history(target.id)).toMatchObject([
        { actorKind: 'USER', actorRef: session.user.id, beforeRevision: 0, afterRevision: 1 },
      ]);
    } finally {
      clearTimeout(timer);
      release();
      await Promise.allSettled([holder, ...(pending ? [pending] : [])]);
    }
  }, 12000);

  // Omitting the archive history INSERT makes the real guard roll back this request.
  it('archives then restores stats with one actor-attributed revision per change and no collateral writes', async () => {
    session.user.id = 'k61-f4b-super';
    const target = await slide(), other = await slide();
    const central = await db.platformSettings.findUniqueOrThrow({ where: { id: 'singleton' } });
    const archived = await archive(target.id);
    console.log('archive status / committed row', archived.status, (await stored(target.id)).isArchived);
    expect(archived.status).toBe(200);
    expect(await archived.json()).toMatchObject({ success: true, archived: true, count: 1, deletedSlideIds: [target.id] });
    expect(await stored(target.id)).toMatchObject({ isArchived: true, statsConfigVersion: 1, config: {}, isEnabled: true });
    const restored = await restore([target.id]);
    expect(restored.status).toBe(200);
    expect(await restored.json()).toMatchObject({ success: true, restoredSlideIds: [target.id], count: 1, data: [{ id: target.id }] });
    expect(await stored(target.id)).toMatchObject({ isArchived: false, archivedAt: null, archiveBatchId: null, statsConfigVersion: 2, config: {}, isEnabled: true });
    expect(await history(target.id)).toMatchObject([
      { actorKind: 'USER', actorRef: session.user.id, beforeRevision: 0, afterRevision: 1, changedGroups: ['CHAPTER_STATS'] },
      { actorKind: 'USER', actorRef: session.user.id, beforeRevision: 1, afterRevision: 2, changedGroups: ['CHAPTER_STATS'] },
    ]);
    expect(await stored(other.id)).toEqual(other);
    expect(await history(other.id)).toEqual([]);
    expect(await db.platformSettings.findUniqueOrThrow({ where: { id: 'singleton' } })).toEqual(central);
  });

  it('restores a pre-existing archived stats slide without a guard rollback', async () => {
    const target = await slide(true, true);
    const response = await restore([target.id]);
    console.log('restore status / committed row', response.status, (await stored(target.id)).isArchived);
    expect(response.status).toBe(200);
    expect(await stored(target.id)).toMatchObject({ isArchived: false, statsConfigVersion: 1 });
    expect(await history(target.id)).toHaveLength(1);
  });

  it('keeps non-stats archive and restore responses, settings and unversioned state', async () => {
    const target = await slide(false);
    expect((await archive(target.id)).status).toBe(200);
    expect((await restore([target.id])).status).toBe(200);
    expect(await stored(target.id)).toMatchObject({ isArchived: false, statsConfigVersion: null, config: target.config, displayOrder: target.displayOrder, isEnabled: true });
    expect(await history(target.id)).toEqual([]);
  });

  it('preserves ppt.edit chapter-editor permission for stats archive and recovery', async () => {
    session.user.id = 'k61-f4b-editor';
    try {
      const target = await slide();
      const response = await archive(target.id);
      expect(response.status).toBe(200);
      expect((await restore([target.id])).status).toBe(200);
      expect((await history(target.id)).map(row => row.actorRef)).toEqual([session.user.id, session.user.id]);
    } finally { session.user.id = 'k61-f4b-super'; }
  });

  it('returns STATS_VERSION_CONFLICT for an explicitly stale archive revision without changing anything', async () => {
    const target = await slide();
    const response = await archive(target.id, '?expectedRevision=9');
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'STATS_VERSION_CONFLICT' });
    expect(await stored(target.id)).toEqual(target);
    expect(await history(target.id)).toEqual([]);
  });

  it('archives and restores stats copies together, including a custom-key descendant', async () => {
    const root = await slide();
    const copy = await slide(true, false, root.id, 'custom_stats_copy');
    const response = await archive(root.id, '?deleteAllCopies=true');
    expect(response.status).toBe(200);
    expect((await restore([root.id, copy.id])).status).toBe(200);
    for (const target of [root, copy]) {
      expect(await stored(target.id)).toMatchObject({ isArchived: false, statsConfigVersion: 2 });
      expect(await history(target.id)).toHaveLength(2);
    }
  });

  it('keeps a supplied stale revision on the legacy PUT archive entry point', async () => {
    const target = await slide();
    const response = await PUT(new NextRequest(`http://localhost/api/chapters/${chapterId}/slide-definitions/${target.id}`, {
      method: 'PUT', body: JSON.stringify({ isArchived: true, expectedRevision: 9 }),
    }), { params: Promise.resolve({ chapterId, slideId: target.id }) });
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'STATS_VERSION_CONFLICT' });
    expect(await stored(target.id)).toEqual(target);
  });

  it('compares the requested root revision without imposing it on differently versioned copies', async () => {
    const root = await slide();
    expect((await archive(root.id)).status).toBe(200);
    expect((await restore([root.id])).status).toBe(200);
    const copy = await slide(true, false, root.id);
    expect((await archive(root.id, '?deleteAllCopies=true&expectedRevision=2')).status).toBe(200);
    expect(await stored(root.id)).toMatchObject({ statsConfigVersion: 3, isArchived: true });
    expect(await stored(copy.id)).toMatchObject({ statsConfigVersion: 1, isArchived: true });
  });

  it('checks a DELETE body revision and rejects an invalid supplied revision without archiving', async () => {
    const target = await slide();
    for (const [expectedRevision, status, code] of [[9, 409, 'STATS_VERSION_CONFLICT'], [null, 422, 'STATS_CONFIG_INVALID']] as const) {
      const response = await DELETE(new NextRequest(`http://localhost/api/chapters/${chapterId}/slide-definitions/${target.id}`, {
        method: 'DELETE', body: JSON.stringify({ expectedRevision }),
      }), { params: Promise.resolve({ chapterId, slideId: target.id }) });
      expect(response.status).toBe(status);
      expect(await response.json()).toMatchObject({ code });
      expect(await stored(target.id)).toEqual(target);
      expect(await history(target.id)).toEqual([]);
    }
  });
});
