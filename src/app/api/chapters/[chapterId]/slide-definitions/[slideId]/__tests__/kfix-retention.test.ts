import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';

// Stateful mocks invoke real routes in sequence; restore cannot invent deleted rows.
type Row = Record<string, unknown>;
const fixture = vi.hoisted(() => ({ rows: [] as Row[], mappings: [] as Row[], locked: false,
  beforeLock: undefined as (() => void) | undefined, unlink: vi.fn(), authorize: vi.fn() }));
vi.mock('@/lib/auth', () => ({ auth: vi.fn(async () => ({ user: { id: 'fixture-editor' } })) }));
vi.mock('@/lib/authorization/chapter-action', () => ({ authorizeChapterAction: fixture.authorize }));
vi.mock('@/lib/seedRoleDefaults', () => ({ seedDefaultSlides: vi.fn() }));
vi.mock('@/lib/slide-content-assets', async original => ({
  ...await original<typeof import('@/lib/slide-content-assets')>(), deleteAssetFiles: fixture.unlink,
}));
vi.mock('@/lib/prisma', async () => {
  const { Prisma } = await import('@prisma/client');
  function matches(row: Row, where: Row = {}): boolean {
    return Object.entries(where).every(([key, value]) => {
      if (key === 'OR') return (value as Row[]).some(clause => matches(row, clause));
      if (value && typeof value === 'object' && !(value instanceof Date)) {
        const op = value as Row;
        if ('in' in op) return (op.in as unknown[]).includes(row[key]);
        if ('not' in op) return row[key] !== op.not;
        if ('gte' in op) return Number(row[key]) >= Number(op.gte);
        if ('gt' in op) return Number(row[key]) > Number(op.gt);
      }
      return row[key] === value;
    });
  }
  const tx = {
    $queryRaw: vi.fn(async () => { fixture.beforeLock?.(); fixture.beforeLock = undefined; fixture.locked = true; return []; }),
    slideDefinition: {
      count: vi.fn(async ({ where }) => fixture.rows.filter(row => matches(row, where)).length),
      findFirst: vi.fn(async ({ where }) => fixture.rows.find(row => matches(row, where)) ?? null),
      findMany: vi.fn(async ({ where, select }) => fixture.rows.filter(row => matches(row, where)).map(row =>
        select ? Object.fromEntries(Object.keys(select).filter(key => select[key]).map(key => [key, row[key]])) : { ...row })),
      create: vi.fn(async ({ data }) => {
        if (fixture.rows.some(row => row.chapterId === data.chapterId && row.slideKey === data.slideKey)) {
          throw new Prisma.PrismaClientKnownRequestError('Unique slide key', { code: 'P2002', clientVersion: 'fixture', meta: { target: ['chapterId', 'slideKey'] } });
        }
        const created = { id: 'new-slide', isArchived: false, archiveBatchId: null, archivedAt: null, ...data };
        fixture.rows.push(created); return created;
      }),
      updateMany: vi.fn(async ({ where, data }) => {
        const rows = fixture.rows.filter(row => matches(row, where));
        rows.forEach(row => {
          for (const [key, value] of Object.entries(data)) row[key] = value && typeof value === 'object' && 'increment' in value
            ? Number(row[key]) + Number(value.increment) : value;
        }); return { count: rows.length };
      }),
      update: vi.fn(async ({ where, data }) => { const row = fixture.rows.find(row => matches(row, where))!; Object.assign(row, data); return row; }),
      delete: vi.fn(async ({ where }) => { fixture.rows = fixture.rows.filter(row => !matches(row, where)); return {}; }),
    },
    roleSlideMapping: {
      findMany: vi.fn(async () => fixture.mappings),
      deleteMany: vi.fn(async ({ where }) => { fixture.mappings = fixture.mappings.filter(row => !matches(row, where)); return { count: 1 }; }),
    },
    chapterDesignation: { findMany: vi.fn(async () => []) }, user: { findMany: vi.fn(async () => []) },
    chapter: { findUnique: vi.fn(async () => ({ lastDeckNumbering: null })) },
  };
  return { prisma: { ...tx, $transaction: vi.fn(async action => {
    if (Array.isArray(action)) return Promise.all(action);
    const before = structuredClone(fixture.rows);
    try { return await action(tx); } catch (error) { fixture.rows = before; throw error; }
    finally { fixture.locked = false; }
  }) } };
});
import { prisma } from '@/lib/prisma';
import { DELETE, PUT } from '../route';
import { POST as restore } from '../../restore/route';
import { GET as list, POST as create } from '../../route';
import { PUT as reorder } from '../../reorder/route';
import { POST as clone } from '../clone/route';

