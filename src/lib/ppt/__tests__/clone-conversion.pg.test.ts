// @vitest-environment node
import { readDbIdentity } from '../../../../scripts/ppt/db-target-guard.mjs';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { Prisma, PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyConversionReport, createConversionReport, rollbackConversion, loadConversionState, writeDurableJson } from '../../../../scripts/ppt/clone-conversion-store';
import { canonicalHash } from '../../../../scripts/ppt/clone-conversion-core.mjs';
import { main, readMeetingCatalog } from '../../../../scripts/ppt/convert-clones-to-linked';
import { applyCopiesFollowOriginal, buildCopyIndex } from '../copy-follows-original.mjs';
import { getPptLayoutPresetDocument } from '../layout-options';
import { resolveChapterSlideLayouts } from '../chapter-layout-injection';
import type { MasterLayoutDocument } from '../master-layout';
import { initialChapterStats } from '../../stats-change-history';
import { createK61PgFixture } from '../../__tests__/k61-pg-fixture';

const url = process.env.PPT_LIVE_GUARD_TEST_DATABASE_URL;
const db = new PrismaClient({ datasources: { db: { url } } });
const chapters: string[] = [];
let identity: string;
let directory: string;
const catalog = [
  { id: 'slide_04_president_announcement_1', template: 'single_person', recurring_group: 'president', section: 'Opening', fields: [{ key: 'title', default: 'President Announcement' }] },
  { id: 'slide_10_president_announcement_2', template: 'single_person', recurring_group: 'president', section: 'Close', fields: [{ key: 'title', default: 'President Announcement' }] },
  { id: 'slide_16_president_announcement_3', template: 'single_person', recurring_group: 'president', section: 'Close', fields: [{ key: 'title', default: 'President Announcement' }] },
];
async function fixture(database = db) {
  const chapter = await database.chapter.create({ data: { name: 'Synthetic Conversion Chapter', slug: `l3-conversion-${randomUUID()}` } });
  if (database === db) chapters.push(chapter.id);
  const role = await database.roleDefinition.create({ data: { chapterId: chapter.id, name: 'President', slug: 'president' } });
  const member = await database.member.create({ data: { chapterId: chapter.id, firstName: 'Synthetic', lastName: 'President', email: `conversion-${randomUUID()}@fixture.invalid`, company: 'Fixture', category: 'Fixture', joinDate: new Date() } });
  await database.chapterDesignation.create({ data: { chapterId: chapter.id, roleDefinitionId: role.id, memberId: member.id } });
  const slides = [];
  for (const [index, def] of catalog.entries()) {
    const slide = await database.slideDefinition.create({ data: { chapterId: chapter.id, slideKey: def.id, label: 'President Announcement', section: def.section, templateKey: def.template, slideType: 'DESIGNATION', displayOrder: index + 1, config: index === 2 ? { title: 'Different Fixture' } : {} } }); slides.push(slide);
    await database.roleSlideMapping.create({ data: { chapterId: chapter.id, roleDefinitionId: role.id, slideId: slide.slideKey, templateKey: 'single_person', displayOrder: index } });
  }
  return { chapter, role, slides, member };
}

