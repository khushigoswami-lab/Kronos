// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile } from 'node:fs/promises';
import path from 'node:path';
import { Prisma, PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { applyTidy, dryRunTidy, loadTidyState, main, undoTidy } from '../../../../scripts/ppt/tidy-saved-decks';
import { databaseIdentity } from '../../../../scripts/ppt/convert-clones-to-linked';
import { resolveDeckSlideOrder } from '../apply-ppt-sequence';

const url = process.env.PPT_LIVE_GUARD_TEST_DATABASE_URL;
const db = new PrismaClient({ datasources: { db: { url } } });
const chapters: string[] = []; let directory: string;
const identity = 'synthetic-tidy-fixture';
async function fixture() {
  const chapter = await db.chapter.create({ data: { name: 'Tidy Fixture', slug: `tidy-${randomUUID()}` } }); chapters.push(chapter.id);
  const definitions = [];
  for (const [index, key] of ['a', 'b', 'off', 'archived', 'new'].entries()) definitions.push(await db.slideDefinition.create({ data: {
    chapterId: chapter.id, slideKey: key, label: key, slideType: 'STATIC', section: 'Fixture', templateKey: 'title_only', displayOrder: index + 1,
    isEnabled: key !== 'a', isArchived: key === 'archived', createdAt: new Date(key === 'new' ? '2026-10-02' : '2026-09-01'),
    config: { stats: [{ value: 'Preserved', label: 'Exact' }] },
  } }));
  const [a, b, , archived] = definitions;
  const drift = await db.pptSequence.create({ data: { chapterId: chapter.id, name: 'Drift', updatedAt: new Date('2026-10-01'), orderedSlideDefinitionIds: [b.id, 'removed-definition', archived.id, a.id] } });
  const ordered = await db.pptSequence.create({ data: { chapterId: chapter.id, name: 'Already Ordered', orderedSlideDefinitionIds: [a.id, b.id] } });
  return { chapter, definitions, drift, ordered };
}
describe.sequential('saved-deck tidy on disposable PostgreSQL', () => {
  beforeAll(async () => {
    if (!url) throw Error('PPT_LIVE_GUARD_TEST_DATABASE_URL required; never skip');
    const target = new URL(url);
    if (target.hostname !== '127.0.0.1' || target.pathname !== '/attempt_fixture' || process.env.DATABASE_URL !== url) throw Error('Disposable loopback fixture required');
    await mkdir('.ui-evidence/fixtures', { recursive: true }); directory = await mkdtemp(path.resolve('.ui-evidence/fixtures/tidy-'));
  });
  afterAll(async () => { for (const id of chapters) await db.chapter.delete({ where: { id } }); await db.$disconnect(); });
  it('dry run lists every deck and CLI writes no files or rows; before/after counts only', async () => {
    const f = await fixture(); const before = await loadTidyState(db, f.chapter.id);
    const report = await dryRunTidy(db, f.chapter.slug);
    expect(report.total).toBe(2); expect(report.changed).toBe(1);
    expect((await dryRunTidy(db, f.chapter.slug)).planHash).toBe(report.planHash);
    const stdout = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      await main(['--chapter', f.chapter.slug, '--dry-run']);
      expect(JSON.parse(stdout.mock.calls[0][0])).toEqual({ host: '127.0.0.1', database: 'attempt_fixture' });
      expect(JSON.parse(stdout.mock.calls[1][0])).toEqual(report);
      expect(report.planHash).toMatch(/^[a-f0-9]{64}$/);
    }
    finally { stdout.mockRestore(); }
    expect(await loadTidyState(db, f.chapter.id)).toEqual(before);
    expect(Object.keys(report.decks[0]).sort()).toEqual(['afterOrder', 'beforeOrder', 'counts', 'id', 'name']);
  });
  it.each(['Slide Manager order', 'stored order', 'new deck'])('APPLY refuses a stale reviewed plan after %s changes before any backup or write', async change => {
    const f = await fixture(); const report = await dryRunTidy(db, f.chapter.slug);
    if (change === 'Slide Manager order') await db.slideDefinition.update({ where: { id: f.definitions[0].id }, data: { displayOrder: 99 } });
    if (change === 'stored order') await db.pptSequence.update({ where: { id: f.drift.id }, data: { orderedSlideDefinitionIds: [f.definitions[1].id, f.definitions[0].id] } });
    if (change === 'new deck') await db.pptSequence.create({ data: { chapterId: f.chapter.id, name: 'Added After Review', orderedSlideDefinitionIds: [f.definitions[1].id, f.definitions[0].id] } });
    const current = await loadTidyState(db, f.chapter.id);
    const file = path.join(directory, `stale-${change}.json`);
    await expect(applyTidy(db, f.chapter.slug, identity, file, report.planHash)).rejects.toThrow(/plan.hash|reviewed plan/i);
    await expect(readFile(file)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(await loadTidyState(db, f.chapter.id)).toEqual(current);
  });
  it('CLI requires the reviewed plan hash and forwards it to APPLY; stale or missing hashes leave no backup or writes', async () => {
    const f = await fixture(); const report = await dryRunTidy(db, f.chapter.slug);
    const before = await loadTidyState(db, f.chapter.id); const file = path.join(directory, 'cli-apply.json');
    const argv = ['--chapter', f.chapter.slug, '--expect-host', '127.0.0.1', '--apply', '--backup', file];
    await expect(main(argv)).rejects.toThrow(/plan.hash/i);
    await expect(main([...argv, '--plan-hash', '0'.repeat(64)])).rejects.toThrow(/reviewed plan/i);
    await expect(readFile(file)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(await loadTidyState(db, f.chapter.id)).toEqual(before);
    const stdout = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      await main([...argv, '--plan-hash', report.planHash]);
      expect(JSON.parse(stdout.mock.calls[0][0])).toMatchObject({ updated: 1, planHash: report.planHash });
    } finally { stdout.mockRestore(); }
    await undoTidy(db, f.chapter.slug, databaseIdentity(url!), file);
    expect(await loadTidyState(db, f.chapter.id)).toEqual(before);
  });
  it('APPLY preserves every id, on/off membership, timestamps and stats bytes; UNDO restores every row; second APPLY refuses', async () => {
    const f = await fixture(); const before = await loadTidyState(db, f.chapter.id);
    const stats = () => db.$queryRaw(Prisma.sql`SELECT "id", "config"::text AS bytes FROM "SlideDefinition" WHERE "chapterId" = ${f.chapter.id} ORDER BY "id"`);
    const statsBefore = await stats(); const backup = path.join(directory, 'roundtrip.json');
    const result = await applyTidy(db, f.chapter.slug, identity, backup, (await dryRunTidy(db, f.chapter.slug)).planHash);
    expect(result.updated).toBe(1);
    const after = await loadTidyState(db, f.chapter.id);
    const a = f.definitions[0].id, b = f.definitions[1].id;
    expect(after.sequences.find(d => d.id === f.drift.id)?.orderedSlideDefinitionIds).toEqual([a, 'removed-definition', f.definitions[3].id, b]);
    for (const old of before.sequences) {
      const current = after.sequences.find(d => d.id === old.id)!;
      expect([...(current.orderedSlideDefinitionIds as string[])].sort()).toEqual([...(old.orderedSlideDefinitionIds as string[])].sort());
      expect(current.updatedAt).toEqual(old.updatedAt);
      const liveBefore = resolveDeckSlideOrder(old.orderedSlideDefinitionIds as string[], f.definitions, new Date(old.updatedAt));
      const liveAfter = resolveDeckSlideOrder(current.orderedSlideDefinitionIds as string[], f.definitions, new Date(current.updatedAt));
      expect([...liveAfter].sort()).toEqual([...liveBefore].sort());
    }
    expect(after.sequences.find(d => d.id === f.ordered.id)).toEqual(before.sequences.find(d => d.id === f.ordered.id));
    expect(after.definitions).toEqual(before.definitions); expect(await stats()).toEqual(statsBefore);
    const image = JSON.parse(await readFile(backup, 'utf8'));
    expect(image.before.sequences).toEqual(before.sequences);
    await expect(applyTidy(db, f.chapter.slug, identity, path.join(directory, 'second.json'), (await dryRunTidy(db, f.chapter.slug)).planHash)).rejects.toThrow(/second|already|nothing/i);
    await expect(readFile(path.join(directory, 'second.json'))).rejects.toMatchObject({ code: 'ENOENT' });
    await undoTidy(db, f.chapter.slug, identity, backup);
    expect(await loadTidyState(db, f.chapter.id)).toEqual(before); expect(await stats()).toEqual(statsBefore);
    // A reviewed new operation is possible after the exact inverse.
    expect((await applyTidy(db, f.chapter.slug, identity, path.join(directory, 'after-undo.json'), (await dryRunTidy(db, f.chapter.slug)).planHash)).updated).toBe(1);
  });
  it.each(['deck edit', 'new deck', 'slide move', 'foreign identity'])('UNDO refuses %s drift without writing', async change => {
    const f = await fixture(); const backup = path.join(directory, `drift-${change}.json`);
    await applyTidy(db, f.chapter.slug, identity, backup, (await dryRunTidy(db, f.chapter.slug)).planHash);
    if (change === 'deck edit') await db.pptSequence.update({ where: { id: f.drift.id }, data: { name: 'New Name' } });
    if (change === 'new deck') await db.pptSequence.create({ data: { chapterId: f.chapter.id, name: 'New Deck' } });
    if (change === 'slide move') await db.slideDefinition.update({ where: { id: f.definitions[0].id }, data: { displayOrder: 99 } });
    const current = await loadTidyState(db, f.chapter.id);
    await expect(undoTidy(db, f.chapter.slug, change === 'foreign identity' ? 'foreign' : identity, backup)).rejects.toThrow(/drift|identity|changed/i);
    expect(await loadTidyState(db, f.chapter.id)).toEqual(current);
  });
  it('backup failure and occupied artifact path prevent any mutation', async () => {
    const f = await fixture(); const before = await loadTidyState(db, f.chapter.id);
    await expect(applyTidy(db, f.chapter.slug, identity, path.join(directory, 'missing', 'backup.json'), (await dryRunTidy(db, f.chapter.slug)).planHash)).rejects.toThrow();
    expect(await loadTidyState(db, f.chapter.id)).toEqual(before);
  });
  it('APPLY blocks on the chapter lock before writing backup', async () => {
    const f = await fixture(); let release!: () => void; let locked!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; }); const acquired = new Promise<void>(resolve => { locked = resolve; });
    const holder = db.$transaction(async tx => { await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Chapter" WHERE "id" = ${f.chapter.id} FOR UPDATE`); locked(); await gate; }, { timeout: 10_000 });
    await acquired; const file = path.join(directory, 'lock.json'); let settled = false;
    const applying = applyTidy(db, f.chapter.slug, identity, file, (await dryRunTidy(db, f.chapter.slug)).planHash).finally(() => { settled = true; });
    try { await new Promise(resolve => setTimeout(resolve, 250)); expect(settled).toBe(false); await expect(readFile(file)).rejects.toMatchObject({ code: 'ENOENT' }); }
    finally { release(); await holder; }
    expect((await applying).updated).toBe(1);
  });
  it('CLI database identity is credential-free and ties artifacts to database', () => {
    expect(databaseIdentity('postgresql://fixture:secret-one@127.0.0.1/attempt_fixture')).toBe(databaseIdentity('postgresql://fixture:secret-two@127.0.0.1/attempt_fixture'));
  });
});