const chapterId = 'fixture-chapter';
const params = (slideId: string) => ({ params: Promise.resolve({ chapterId, slideId }) });
function row(id: string, extra: Row = {}): Row {
  return { id, chapterId, slideKey: `fixture_${id}`, label: id, isCustom: true,
    isEnabled: true, isArchived: false, displayOrder: 7, section: 'Opening',
    slideType: 'STATIC', templateKey: 'image_slide', copyOfSlideId: null,
    config: { image: '/uploads/slide-content/fixture/image.png', title: 'Retained' },
    masterLayoutId: 'fixture-layout', appliedLayoutSnapshot: { version: 1 },
    archiveBatchId: null, archivedAt: null, updatedBy: null, updatedAt: new Date(), ...extra };
}
const remove = (id = 'root', all = false) => DELETE(new NextRequest(
  `http://fixture.invalid/slides/${id}${all ? '?deleteAllCopies=true' : ''}`, { method: 'DELETE' }), params(id));
const recover = (slideIds: string[]) => restore(new NextRequest('http://fixture.invalid/slides/restore', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slideIds }),
}), { params: Promise.resolve({ chapterId }) });
const inventory = (archived = false) => list(new NextRequest(`http://fixture.invalid/slides?enabledOnly=false${archived ? '&includeArchived=true' : ''}`),
  { params: Promise.resolve({ chapterId }) });
function settings(rows = fixture.rows) {
  return rows.map(slide => Object.fromEntries(Object.entries(slide).filter(([key]) =>
    !['updatedAt', 'updatedBy', 'isArchived', 'archiveBatchId', 'archivedAt'].includes(key))));
}
beforeEach(() => {
  vi.clearAllMocks(); fixture.locked = false; fixture.beforeLock = undefined;
  fixture.rows = [row('root'), row('unrelated', { isEnabled: false, displayOrder: 40 })];
  fixture.mappings = [{ chapterId, slideId: 'fixture_root', roleDefinitionId: 'fixture-role' }];
  fixture.unlink.mockResolvedValue({ failed: [] });
  fixture.authorize.mockResolvedValue({ ok: true, actor: { userId: 'fixture-editor', chapterId } });
});
afterEach(() => vi.useRealTimers());

describe('reorder validates the complete live inventory under the chapter lock', () => {
  const order = (orderedIds: string[]) => reorder(new NextRequest('http://fixture.invalid/reorder', {
    method: 'PUT', body: JSON.stringify({ orderedIds }),
  }), { params: Promise.resolve({ chapterId }) });

  it('rejects omitted live rows including disabled slides without changing any settings or positions', async () => {
    const before = structuredClone(fixture.rows);
    const response = await order(['root']);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'SLIDE_ORDER_CHANGED', error: expect.stringMatching(/reload.*retry/i) });
    expect(fixture.rows).toEqual(before);
  });

  it('rechecks membership after acquiring the lock so a newly restored row cannot be omitted', async () => {
    fixture.beforeLock = () => fixture.rows.push(row('restored', { displayOrder: 2 }));
    const response = await order(['unrelated', 'root']);
    expect(response.status).toBe(409);
    expect(fixture.rows.map(slide => [slide.id, slide.displayOrder])).toEqual([['root', 7], ['unrelated', 40], ['restored', 2]]);
  });

  it('rejects archived IDs before changing their saved positions or live rows', async () => {
    fixture.rows.push(row('archive', { isArchived: true, archiveBatchId: 'old', archivedAt: new Date('2026-10-01'), displayOrder: 1 }));
    const before = structuredClone(fixture.rows);
    expect((await order(['unrelated', 'archive', 'root'])).status).toBe(409);
    expect(fixture.rows).toEqual(before);
  });

  it.each([['root', 'root'], ['root', 'foreign'], ['missing']])('rejects duplicate or unowned IDs %j atomically', async (...ids) => {
    fixture.rows.push(row('foreign', { chapterId: 'other-chapter' }));
    const before = structuredClone(fixture.rows);
    expect((await order(ids)).status).toBe(400); expect(fixture.rows).toEqual(before);
  });

  it('orders enabled and disabled live rows, auditing only those rows and retaining full archive before-images', async () => {
    fixture.rows.push(row('archive', { isArchived: true, displayOrder: 1, archiveBatchId: 'old', archivedAt: new Date('2026-10-01') }));
    const before = structuredClone(fixture.rows);
    expect((await order(['unrelated', 'root'])).status).toBe(200);
    expect(fixture.rows).toEqual([
      { ...before[0], displayOrder: 2, updatedBy: 'fixture-editor' },
      { ...before[1], displayOrder: 1, updatedBy: 'fixture-editor' }, before[2],
    ]);
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: 'Serializable' });
  });

  it.each([
    ['P2034', undefined], ['P2010', { code: '40001' }], ['P2010', { code: '40P01' }],
  ])('maps database transaction conflict %s %j to a retryable 409', async (code, meta) => {
    vi.mocked(prisma.$transaction).mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError('database conflict', {
      code: code as string, meta: meta as Record<string, unknown> | undefined, clientVersion: 'fixture',
    }));
    const before = structuredClone(fixture.rows); const response = await order(['unrelated', 'root']);
    expect(response.status).toBe(409); expect(await response.json()).toMatchObject({ code: 'SLIDE_ORDER_CHANGED' });
    expect(fixture.rows).toEqual(before);
  });
});