describe.sequential('conversion real DB backup, drift and exact inverse', () => {
  beforeAll(async () => {
    if (!url) throw Error('Critical conversion tests require PPT_LIVE_GUARD_TEST_DATABASE_URL; never silently skip.');
    const target = new URL(url);
    if (!['postgres:', 'postgresql:'].includes(target.protocol) || target.hostname !== '127.0.0.1' || target.pathname !== '/attempt_fixture' || process.env.DATABASE_URL !== url) throw Error('Critical conversion tests require exact controller loopback fixture.');
    identity = (await readDbIdentity(db)).dbIdentity;
    directory = await mkdtemp(path.join(tmpdir(), 'a4-conversion-'));
  });
  afterAll(async () => { for (const chapterId of chapters) { await db.slideDefinition.deleteMany({ where: { chapterId, copyOfSlideId: { not: null } } }); await db.chapter.delete({ where: { id: chapterId } }); } await db.$disconnect(); });
  it.each(['apply', 'undo', 'dry-run'])('K04 CLI %s enforces the recorded database identity before artifacts or writes', async mode => {
    const f = await fixture(); const actual = await readDbIdentity(db);
    const before = canonicalHash(await loadConversionState(db, f.chapter.id));
    const backup = path.join(directory, `a4-${mode}.json`);
    const operation = mode === 'apply' ? ['--apply', '--report-file', backup, '--backup', backup] : mode === 'undo' ? ['--undo', backup] : ['--dry-run'];
    const argv = ['--chapter', f.chapter.slug, '--expect-host', '127.0.0.1', ...operation];
    await expect(main(argv)).rejects.toThrow(/expect-db-identity/);
    await expect(main([...argv, '--expect-db-identity', '0'.repeat(64)])).rejects.toThrow(/identity.*match/i);
    await expect(readFile(backup)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(canonicalHash(await loadConversionState(db, f.chapter.id))).toBe(before);
    if (mode === 'undo') await expect(main([...argv, '--expect-db-identity', actual.dbIdentity])).rejects.toThrow(/ENOENT/);
  });
  it('D1 renderer preset P differs from original explicit D despite active snapshot D; APPLY excludes the pair', async () => {
    const f = await fixture();
    const documentD = getPptLayoutPresetDocument('CHAPTER_SUMMARY')!;
    const documentP = getPptLayoutPresetDocument('EXECUTIVE_VIEW')!;
    // title_only accepts the preset's generic slots; single_person rejects them.
    const layoutCatalog = catalog.map(def => ({ ...def, template: 'title_only' }));
    await db.slideDefinition.updateMany({ where: { chapterId: f.chapter.id }, data: { templateKey: 'title_only' } });
    await db.roleSlideMapping.updateMany({ where: { chapterId: f.chapter.id }, data: { templateKey: 'title_only' } });
    await db.chapter.update({ where: { id: f.chapter.id }, data: { pptLayoutOption: 'EXECUTIVE_VIEW', activeLayoutSnapshot: documentD as Prisma.InputJsonValue } });
    await db.slideDefinition.update({ where: { id: f.slides[0].id }, data: { appliedLayoutSnapshot: documentD as Prisma.InputJsonValue } });
    const before = await loadConversionState(db, f.chapter.id);
    const resolution = resolveChapterSlideLayouts({ chapterId: f.chapter.id, isReferenceChapter: true, pptLayoutOption: 'EXECUTIVE_VIEW', activeLayoutSnapshot: documentD,
      slideDefs: before.definitions.map(def => ({ ...def, appliedLayoutSnapshot: def.appliedLayoutSnapshot as MasterLayoutDocument | null })), masterLayouts: [] }, []);
    expect(resolution.resolvedLayouts[f.slides[0].slideKey]).toEqual({ ...documentD, templateKey: 'title_only' });
    expect(resolution.resolvedLayouts[f.slides[1].slideKey]).toEqual({ ...documentP, templateKey: 'title_only' });
    const report = await createConversionReport(db, f.chapter.slug, layoutCatalog, identity);
    const candidate = report.plan.candidates.find(c => c.copyId === f.slides[1].id)!;
    expect(candidate.eligible).toBe(false);
    expect(['different', 'ambiguous']).toContain(candidate.status);
    const file = path.join(directory, 'D1-refused.json');
    await expect(applyConversionReport(db, report, layoutCatalog, identity, file)).rejects.toThrow(/eligible/i);
    expect(await loadConversionState(db, f.chapter.id)).toEqual(before);
    await expect(readFile(file)).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('D4 real Silver report persists, reloads, APPLY converts only the eligible pair and UNDO restores exactly', async () => {
    const f = await fixture();
    // A container without Python may consume a freshly exported real catalog.
    const realCatalog = (process.env.PPT_COPY_TEST_CATALOG ? JSON.parse(await readFile(process.env.PPT_COPY_TEST_CATALOG, 'utf8')) : readMeetingCatalog()) as Array<{ id: string; label: string; section: string; template?: string }>;
    const keys = ['slide_07_silver_sponsors', 'slide_49_silver_sponsor_announce', 'slide_49b_silver_sponsor_video'];
    for (const [index, key] of keys.entries()) {
      const def = realCatalog.find(def => def.id === key)!;
      expect(def).toBeDefined();
      await db.slideDefinition.create({ data: { chapterId: f.chapter.id, slideKey: key, label: def.label, section: def.section, templateKey: 'multi_person', slideType: 'DESIGNATION', displayOrder: 10 + index, config: {} } });
    }
    expect(realCatalog.find(def => def.id === keys[2])).not.toHaveProperty('template');
    const before = await loadConversionState(db, f.chapter.id);
    const report = await createConversionReport(db, f.chapter.slug, realCatalog, identity, { includeGroups: ['silver-sponsors'] });
    expect(report.plan.candidates.filter(c => c.group === 'silver-sponsors').map(c => [c.copyKey, c.status, c.eligible])).toEqual([[keys[1], 'identical', true], [keys[2], 'different', false]]);
    const reportFile = path.join(directory, 'D4-silver-report.json');
    await writeDurableJson(reportFile, report);
    const reloaded = JSON.parse(await readFile(reportFile, 'utf8'));
    const backupFile = path.join(directory, 'D4-silver-backup.json');
    expect((await applyConversionReport(db, reloaded, realCatalog, identity, backupFile)).converted).toBe(1);
    const after = await loadConversionState(db, f.chapter.id);
    const root = after.definitions.find(def => def.slideKey === keys[0])!;
    expect(after.definitions.find(def => def.slideKey === keys[1])!.copyOfSlideId).toBe(root.id);
    expect(after.definitions.find(def => def.slideKey === keys[2])).toEqual(before.definitions.find(def => def.slideKey === keys[2]));
    await rollbackConversion(db, backupFile, f.chapter.slug, identity);
    expect(await loadConversionState(db, f.chapter.id)).toEqual(before);
  });
  it('report is read-only; SQL equals eligible report; repeat APPLY refuses and UNDO restores every row', async () => {
    const f = await fixture(); const before = await loadConversionState(db, f.chapter.id); const beforeHash = canonicalHash(before);
    const report = await createConversionReport(db, f.chapter.slug, catalog, identity);
    expect(canonicalHash(await loadConversionState(db, f.chapter.id))).toBe(beforeHash);
    const backupFile = path.join(directory, 'roundtrip-backup.json');
    const apply = await applyConversionReport(db, report, catalog, identity, backupFile);
    expect(apply.converted).toBe(1);
    const backup = JSON.parse(await readFile(backupFile, 'utf8'));
    expect(backup.before.rows[0]).toEqual(JSON.parse(JSON.stringify(f.slides[1])));
    expect(backup.before.mappings).toHaveLength(1);
    expect((await db.slideDefinition.findUniqueOrThrow({ where: { id: f.slides[1].id } })).copyOfSlideId).toBe(f.slides[0].id);
    expect(await db.slideDefinition.findUniqueOrThrow({ where: { id: f.slides[2].id } })).toEqual(f.slides[2]);
    expect(await db.roleSlideMapping.count({ where: { chapterId: f.chapter.id, roleDefinitionId: f.role.id } })).toBe(2);
    expect(apply.converted).toBe(report.plan.candidates.filter(c => c.eligible).length);
    expect(backup.afterStateHash).toBe(canonicalHash(await loadConversionState(db, f.chapter.id)));
    await expect(applyConversionReport(db, report, catalog, identity, path.join(directory, 'no-op.json'))).rejects.toThrow(/second|already|drift/i);
    await expect(readFile(path.join(directory, 'no-op.json'))).rejects.toMatchObject({ code: 'ENOENT' });
    await rollbackConversion(db, backupFile, f.chapter.slug, identity);
    expect(await loadConversionState(db, f.chapter.id)).toEqual(before);
    expect(canonicalHash(await loadConversionState(db, f.chapter.id))).toBe(beforeHash);
    const reapplied = await applyConversionReport(db, report, catalog, identity, path.join(directory, 'reapply.json'));
    expect(reapplied.converted).toBe(1);
    const receipt = { chapter: f.chapter.slug, beforeHash, afterHash: canonicalHash(await loadConversionState(db, f.chapter.id)), reportHash: report.reportHash, apply, rollbackHash: beforeHash, reapplied };
    await writeFile(path.join(directory, 'roundtrip-receipt.json'), JSON.stringify(receipt, null, 2));
  });
  it('nested legacy family uses the first saved-deck row as a flat root and respects include-groups', async () => {
    const f = await fixture(); const rows = [];
    for (const [index, slideKey] of ['custom', 'custom__clone_17', 'custom__clone_17__clone_18'].entries()) {
      rows.push(await db.slideDefinition.create({ data: { chapterId: f.chapter.id, slideKey, label: index ? 'Exact (Copy)' : 'Exact', section: 'Custom', templateKey: 'title_only', slideType: 'STATIC', isCustom: true, displayOrder: 20 + index, config: { title: 'Exact' } } }));
    }
    await db.pptSequence.create({ data: { chapterId: f.chapter.id, name: 'Synthetic Order', isDefault: true, orderedSlideDefinitionIds: [rows[1].id, rows[0].id, rows[2].id] } });
    const beforeHash = canonicalHash(await loadConversionState(db, f.chapter.id));
    const report = await createConversionReport(db, f.chapter.slug, catalog, identity, { includeGroups: ['legacy-clones'] });
    const candidates = report.plan.candidates.filter(row => row.eligible);
    expect(candidates.map(row => [row.copyId, row.rootId])).toEqual([[rows[0].id, rows[1].id], [rows[2].id, rows[1].id]]);
    const backupFile = path.join(directory, 'legacy-family-backup.json');
    expect((await applyConversionReport(db, report, catalog, identity, backupFile)).converted).toBe(2);
    expect((await db.slideDefinition.findUniqueOrThrow({ where: { id: f.slides[1].id } })).copyOfSlideId).toBeNull();
    await expect(applyConversionReport(db, report, catalog, identity, path.join(directory, 'legacy-noop.json'))).rejects.toThrow(/second|already|drift/i);
    await rollbackConversion(db, backupFile, f.chapter.slug, identity);
    expect(canonicalHash(await loadConversionState(db, f.chapter.id))).toBe(beforeHash);
  });
  it('backup write failure prevents all mutations', async () => {
    const f = await fixture(); const report = await createConversionReport(db, f.chapter.slug, catalog, identity); const beforeHash = canonicalHash(await loadConversionState(db, f.chapter.id));
    await expect(applyConversionReport(db, report, catalog, identity, path.join(directory, 'missing-parent', 'backup.json'))).rejects.toThrow();
    expect(canonicalHash(await loadConversionState(db, f.chapter.id))).toBe(beforeHash);
  });
  it.each([
    ['--include-groups', 'welcome-visitors'],
    ['--original', 'president=slide_04_president_announcement_1'],
    ['--output', 'ignored.json'],
  ])('CLI apply rejects report-generation flag %s before any DB mutation or backup', async (flag, value) => {
    // Argument validation precedes catalog I/O; the fixture catalog is sufficient.
    const f = await fixture(); const actualCatalog = catalog;
    const report = await createConversionReport(db, f.chapter.slug, actualCatalog, (await readDbIdentity(db)).dbIdentity);
    expect(report.plan.candidates.some(row => row.status === 'identical')).toBe(true);
    const beforeHash = canonicalHash(await loadConversionState(db, f.chapter.id));
    const reportFile = path.join(directory, `${flag.slice(2)}-report.json`);
    const backupFile = path.join(directory, `${flag.slice(2)}-rejected-backup.json`);
    await writeFile(reportFile, JSON.stringify(report));
    await expect(main(['--chapter', f.chapter.slug, '--apply', '--report-file', reportFile, '--backup', backupFile, flag, value])).rejects.toThrow(/report-generation.*apply|apply.*report-generation/i);
    expect(canonicalHash(await loadConversionState(db, f.chapter.id))).toBe(beforeHash);
    await expect(readFile(backupFile)).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('SQL NULL and JSON null snapshots both restore exactly with a repeat Apply no-op', async () => {
    const f = await fixture();
    await db.slideDefinition.update({ where: { id: f.slides[1].id }, data: { appliedLayoutSnapshot: Prisma.JsonNull } });
    const before = await loadConversionState(db, f.chapter.id);
    expect(before.nullableJsonNullIds).toContain(f.slides[1].id);
    const report = await createConversionReport(db, f.chapter.slug, catalog, identity);
    const backupFile = path.join(directory, 'json-null-backup.json');
    expect((await applyConversionReport(db, report, catalog, identity, backupFile)).converted).toBe(1);
    await expect(applyConversionReport(db, report, catalog, identity, path.join(directory, 'null-repeat.json'))).rejects.toThrow(/second|already|drift/i);
    await rollbackConversion(db, backupFile, f.chapter.slug, identity);
    expect(canonicalHash(await loadConversionState(db, f.chapter.id))).toBe(canonicalHash(before));
  });
  it('backup validation checks role/root scope as well as its integrity hash', async () => {
    const f = await fixture(); const report = await createConversionReport(db, f.chapter.slug, catalog, identity);
    const backupFile = path.join(directory, 'scope-backup.json'); await applyConversionReport(db, report, catalog, identity, backupFile);
    const original = JSON.parse(await readFile(backupFile, 'utf8'));
    const beforeHash = canonicalHash(await loadConversionState(db, f.chapter.id));
    for (const field of ['roles', 'roots']) {
      const changed = structuredClone(original); changed[field][0].chapterId = 'foreign-chapter';
      const unsigned = structuredClone(changed); delete unsigned.backupHash; changed.backupHash = canonicalHash(unsigned);
      const filename = path.join(directory, `invalid-${field}-backup.json`); await writeFile(filename, JSON.stringify(changed));
      await expect(rollbackConversion(db, filename, f.chapter.slug, identity)).rejects.toThrow(/scope/i);
      expect(canonicalHash(await loadConversionState(db, f.chapter.id))).toBe(beforeHash);
    }
  });
  it('report drift or foreign identity aborts; rollback refuses newer row or mapping state', async () => {
    const f = await fixture(); const report = await createConversionReport(db, f.chapter.slug, catalog, identity);
    await expect(applyConversionReport(db, report, catalog, 'different-db', path.join(directory, 'foreign.json'))).rejects.toThrow(/identity|scope/i);
    await db.slideDefinition.update({ where: { id: f.slides[1].id }, data: { label: 'Newer Label' } });
    const changedHash = canonicalHash(await loadConversionState(db, f.chapter.id));
    await expect(applyConversionReport(db, report, catalog, identity, path.join(directory, 'drift.json'))).rejects.toThrow(/drift|changed/i);
    expect(canonicalHash(await loadConversionState(db, f.chapter.id))).toBe(changedHash);
    const fresh = await createConversionReport(db, f.chapter.slug, catalog, identity);
    const backupFile = path.join(directory, 'newer-state-backup.json'); await applyConversionReport(db, fresh, catalog, identity, backupFile);
    await db.slideDefinition.update({ where: { id: f.slides[1].id }, data: { isEnabled: false } });
    const newerHash = canonicalHash(await loadConversionState(db, f.chapter.id));
    await expect(rollbackConversion(db, backupFile, f.chapter.slug, identity)).rejects.toThrow(/newer|changed|drift/i);
    expect(canonicalHash(await loadConversionState(db, f.chapter.id))).toBe(newerHash);
  });
  it.each(['added', 'reparented', 'edited'])('UNDO refuses when a descendant is %s after APPLY', async change => {
    const f = await fixture();
    const child = await db.slideDefinition.create({ data: { chapterId: f.chapter.id, slideKey: 'descendant', label: 'Descendant', section: 'Custom', templateKey: 'single_person', slideType: 'STATIC', displayOrder: 30, copyOfSlideId: f.slides[1].id } });
    const report = await createConversionReport(db, f.chapter.slug, catalog, identity);
    const backupFile = path.join(directory, `descendant-${change}.json`);
    await applyConversionReport(db, report, catalog, identity, backupFile);
    if (change === 'added') await db.slideDefinition.create({ data: { chapterId: f.chapter.id, slideKey: 'new-descendant', label: 'New Descendant', section: 'Custom', templateKey: 'single_person', slideType: 'STATIC', displayOrder: 31, copyOfSlideId: child.id } });
    if (change === 'reparented') await db.slideDefinition.update({ where: { id: child.id }, data: { copyOfSlideId: f.slides[0].id } });
    if (change === 'edited') await db.slideDefinition.update({ where: { id: child.id }, data: { label: 'Edited Descendant' } });
    const changed = await loadConversionState(db, f.chapter.id);
    await expect(rollbackConversion(db, backupFile, f.chapter.slug, identity)).rejects.toThrow(/descendant|changed|drift/i);
    expect(await loadConversionState(db, f.chapter.id)).toEqual(changed);
  });
  it('after APPLY an original edit propagates to every follower in next generation with the existing runtime', async () => {
    const f = await fixture();
    await db.slideDefinition.update({ where: { id: f.slides[2].id }, data: { config: {} } });
    const report = await createConversionReport(db, f.chapter.slug, catalog, identity);
    await applyConversionReport(db, report, catalog, identity, path.join(directory, 'propagate.json'));
    await db.slideDefinition.update({ where: { id: f.slides[0].id }, data: { config: { title: 'Next Generation', nested: ['New Payload'] } } });
    const defs = await db.slideDefinition.findMany({ where: { chapterId: f.chapter.id } });
    const index = buildCopyIndex(defs);
    expect(index.copies).toHaveLength(2);
    const root = defs.find(r => r.id === f.slides[0].id)!;
    const slides: Record<string, unknown> = { [root.slideKey]: root.config, [root.slideKey + '__2']: { title: 'Overflow' } };
    expect(applyCopiesFollowOriginal(slides, index.copies)).toEqual([]);
    for (const copy of index.copies) {
      expect(slides[copy.copyKey]).toEqual(root.config);
      expect(slides[copy.copyKey + '__2']).toEqual({ title: 'Overflow' });
      expect(slides[copy.copyKey]).not.toBe(slides[root.slideKey]);
    }
  });
  it.each(['slide_28_global_stats__2', 'slide_29_india_stats__2__clone_3__4'])('dry run excludes protected numeric-suffix stats family %s', async slideKey => {
    const f = await fixture();
    const rows: Array<{ id: string }> = [];
    for (const [index, key] of [slideKey, `${slideKey}__clone_1`].entries()) {
      rows.push(await db.slideDefinition.create({ data: { chapterId: f.chapter.id, slideKey: key,
        label: 'Same', section: 'Stats', templateKey: 'title_only', slideType: 'STATIC',
        displayOrder: 90 + index, isCustom: true, config: {} } }));
    }
    const before = await loadConversionState(db, f.chapter.id);
    const report = await createConversionReport(db, f.chapter.slug, catalog, identity);
    const candidate = report.plan.candidates.find(row => row.copyId === rows[1].id)!;
    expect(candidate.eligible).toBe(false);
    expect(candidate.differences).toContainEqual(expect.objectContaining({ field: 'protected.stats' }));
    const file = path.join(directory, `numeric-stats-${slideKey}.json`);
    await applyConversionReport(db, report, catalog, identity, file);
    expect((await loadConversionState(db, f.chapter.id)).definitions.filter(row => rows.some(stats => stats.id === row.id)))
      .toEqual(before.definitions.filter(row => rows.some(stats => stats.id === row.id)));
    await rollbackConversion(db, file, f.chapter.slug, identity);
    expect(await loadConversionState(db, f.chapter.id)).toEqual(before);
  });
  it('stats config and database jsonb bytes stay unchanged during APPLY and UNDO', async () => {
    // Immutable history prevents row deletion; drop only this owned clone on teardown.
    const statsFixture = createK61PgFixture('conversion');
    try {
      await statsFixture.setup();
      const db = statsFixture.runtime;
      const identity = (await readDbIdentity(db)).dbIdentity;
      const f = await fixture(db);
      const createStats = (slideKey: string, displayOrder: number, isCustom = false) => {
        const config = { hasOverride: true, stats: [{ label: 'Exact', value: '42' }] };
        return db.$transaction(tx => initialChapterStats(tx, { slideKey, config, expectedRevision: 0,
          actorRef: 'conversion-fixture', create: statsConfigVersion => tx.slideDefinition.create({ data: {
            chapterId: f.chapter.id, slideKey, label: 'Global Stats', section: 'Stats', templateKey: 'stats',
            slideType: 'STATIC', displayOrder, isCustom, config, statsConfigVersion,
          } }),
        }));
      };
      const stats = await createStats('slide_28_global_stats', 80);
      const clone = await createStats('slide_28_global_stats__clone_1', 81, true);
      expect(await db.statsChangeHistory.count()).toBe(2);
      const bytes = () => db.$queryRaw(Prisma.sql`SELECT "id", "config"::text AS bytes FROM "SlideDefinition" WHERE "id" IN (${stats.id}, ${clone.id}) ORDER BY "id"`);
      const before = await bytes();
      const report = await createConversionReport(db, f.chapter.slug, catalog, identity);
      expect(report.plan.candidates.find(c => c.copyId === clone.id)?.eligible).toBe(false);
      const file = path.join(directory, 'stats.json');
      await applyConversionReport(db, report, catalog, identity, file);
      expect(await bytes()).toEqual(before);
      await rollbackConversion(db, file, f.chapter.slug, identity);
      expect(await bytes()).toEqual(before);
    } finally { await statsFixture.cleanup(); }
  }, 15000);
  it('APPLY waits for the chapter lock before writing the backup or changing rows', async () => {
    const f = await fixture(); const report = await createConversionReport(db, f.chapter.slug, catalog, identity);
    let release!: () => void; let locked!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const acquired = new Promise<void>(resolve => { locked = resolve; });
    const holder = db.$transaction(async tx => { await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Chapter" WHERE "id" = ${f.chapter.id} FOR UPDATE`); locked(); await gate; }, { timeout: 10_000 });
    await acquired;
    const file = path.join(directory, 'lock.json'); let settled = false;
    const applying = applyConversionReport(db, report, catalog, identity, file).finally(() => { settled = true; });
    try {
      await new Promise(resolve => setTimeout(resolve, 250));
      expect(settled).toBe(false);
      await expect(readFile(file)).rejects.toMatchObject({ code: 'ENOENT' });
    } finally { release(); await holder; }
    expect((await applying).converted).toBe(1);
  });
});