describe('K1.4 actual delete/list/restore flow with stateful persistence mocks', () => {
  it('ordinary custom delete retains row, mappings, assets and exact settings through restore', async () => {
    const before = structuredClone(fixture.rows); const mappings = structuredClone(fixture.mappings);
    const deleted = await remove(); expect(deleted.status).toBe(200);
    expect(fixture.rows).toHaveLength(2);
    expect(fixture.rows[0]).toMatchObject({ isArchived: true, isEnabled: true, archivedAt: expect.any(Date), archiveBatchId: expect.any(String) });
    expect(fixture.mappings).toEqual(mappings); expect(fixture.unlink).not.toHaveBeenCalled();
    expect((await (await inventory()).json()).data.map((slide: Row) => slide.id)).toEqual(['unrelated']);
    expect((await recover((await deleted.json()).deletedSlideIds)).status).toBe(200);
    expect(settings()).toEqual(settings(before)); expect(fixture.rows.every(slide => !slide.isArchived)).toBe(true);
    expect(fixture.rows[1]).toEqual(before[1]);
    expect(prisma.slideDefinition.delete).not.toHaveBeenCalled(); expect(prisma.roleSlideMapping.deleteMany).not.toHaveBeenCalled();
  });
  it.each([true, false])('restores mixed enable flags and exact settings (original enabled=%s)', async enabled => {
    fixture.rows[0].isEnabled = enabled;
    fixture.rows.push(row('copy-on', { copyOfSlideId: 'root', displayOrder: 11 }), row('copy-off', { copyOfSlideId: 'root', isEnabled: false, displayOrder: 19 }));
    const before = structuredClone(fixture.rows);
    const response = await remove('root', true); expect(response.status).toBe(200);
    const ids = (await response.json()).deletedSlideIds; expect(ids).toEqual(['root', 'copy-on', 'copy-off']);
    expect(fixture.rows.filter(slide => slide.isArchived)).toHaveLength(3);
    expect((await recover(ids)).status).toBe(200); expect(settings()).toEqual(settings(before)); expect(fixture.rows[1]).toEqual(before[1]);
  });
  it('SC4 lists only live copies in HAS_COPIES and retains archived copies', async () => {
    fixture.rows.push(row('copy', { copyOfSlideId: 'root' }), row('old-copy', { copyOfSlideId: 'root', isArchived: true }));
    const before = structuredClone(fixture.rows); const response = await remove(); expect(response.status).toBe(409);
    const body = await response.json(); expect(body.code).toBe('HAS_COPIES');
    expect(body.copies.map((copy: Row) => copy.id)).toEqual(['copy']); expect(fixture.rows).toEqual(before);
  });
  it('archives an original when all its copies are already archived, without restarting their retention', async () => {
    const oldCopy = row('old-copy', { copyOfSlideId: 'root', isArchived: true, archiveBatchId: 'older', archivedAt: new Date('2026-10-01') });
    fixture.rows.push(oldCopy); const before = structuredClone(oldCopy);
    expect((await remove()).status).toBe(200); expect(oldCopy).toEqual(before);
  });
  it.each([true, false])('returns a key conflict and rolls back placement changes (existing archived=%s)', async archived => {
    fixture.rows[0].isArchived = archived; const before = structuredClone(fixture.rows);
    const response = await create(new NextRequest('http://fixture.invalid/slides', { method: 'POST', body: JSON.stringify({
      slideKey: 'fixture_root', label: 'Collision', slideType: 'STATIC', section: 'Opening', templateKey: 'blank', displayOrder: 1,
    }) }), { params: Promise.resolve({ chapterId }) });
    expect(response.status).toBe(409); expect(await response.json()).toMatchObject({ code: 'SLIDE_KEY_CONFLICT' });
    expect(fixture.rows).toEqual(before);
  });
  it('restores into unique positions after a visible-only reorder, preserving the reordered live rows', async () => {
    fixture.rows = [row('root', { displayOrder: 2 }), row('a', { displayOrder: 1 }), row('b', { displayOrder: 3 }),
      row('old', { isArchived: true, displayOrder: 2 })];
    await remove();
    expect((await reorder(new NextRequest('http://fixture.invalid/reorder', { method: 'PUT', body: JSON.stringify({ orderedIds: ['b', 'a'] }) }),
      { params: Promise.resolve({ chapterId }) })).status).toBe(200);
    expect((await recover(['root'])).status).toBe(200);
    const live = fixture.rows.filter(slide => !slide.isArchived).sort((a, b) => Number(a.displayOrder) - Number(b.displayOrder));
    expect(live.map(slide => [slide.id, slide.displayOrder])).toEqual([['b', 1], ['root', 2], ['a', 3]]);
    expect(fixture.rows.find(slide => slide.id === 'old')!.displayOrder).toBe(2);
  });
  it('reads chapter metadata without loading every config or layout during restore validation', async () => {
    await remove(); vi.mocked(prisma.slideDefinition.findMany).mockClear(); await recover(['root']);
    const query = vi.mocked(prisma.slideDefinition.findMany).mock.calls[0][0];
    expect(query?.select).toMatchObject({ id: true, displayOrder: true, isArchived: true });
    expect(query?.select).not.toHaveProperty('config'); expect(query?.select).not.toHaveProperty('appliedLayoutSnapshot');
  });
  it('restores after a copy reuses the archived position, keeping copy settings and the live order', async () => {
    fixture.rows = [row('root', { displayOrder: 2, isEnabled: false }), row('a', { displayOrder: 1 }), row('b', { displayOrder: 3 })];
    const rootBefore = structuredClone(fixture.rows[0]); await remove();
    const copyResponse = await clone(new NextRequest('http://fixture.invalid/copy', { method: 'POST' }), params('a'));
    expect(copyResponse.status).toBe(201);
    expect((await recover(['root'])).status).toBe(200);
    const live = [...fixture.rows].sort((a, b) => Number(a.displayOrder) - Number(b.displayOrder));
    expect(live.map(slide => [slide.id, slide.displayOrder])).toEqual([['a', 1], ['root', 2], ['new-slide', 3], ['b', 4]]);
    expect(fixture.rows[0]).toMatchObject({ isEnabled: false, config: rootBefore.config, appliedLayoutSnapshot: rootBefore.appliedLayoutSnapshot });
    expect(fixture.rows.find(slide => slide.id === 'new-slide')).toMatchObject({ copyOfSlideId: 'a', isEnabled: true });
  });
  it('rejects a repeated delete with 409 without changing the first archive receipt', async () => {
    expect((await remove()).status).toBe(200); const before = structuredClone(fixture.rows);
    const response = await remove(); expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'SLIDE_ARCHIVED' }); expect(fixture.rows).toEqual(before);
  });
  it('legacy PUT archive keeps its single-delete 409 rule even with a delete-all query', async () => {
    fixture.rows.push(row('copy', { copyOfSlideId: 'root' }));
    const before = structuredClone(fixture.rows);
    const response = await PUT(new NextRequest('http://fixture.invalid/slides/root?deleteAllCopies=true', {
      method: 'PUT', body: JSON.stringify({ isArchived: true }),
    }), params('root'));
    expect(response.status).toBe(409); expect(await response.json()).toMatchObject({ code: 'HAS_COPIES' });
    expect(fixture.rows).toEqual(before);
  });
  it('rejects foreign dependencies without mutation', async () => {
    fixture.rows.push(row('foreign-copy', { chapterId: 'other-chapter', copyOfSlideId: 'root' }));
    const before = structuredClone(fixture.rows); const response = await remove('root', true); expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'COPY_INTEGRITY_ERROR' }); expect(fixture.rows).toEqual(before);
  });
  it('rejects mixed own/foreign or missing restore atomically', async () => {
    await remove(); fixture.rows.push(row('foreign', { chapterId: 'other-chapter', isArchived: true }));
    const before = structuredClone(fixture.rows);
    expect((await recover(['root', 'foreign'])).status).toBe(404); expect((await recover(['root', 'missing'])).status).toBe(404);
    expect(fixture.rows).toEqual(before);
  });
  it('rejects partial batches and active IDs, retaining separately archived copies', async () => {
    fixture.rows.push(row('copy', { copyOfSlideId: 'root' }), row('old-copy', { copyOfSlideId: 'root', isArchived: true, archiveBatchId: 'older-batch' }));
    const response = await remove('root', true); const ids = (await response.json()).deletedSlideIds;
    const before = structuredClone(fixture.rows);
    expect((await recover(['root'])).status).toBe(409); expect((await recover([...ids, 'unrelated'])).status).toBe(409); expect(fixture.rows).toEqual(before);
    expect((await recover(ids)).status).toBe(200); expect(fixture.rows.find(slide => slide.id === 'old-copy')!.isArchived).toBe(true);
  });
  it('fresh inventory enables recovery at 30 days; expiry never hard-deletes', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-14T12:00:00Z'));
    await remove(); const deletedAt = fixture.rows[0].archivedAt;
    vi.setSystemTime(new Date('2026-11-13T12:00:00Z'));
    const archived = (await (await inventory(true)).json()).data.filter((slide: Row) => slide.isArchived);
    expect(archived.map((slide: Row) => slide.id)).toEqual(['root']); expect((await recover(['root'])).status).toBe(200);
    await remove(); fixture.rows[0].archivedAt = deletedAt;
    vi.setSystemTime(new Date('2026-11-13T12:00:00.001Z'));
    expect((await recover(['root'])).status).toBe(410); expect(fixture.rows[0].isArchived).toBe(true);
    expect(fixture.rows).toHaveLength(2); expect(fixture.unlink).not.toHaveBeenCalled();
  });
  it('legacy archive preserves the stored disabled flag without guessing lost history', async () => {
    fixture.rows[0] = row('root', { isArchived: true, isEnabled: false });
    expect((await recover(['root'])).status).toBe(200); expect(fixture.rows[0].isEnabled).toBe(false);
  });
  it('rechecks under lock so concurrent delete cannot restart retention', async () => {
    const earlier = new Date('2026-10-01T00:00:00Z');
    fixture.beforeLock = () => Object.assign(fixture.rows[0], { isArchived: true, archivedAt: earlier, archiveBatchId: 'earlier-batch' });
    expect((await remove()).status).toBe(409); expect(fixture.rows[0]).toMatchObject({ archivedAt: earlier, archiveBatchId: 'earlier-batch' });
  });
  it('refuses restore when a copy original remains archived or is foreign', async () => {
    fixture.rows[0].isArchived = true; fixture.rows.push(row('copy', { isArchived: true, copyOfSlideId: 'root' }));
    expect((await recover(['copy'])).status).toBe(409); fixture.rows[0].chapterId = 'other-chapter';
    expect((await recover(['copy'])).status).toBe(409); expect(fixture.rows.at(-1)!.isArchived).toBe(true);
  });
  it('refuses a newly introduced foreign dependent during recovery', async () => {
    await remove(); fixture.rows.push(row('foreign-copy', { chapterId: 'other-chapter', copyOfSlideId: 'root' }));
    const before = structuredClone(fixture.rows);
    expect((await recover(['root'])).status).toBe(409); expect(fixture.rows).toEqual(before);
  });
  it('serializes archive and recovery at the same isolation level as copy creation', async () => {
    await remove(); await recover(['root']);
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: 'Serializable' });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
  });
  it('PUT cannot bypass recovery or edit archived settings', async () => {
    await remove(); const before = structuredClone(fixture.rows);
    for (const body of [{ isArchived: false }, { isEnabled: false }, { config: {} }]) {
      expect((await PUT(new NextRequest('http://fixture.invalid/slides/root', { method: 'PUT', body: JSON.stringify(body) }), params('root'))).status).toBe(409);
    }
    expect(fixture.rows).toEqual(before);
  });
  it('denial precedes persistence access', async () => {
    fixture.authorize.mockResolvedValue({ ok: false, response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) });
    expect((await remove()).status).toBe(403); expect((await recover(['root'])).status).toBe(403);
    expect(prisma.$transaction).not.toHaveBeenCalled(); expect(prisma.slideDefinition.findFirst).not.toHaveBeenCalled();
  });
});
